/// Meal orders e cascata da cozinha (FOL-01, Incremento 3).
///
/// Implementa `order.place`, `order.confirm`, `order.cancel` e
/// `order.fulfill` conforme `docs/contracts/folio.md` §4, §6.7–§6.8 e
/// §7.3, sobre o domínio do Incremento 1 e a store/outbox do
/// Incremento 2 (`folio_commands.dart`).
///
/// Offline-first: cada comando valida elegibilidade/conflitos contra o
/// estado local, persiste a projeção local e registra as mutações na
/// outbox transacional existente (SYNC-01) — `ord_*`/`chg_*` propostos
/// pelo cliente são a chave natural e o `op_id` da outbox é a
/// `Idempotency-Key` do dreno. Retry com a mesma `idempotency_key`
/// devolve o resultado já aplicado (`duplicate`), nunca duplica pedido
/// nem charge. Confirmar/cancelar/cumprir um pedido já no estado-alvo
/// também é replay seguro (multi-tablet), nunca um segundo efeito.
///
/// O produto do pedido é a contagem de covers por serviço (§1.6): o
/// cutoff é configurável por place (`meal_cutoff_local`, default
/// `16:00` America/Sao_Paulo) e a recusa nomeada é
/// `ORDER_CUTOFF_PASSED`.
///
/// Fora deste incremento: UI da cozinha/comanda impressa
/// (`kitchen_order`, §10), settlement/daily_close (inc. 4) e a
/// superfície pública `/conta/<token>` (inc. 5) — o canal
/// `source=tourist_qr` já valida aqui o teto de covers, mas quem o
/// emite é o Hub do inc. 5.
library;

import '../../db/outbox_store.dart';
import '../../models/folio.dart';
import '../../utils/brt.dart';
import '../../utils/secure_id.dart';
import 'folio_commands.dart';

/// Config de cutoff do place: `meal_cutoff_local` (`HH:mm`
/// America/Sao_Paulo) por `place_id`, ou `null` para o default da spec.
/// A fonte em produção é `places.meal_cutoff_local` (migration
/// FOL-3); o resolver é injetado para o comando funcionar offline com
/// a config já sincronizada/cacheada no tablet.
typedef MealCutoffResolver = String? Function(String placeId);

/// Resultado de `order.fulfill`: o pedido cumprido e o charge gerado
/// em cascata (`source=kitchen`, §6.8).
class MealOrderFulfillResult {
  const MealOrderFulfillResult({required this.order, required this.charge});
  final MealOrder order;
  final FolioCharge charge;
}

/// Covers por estado para um serviço — o dado da cozinha (§1.6/§12).
/// Só `confirmed` é compromisso de preparo; `placed` ainda não é
/// (§6.7) e `fulfilled` já foi servido.
class MealOrderCovers {
  const MealOrderCovers({
    this.placed = 0,
    this.confirmed = 0,
    this.fulfilled = 0,
    this.cancelled = 0,
  });

  final int placed;
  final int confirmed;
  final int fulfilled;
  final int cancelled;

  /// Quantos pratos a cozinha prepara para o serviço.
  int get toPrepare => confirmed;
}

class MealOrderCommands {
  MealOrderCommands({
    required FolioLocalStore store,
    required FolioMutationRecorder recordMutations,
    DateTime Function()? clock,
    String Function(String prefix)? refGenerator,
    MealCutoffResolver? mealCutoffLocalForPlace,
  }) : _store = store,
       _record = recordMutations,
       _clock = clock ?? (() => DateTime.now().toUtc()),
       _ref = refGenerator ?? _defaultRef,
       _cutoffForPlace = mealCutoffLocalForPlace;

  final FolioLocalStore _store;
  final FolioMutationRecorder _record;
  final DateTime Function() _clock;
  final String Function(String prefix) _ref;
  final MealCutoffResolver? _cutoffForPlace;

  /// Cutoff default da spec (§1.6/§6.8): 16:00 America/Sao_Paulo.
  static const defaultMealCutoffLocal = '16:00';

  /// Refs do cliente com ≤15 chars: o ref é também o `id` do record
  /// PocketBase endereçado pelo upsert da outbox (mesmo padrão inc. 2).
  static String _defaultRef(String prefix) =>
      '$prefix${SecureIds.short(length: 15 - prefix.length)}';

  /// `cutoff_at` derivado (§6.8): `service_date` + `meal_cutoff_local`
  /// (`HH:mm` BRT) convertido a UTC. BRT é UTC-3 fixo (`brt.dart`),
  /// então 16:00 BRT = 19:00 UTC — o cutoff não vira 13h/19h (F11).
  static DateTime cutoffAtFor({
    required String serviceDate,
    String mealCutoffLocal = defaultMealCutoffLocal,
  }) {
    final date = _parseServiceDate(serviceDate);
    final match = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(mealCutoffLocal);
    final hour = match == null ? -1 : int.parse(match.group(1)!);
    final minute = match == null ? -1 : int.parse(match.group(2)!);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'meal_cutoff_local fora do formato HH:mm: $mealCutoffLocal',
      );
    }
    return DateTime.utc(
      date.year,
      date.month,
      date.day,
      hour,
      minute,
    ).add(const Duration(hours: 3));
  }

  static DateTime _parseServiceDate(String serviceDate) {
    final parsed = DateTime.tryParse(serviceDate);
    if (parsed == null ||
        serviceDate.length != 10 ||
        civilDayKey(parsed) != serviceDate) {
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        message: 'service_date inválida: $serviceDate',
      );
    }
    return parsed;
  }

  // ── consultas locais (§12) ──────────────────────────────────────────

  MealOrder? orderByRef(String orderRef) {
    for (final order in _store.orders()) {
      if (order.orderRef == orderRef) return order;
    }
    return null;
  }

  /// Pedidos de um folio — insumo da projeção `/conta` (inc. 5) e do
  /// bloqueio `ORDER_PENDING` do `folio.transfer` (§6.3).
  List<MealOrder> ordersForFolio(String folioRef) =>
      _store.orders().where((o) => o.folioRef == folioRef).toList();

  /// Pedidos do serviço no place, em ordem de colocação — a lista da
  /// cozinha no cutoff (§12 `GET /v1/meal_orders?...`).
  List<MealOrder> ordersForService({
    required String placeId,
    required String serviceDate,
    required MealService service,
  }) {
    final orders = _store
        .orders()
        .where(
          (o) =>
              o.placeId == placeId &&
              o.serviceDate == serviceDate &&
              o.service == service,
        )
        .toList();
    orders.sort((a, b) => a.placedAt.compareTo(b.placedAt));
    return orders;
  }

  /// Contagem de covers por estado do serviço (§1.6): a cozinha
  /// compra/prepara por cabeça confirmada.
  MealOrderCovers coversFor({
    required String placeId,
    required String serviceDate,
    required MealService service,
  }) {
    var placed = 0, confirmed = 0, fulfilled = 0, cancelled = 0;
    for (final order in ordersForService(
      placeId: placeId,
      serviceDate: serviceDate,
      service: service,
    )) {
      switch (order.state) {
        case MealOrderState.placed:
          placed += order.covers;
        case MealOrderState.confirmed:
          confirmed += order.covers;
        case MealOrderState.fulfilled:
          fulfilled += order.covers;
        case MealOrderState.cancelled:
          cancelled += order.covers;
      }
    }
    return MealOrderCovers(
      placed: placed,
      confirmed: confirmed,
      fulfilled: fulfilled,
      cancelled: cancelled,
    );
  }

  GuestFolio _requireFolio(String folioRef) {
    for (final folio in _store.folios()) {
      if (folio.folioRef == folioRef) return folio;
    }
    throw FolioConflict('FOLIO_NOT_FOUND', 404, entityId: folioRef);
  }

  GuestFolio _requireOpenFolio(String folioRef) {
    final folio = _requireFolio(folioRef);
    if (!folio.isOpen) {
      throw FolioConflict('FOLIO_NOT_OPEN', 409, entityId: folioRef);
    }
    return folio;
  }

  MealOrder _requireOrder(String orderRef) {
    final order = orderByRef(orderRef);
    if (order == null) {
      throw FolioConflict('ORDER_NOT_FOUND', 404, entityId: orderRef);
    }
    return order;
  }

  MealOrder? _duplicateOrder(String? idempotencyKey) {
    if (idempotencyKey == null) return null;
    final ref = _store.processedResult(idempotencyKey);
    return ref == null ? null : orderByRef(ref);
  }

  Future<void> _persistOrder(MealOrder order, String? idempotencyKey) async {
    await _store.saveOrder(order);
    await _record([
      SyncMutation.upsert(
        OutboxStore.entityMealOrder,
        order.orderRef,
        order.toJson(),
      ),
    ]);
    if (idempotencyKey != null) {
      await _store.markProcessed(idempotencyKey, order.orderRef);
    }
  }

  // ── order.place (§6.7) ──────────────────────────────────────────────

  /// Encomenda a refeição: folio `open` + estadia `no_local` (stay),
  /// dentro da janela do cutoff do place e — no canal público —
  /// covers até o `pax_qty` da estadia. O limite de crédito vale aqui
  /// (decisão de lançamento, §6.8): saldo projetado com o valor do
  /// pedido não pode passar do `credit_limit_cents`; a cascata do
  /// fulfill, não — refeição servida é fato operacional.
  Future<MealOrder> placeOrder({
    required String folioRef,
    required FolioActor actor,
    String? sessionId,
    required MealService service,
    String? serviceDate,
    required int covers,
    String? itemLabel,
    int? unitAmountCents,
    String? notes,
    MealOrderSource source = MealOrderSource.appTablet,
    FolioStaySnapshot? stay,
    String? orderRef,
    String? mealCutoffLocal,
    Iterable<FolioSettlement> settlements = const [],
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateOrder(idempotencyKey);
    if (duplicate != null) return duplicate;
    final folio = _requireOpenFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    if (source == MealOrderSource.touristQr && folio.kind != FolioKind.stay) {
      // Canal público só existe para conta de estadia (§2/§9): agência
      // não tem token nem projeção de turista.
      throw FolioConflict(
        'ORDER_SERVICE_INVALID',
        422,
        entityId: folioRef,
        message: 'tourist_qr só em folio kind=stay',
      );
    }
    if (folio.kind == FolioKind.stay) {
      // Elegibilidade no ato (§1.4/§6.7): a estadia do folio precisa
      // estar no local — snapshot de outra estadia não elegibiliza.
      if (stay == null ||
          stay.reservationRef != folio.reservationRef ||
          !stay.isInHouse) {
        throw FolioConflict(
          'STAY_NOT_IN_HOUSE',
          409,
          entityId: folio.reservationRef,
        );
      }
      if (source == MealOrderSource.touristQr &&
          (stay.paxQty == null || covers > stay.paxQty!)) {
        throw FolioConflict(
          'ORDER_COVERS_EXCEEDED',
          422,
          entityId: folioRef,
          message: 'covers acima do pax_qty da estadia (§4)',
        );
      }
    }
    final now = _clock();
    final date = serviceDate ?? brtDayKey(now);
    final cutoffAt = cutoffAtFor(
      serviceDate: date,
      mealCutoffLocal:
          mealCutoffLocal ??
          _cutoffForPlace?.call(folio.placeId) ??
          defaultMealCutoffLocal,
    );
    // Janela meio-aberta: no instante do cutoff ela já fechou
    // (`server_timestamp < cutoff_at`, §6.7). Pedido para outro dia
    // usa o cutoff daquele dia (§6.8).
    if (!now.isBefore(cutoffAt)) {
      throw FolioConflict('ORDER_CUTOFF_PASSED', 409, entityId: folioRef);
    }
    final order = MealOrder(
      orderRef: orderRef ?? _ref('ord_'),
      folioRef: folioRef,
      placeId: folio.placeId,
      sessionId: sessionId,
      service: service,
      serviceDate: date,
      covers: covers,
      itemLabel: itemLabel,
      unitAmountCents: unitAmountCents,
      cutoffAt: cutoffAt,
      notes: notes,
      source: source,
      placedAt: now,
    );
    FolioNaturalKeys.ensureOrderRefAvailable(order.orderRef, _store.orders());
    final limit = folio.creditLimitCents;
    if (limit != null) {
      final balance = folioBalanceCents(
        folioRef: folioRef,
        charges: _store.charges(),
        settlements: settlements,
      );
      if (balance + order.projectedAmountCents > limit) {
        throw FolioConflict('CREDIT_LIMIT_EXCEEDED', 409, entityId: folioRef);
      }
    }
    await _persistOrder(order, idempotencyKey);
    return order;
  }

  // ── order.confirm (§6.8) ────────────────────────────────────────────

  /// A cozinha/operador garante os covers — é o ponto de contagem da
  /// comanda no cutoff. Confirmar depois do cutoff é o fluxo normal
  /// (a contagem fecha no cutoff); folio terminal, não: pedido de
  /// conta encerrada não vira compromisso de cozinha.
  Future<MealOrder> confirmOrder({
    required String orderRef,
    required FolioActor actor,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateOrder(idempotencyKey);
    if (duplicate != null) return duplicate;
    final order = _requireOrder(orderRef);
    actor.ensurePlace(order.placeId);
    if (order.state == MealOrderState.confirmed) {
      if (idempotencyKey != null) {
        await _store.markProcessed(idempotencyKey, order.orderRef);
      }
      return order;
    }
    _requireOpenFolio(order.folioRef);
    final confirmed = order.confirmed(at: _clock());
    await _persistOrder(confirmed, idempotencyKey);
    return confirmed;
  }

  // ── order.cancel (§6.8) ─────────────────────────────────────────────

  /// Cancela com `reason` obrigatório. Não exige folio aberto: é o
  /// caminho de limpeza quando a conta encerrou com pedido pendente
  /// (o operador cumpre ou cancela, §6.3/§6.8). O `reason` não tem
  /// campo na entidade §4 — é validado e não persistido (lacuna da
  /// spec registrada no PR; nada aqui inventa coluna).
  Future<MealOrder> cancelOrder({
    required String orderRef,
    required FolioActor actor,
    required String reason,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateOrder(idempotencyKey);
    if (duplicate != null) return duplicate;
    if (reason.trim().isEmpty) {
      throw FolioConflict(
        'ORDER_CANCEL_REASON_REQUIRED',
        422,
        entityId: orderRef,
      );
    }
    final order = _requireOrder(orderRef);
    actor.ensurePlace(order.placeId);
    if (order.state == MealOrderState.cancelled) {
      if (idempotencyKey != null) {
        await _store.markProcessed(idempotencyKey, order.orderRef);
      }
      return order;
    }
    final cancelled = order.cancelled(at: _clock());
    await _persistOrder(cancelled, idempotencyKey);
    return cancelled;
  }

  // ── order.fulfill (§6.8) ────────────────────────────────────────────

  /// Refeição servida: `confirmed → fulfilled` e, em cascata na mesma
  /// gravação da outbox, `charge.posted` com `source=kitchen`, `kind`
  /// mapeado do `service`, `qty=covers` e `order_ref` de lastro.
  ///
  /// A cascata **não** aplica `credit_limit_cents` (§6.8): o
  /// compromisso foi assumido no confirm e o que já foi consumido se
  /// registra — o excesso fica visível no saldo para o operador. Se o
  /// folio fechou entre o pedido e o serviço, rejeita
  /// `FOLIO_NOT_OPEN` e o pedido permanece `confirmed`.
  ///
  /// O `charge_ref` da cascata deriva do `order_ref`
  /// (`ord_x → chg_x`): dois tablets cumprindo o mesmo pedido geram o
  /// mesmo charge e a chave natural deduplica no servidor, em vez de
  /// lançar o jantar em dobro (F8).
  Future<MealOrderFulfillResult> fulfillOrder({
    required String orderRef,
    required FolioActor actor,
    String? sessionId,
    String? chargeRef,
    String? idempotencyKey,
  }) async {
    final order = _requireOrder(orderRef);
    actor.ensurePlace(order.placeId);
    if (order.state == MealOrderState.fulfilled) {
      // Replay/multi-tablet: devolve a cascata já aplicada.
      final existing = _cascadeCharge(orderRef);
      if (existing == null) {
        throw FolioConflict(
          'ORDER_ALREADY_FULFILLED',
          409,
          entityId: orderRef,
          message: 'charge da cascata fora da projeção local',
        );
      }
      if (idempotencyKey != null) {
        await _store.markProcessed(idempotencyKey, order.orderRef);
      }
      return MealOrderFulfillResult(order: order, charge: existing);
    }
    if (order.state != MealOrderState.confirmed) {
      throw FolioConflict('ORDER_NOT_CONFIRMED', 409, entityId: orderRef);
    }
    final folio = _requireOpenFolio(order.folioRef);
    final now = _clock();
    final charge = FolioCharge(
      chargeRef: chargeRef ?? _cascadeChargeRef(orderRef),
      folioRef: order.folioRef,
      placeId: order.placeId,
      // Sessão herdada do pedido (§3); canal público não tem sessão
      // (D4) — vale a do operador que cumpre, ou a da abertura.
      sessionId: order.sessionId ?? sessionId ?? folio.sessionId,
      kind: ChargeKindWire.fromMealService(order.service),
      label: order.itemLabel ?? _defaultLabel(order.service),
      qty: order.covers,
      unitAmountCents: order.unitAmountCents ?? 0,
      serviceDate: order.serviceDate,
      source: ChargeSource.kitchen,
      orderRef: order.orderRef,
      postedAt: now,
    );
    FolioNaturalKeys.ensureChargeRefAvailable(
      charge.chargeRef,
      _store.charges(),
    );
    final fulfilled = order.fulfilled(at: now);
    await _store.saveOrder(fulfilled);
    await _store.saveCharge(charge);
    await _record([
      SyncMutation.upsert(
        OutboxStore.entityMealOrder,
        fulfilled.orderRef,
        fulfilled.toJson(),
      ),
      SyncMutation.upsert(
        OutboxStore.entityFolioCharge,
        charge.chargeRef,
        charge.toJson(),
      ),
    ]);
    if (idempotencyKey != null) {
      await _store.markProcessed(idempotencyKey, order.orderRef);
    }
    return MealOrderFulfillResult(order: fulfilled, charge: charge);
  }

  FolioCharge? _cascadeCharge(String orderRef) {
    for (final charge in _store.charges()) {
      if (charge.orderRef == orderRef) return charge;
    }
    return null;
  }

  String _cascadeChargeRef(String orderRef) {
    if (orderRef.startsWith('ord_') && orderRef.length <= 15) {
      return 'chg_${orderRef.substring(4)}';
    }
    return _ref('chg_');
  }

  static String _defaultLabel(MealService service) => switch (service) {
    MealService.dinner => 'Jantar',
    MealService.lunch => 'Almoço',
    MealService.breakfast => 'Café da manhã',
  };
}
