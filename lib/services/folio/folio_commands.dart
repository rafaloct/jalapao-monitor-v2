/// Comandos do folio e charges offline (FOL-01, Incremento 2).
///
/// Implementa `folio.open` (cascata de check-in e explícito),
/// `folio.close`, `folio.transfer`, `folio.correct`, `charge.post`,
/// `charge.void` e `charge.correct` conforme `docs/contracts/folio.md`
/// §6, sobre o domínio do Incremento 1 (`lib/models/folio.dart`).
///
/// Offline-first: cada comando valida elegibilidade/conflitos contra o
/// estado local, persiste a projeção local e registra as mutações na
/// outbox transacional existente (SYNC-01) — o dreno para o PocketBase
/// acontece quando há rede, com `op_id` como `Idempotency-Key` e refs do
/// cliente (`fol_*`/`chg_*`) como chave natural. Retry com a mesma
/// `idempotency_key` devolve o resultado já aplicado (`duplicate`, F3 do
/// envelope), nunca duplica lançamento.
///
/// Meal orders/cascata da cozinha vivem em `meal_order_commands.dart`
/// (inc. 3) e o settlement em `folio_settlement.dart` (inc. 4), sobre a
/// mesma store/outbox. Fora daqui: UI de lançamento (frente paralela) e
/// `/conta/<token>` (inc. 5). O token da conta já nasce aqui
/// (verificador persistido, token em claro só no retorno da abertura)
/// para a superfície do inc. 5.
library;

import 'dart:convert';

import 'package:crypto/crypto.dart';

import '../../db/outbox_store.dart';
import '../../models/folio.dart';
import '../../models/payment.dart';
import '../../utils/brt.dart';
import '../../utils/secure_id.dart';

/// Ator do comando (matriz §13). Papéis do PocketBase: `operador`,
/// `gestor`/`gerente` (equivalentes ao "gerente" da spec), `coordenador`,
/// `admin`.
class FolioActor {
  const FolioActor({required this.id, required this.role, this.placeId});

  final String id;
  final String role;

  /// Empreendimento vinculado à conta; `null` = sem vínculo (tablet
  /// posto-NN em transição, mesmo comportamento do SEC-3).
  final String? placeId;

  bool get isManager => role == 'gerente' || role == 'gestor' || isCoordinator;
  bool get isCoordinator => role == 'coordenador' || role == 'admin';

  void ensurePlace(String placeId) {
    if (isCoordinator) return;
    if (this.placeId != null &&
        this.placeId!.isNotEmpty &&
        this.placeId != placeId) {
      throw FolioConflict('FORBIDDEN_PLACE', 403);
    }
  }
}

/// Estado local do folio no tablet (projeção offline-first).
///
/// A implementação de produção guarda JSON na box de configuração já
/// aberta pelo app (sem adapter Hive novo); testes usam memória. A
/// verdade de reconciliação continua sendo a outbox + PocketBase.
abstract class FolioLocalStore {
  List<GuestFolio> folios();
  List<FolioCharge> charges();
  List<MealOrder> orders();

  /// Payments do settlement (inc. 4) — entidade `payment` existente com
  /// `linked_ref=fol_*`; o saldo derivado lê daqui por padrão.
  List<Payment> payments();
  Future<void> saveFolio(GuestFolio folio);
  Future<void> saveCharge(FolioCharge charge);
  Future<void> saveOrder(MealOrder order);
  Future<void> savePayment(Payment payment);

  /// `idempotency_key` já aplicada → ref do resultado (retry = duplicate).
  String? processedResult(String idempotencyKey);
  Future<void> markProcessed(String idempotencyKey, String resultRef);
}

/// Store em memória (testes e harness).
class InMemoryFolioStore implements FolioLocalStore {
  final Map<String, GuestFolio> _folios = {};
  final Map<String, FolioCharge> _charges = {};
  final Map<String, MealOrder> _orders = {};
  final Map<String, Payment> _payments = {};
  final Map<String, String> _processed = {};

  void seedOrder(MealOrder order) => _orders[order.orderRef] = order;

  @override
  List<GuestFolio> folios() => _folios.values.toList();
  @override
  List<FolioCharge> charges() => _charges.values.toList();
  @override
  List<MealOrder> orders() => _orders.values.toList();
  @override
  List<Payment> payments() => _payments.values.toList();
  @override
  Future<void> saveFolio(GuestFolio folio) async =>
      _folios[folio.folioRef] = folio;
  @override
  Future<void> saveCharge(FolioCharge charge) async =>
      _charges[charge.chargeRef] = charge;
  @override
  Future<void> saveOrder(MealOrder order) async =>
      _orders[order.orderRef] = order;
  @override
  Future<void> savePayment(Payment payment) async =>
      _payments[payment.paymentRef] = payment;
  @override
  String? processedResult(String idempotencyKey) => _processed[idempotencyKey];
  @override
  Future<void> markProcessed(String idempotencyKey, String resultRef) async =>
      _processed[idempotencyKey] = resultRef;
}

/// Store sobre uma box chave-valor já aberta (Hive `config` no app).
///
/// Chaves prefixadas `folio:` para não colidir com as demais configs.
/// Valores são JSON das entidades — nenhum nome/telefone de hóspede (§1.1).
class KeyValueFolioStore implements FolioLocalStore {
  KeyValueFolioStore({
    required Object? Function(String key) read,
    required Future<void> Function(String key, String value) write,
    required Iterable<String> Function() keys,
  }) : _read = read,
       _write = write,
       _keys = keys;

  final Object? Function(String key) _read;
  final Future<void> Function(String key, String value) _write;
  final Iterable<String> Function() _keys;

  static const _folioPrefix = 'folio:guest_folio:';
  static const _chargePrefix = 'folio:folio_charge:';
  static const _orderPrefix = 'folio:meal_order:';
  static const _paymentPrefix = 'folio:payment:';
  static const _processedPrefix = 'folio:processed:';

  List<T> _load<T>(String prefix, T Function(Map<String, dynamic>) parse) {
    final result = <T>[];
    for (final key in _keys()) {
      if (!key.startsWith(prefix)) continue;
      final raw = _read(key);
      if (raw is! String || raw.isEmpty) continue;
      try {
        result.add(parse(jsonDecode(raw) as Map<String, dynamic>));
      } catch (_) {
        // Registro local corrompido não pode travar o lançamento em campo;
        // a reconciliação com o servidor é a fonte de recuperação.
      }
    }
    return result;
  }

  @override
  List<GuestFolio> folios() => _load(_folioPrefix, GuestFolioJson.fromJson);
  @override
  List<FolioCharge> charges() => _load(_chargePrefix, FolioChargeJson.fromJson);
  @override
  List<MealOrder> orders() => _load(_orderPrefix, MealOrderJson.fromJson);
  @override
  List<Payment> payments() => _load(_paymentPrefix, Payment.fromJson);
  @override
  Future<void> saveFolio(GuestFolio folio) =>
      _write('$_folioPrefix${folio.folioRef}', jsonEncode(folio.toJson()));
  @override
  Future<void> saveCharge(FolioCharge charge) =>
      _write('$_chargePrefix${charge.chargeRef}', jsonEncode(charge.toJson()));
  @override
  Future<void> saveOrder(MealOrder order) =>
      _write('$_orderPrefix${order.orderRef}', jsonEncode(order.toJson()));
  @override
  Future<void> savePayment(Payment payment) => _write(
    '$_paymentPrefix${payment.paymentRef}',
    jsonEncode(payment.toJson()),
  );
  @override
  String? processedResult(String idempotencyKey) {
    final raw = _read('$_processedPrefix$idempotencyKey');
    return raw is String && raw.isNotEmpty ? raw : null;
  }

  @override
  Future<void> markProcessed(String idempotencyKey, String resultRef) =>
      _write('$_processedPrefix$idempotencyKey', resultRef);
}

/// Resultado de `folio.open`: o folio e, em `kind=stay`, o token em claro
/// **uma única vez** (para o QR do recibo, §9) — só o verificador persiste.
class FolioOpenResult {
  const FolioOpenResult({required this.folio, this.accountToken});
  final GuestFolio folio;
  final String? accountToken;
}

/// Resultado da reemissão do token `/conta` (§9): folio atualizado e o
/// token novo em claro **uma única vez** — só o verificador persiste.
/// Replay idempotente devolve `accountToken: null` (o claro não é
/// recuperável; perdeu, reemite de novo com outra chave).
class FolioTokenReissueResult {
  const FolioTokenReissueResult({required this.folio, this.accountToken});
  final GuestFolio folio;
  final String? accountToken;
}

/// Fotografia mínima da estadia para elegibilidade (sem PII): o folio
/// nunca lê nome/telefone da reserva (§1.1).
class FolioStaySnapshot {
  const FolioStaySnapshot({
    required this.reservationRef,
    required this.placeId,
    required this.status,
    this.tableLabel,
    this.stayCode,
    this.paxQty,
  });

  final String reservationRef;
  final String placeId;

  /// Ciclo RES-01: `reserva` | `no_local` | `concluida` | `cancelada`.
  final String status;
  final String? tableLabel;

  /// Código efêmero da estadia (`G-###`) quando a reserva é anônima —
  /// é ele que distingue as estadias na lista de contas (tribunal
  /// 2026-12-18). Nunca nome de hóspede: quem monta o snapshot só
  /// passa o código já normalizado, ou `null`.
  final String? stayCode;

  /// Tamanho do grupo da estadia — teto de covers do canal público
  /// (`source=tourist_qr`, §4/§6.7). `null` = desconhecido.
  final int? paxQty;

  bool get isInHouse => status == 'no_local';
}

typedef FolioMutationRecorder = Future<void> Function(
  Iterable<SyncMutation> mutations,
);

class FolioCommands {
  FolioCommands({
    required FolioLocalStore store,
    required FolioMutationRecorder recordMutations,
    DateTime Function()? clock,
    String Function(String prefix)? refGenerator,
  }) : _store = store,
       _record = recordMutations,
       _clock = clock ?? (() => DateTime.now().toUtc()),
       _ref = refGenerator ?? _defaultRef;

  final FolioLocalStore _store;
  final FolioMutationRecorder _record;
  final DateTime Function() _clock;
  final String Function(String prefix) _ref;

  /// TTL do token (§9, LGPD-9): teto de 24h desde a emissão
  /// (`account_token_issued_at`). Estadia mais longa renova o `/conta`
  /// só por reemissão do operador ([reissueAccountToken]), que revoga o
  /// token anterior — nunca estender o vigente aqui.
  static const accountTokenTtl = Duration(hours: 24);

  /// Refs do cliente com ≤15 chars: o ref é também o `id` do record
  /// PocketBase endereçado pelo upsert da outbox.
  static String _defaultRef(String prefix) =>
      '$prefix${SecureIds.short(length: 15 - prefix.length)}';

  static String tokenVerifier(String token) =>
      sha256.convert(utf8.encode(token)).toString();

  // ── consultas locais ────────────────────────────────────────────────

  GuestFolio? folioByRef(String folioRef) {
    for (final folio in _store.folios()) {
      if (folio.folioRef == folioRef) return folio;
    }
    return null;
  }

  GuestFolio _requireFolio(String folioRef) {
    final folio = folioByRef(folioRef);
    if (folio == null) {
      throw FolioConflict('FOLIO_NOT_FOUND', 404, entityId: folioRef);
    }
    return folio;
  }

  GuestFolio _requireOpenFolio(String folioRef) {
    final folio = _requireFolio(folioRef);
    if (!folio.isOpen) {
      throw FolioConflict('FOLIO_NOT_OPEN', 409, entityId: folioRef);
    }
    return folio;
  }

  FolioCharge _requireCharge(String chargeRef) {
    for (final charge in _store.charges()) {
      if (charge.chargeRef == chargeRef) return charge;
    }
    throw FolioConflict('CHARGE_NOT_FOUND', 404, entityId: chargeRef);
  }

  /// Parcelas settled do folio a partir dos payments da store (inc. 4).
  List<FolioSettlement> settlementsOf(String folioRef) => [
    for (final payment in _store.payments())
      if (payment.linkedRef == folioRef)
        FolioSettlement(
          folioRef: folioRef,
          amountCents: payment.settledAmountCents,
          settled: payment.isSettled,
        ),
  ];

  int balanceCents(String folioRef, {Iterable<FolioSettlement>? settlements}) =>
      folioBalanceCents(
        folioRef: folioRef,
        charges: _store.charges(),
        settlements: settlements ?? settlementsOf(folioRef),
      );

  /// Folios elegíveis para lançamento, para **seleção por lista** na tela
  /// (§1.4 — nunca digitação de quarto): `stay` aberto com estadia
  /// `no_local`, mais contas `agency` abertas do empreendimento.
  List<GuestFolio> eligibleFolios({
    required String placeId,
    required Map<String, FolioStaySnapshot> staysByRef,
  }) {
    return _store.folios().where((folio) {
      if (!folio.isOpen || folio.placeId != placeId) return false;
      if (folio.kind == FolioKind.agency) return true;
      final stay = staysByRef[folio.reservationRef];
      return stay != null && stay.isInHouse;
    }).toList();
  }

  // ── folio.open (§6.1) ───────────────────────────────────────────────

  /// Cascata do check-in: abre a conta da estadia que acabou de entrar
  /// (`res_* → no_local`). Idempotente por natureza — se já existe folio
  /// aberto para a estadia (replay, segundo tablet, recuperação), devolve
  /// o vigente em vez de falhar o check-in.
  Future<FolioOpenResult> openOnCheckIn({
    required FolioStaySnapshot stay,
    required String sessionId,
    required FolioActor actor,
    String? roomLabel,
    List<String> subfolios = const [],
    int? creditLimitCents,
  }) async {
    for (final folio in _store.folios()) {
      if (folio.isOpen &&
          folio.kind == FolioKind.stay &&
          folio.reservationRef == stay.reservationRef) {
        return FolioOpenResult(folio: folio);
      }
    }
    return openStay(
      stay: stay,
      sessionId: sessionId,
      actor: actor,
      roomLabel: roomLabel,
      subfolios: subfolios,
      creditLimitCents: creditLimitCents,
    );
  }

  /// Abertura explícita `kind=stay` (recuperação quando o check-in não
  /// cascateou). Colisão de chave natural rejeita `FOLIO_ALREADY_OPEN`.
  Future<FolioOpenResult> openStay({
    required FolioStaySnapshot stay,
    required String sessionId,
    required FolioActor actor,
    String? folioRef,
    String? roomLabel,
    List<String> subfolios = const [],
    int? creditLimitCents,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateFolio(idempotencyKey);
    if (duplicate != null) return FolioOpenResult(folio: duplicate);
    actor.ensurePlace(stay.placeId);
    if (!stay.isInHouse) {
      throw FolioConflict(
        'STAY_NOT_IN_HOUSE',
        409,
        entityId: stay.reservationRef,
      );
    }
    final now = _clock();
    final token = SecureIds.traceId() + SecureIds.traceId();
    final folio = GuestFolio(
      folioRef: folioRef ?? _ref('fol_'),
      placeId: stay.placeId,
      kind: FolioKind.stay,
      reservationRef: stay.reservationRef,
      roomLabel:
          roomLabel ??
          stay.stayCode ??
          stay.tableLabel ??
          _generatedRoomLabel(),
      subfolios: subfolios,
      creditLimitCents: creditLimitCents,
      accountTokenVerifier: tokenVerifier(token),
      accountTokenIssuedAt: now,
      accountTokenExpiresAt: now.add(accountTokenTtl),
      sessionId: sessionId,
      openedAt: now,
    );
    FolioNaturalKeys.ensureFolioCanOpen(folio, _store.folios());
    await _persistFolio(folio, idempotencyKey);
    return FolioOpenResult(folio: folio, accountToken: token);
  }

  /// Abertura explícita `kind=agency` (§6.1 perfil b): sem token público.
  Future<FolioOpenResult> openAgency({
    required String placeId,
    required String agencyRef,
    required String period,
    required String sessionId,
    required FolioActor actor,
    String? folioRef,
    int? creditLimitCents,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateFolio(idempotencyKey);
    if (duplicate != null) return FolioOpenResult(folio: duplicate);
    actor.ensurePlace(placeId);
    final folio = GuestFolio(
      folioRef: folioRef ?? _ref('fol_'),
      placeId: placeId,
      kind: FolioKind.agency,
      agencyRef: agencyRef,
      period: period,
      creditLimitCents: creditLimitCents,
      sessionId: sessionId,
      openedAt: _clock(),
    );
    FolioNaturalKeys.ensureFolioCanOpen(folio, _store.folios());
    await _persistFolio(folio, idempotencyKey);
    return FolioOpenResult(folio: folio);
  }

  // ── reemissão do token /conta (§9) ──────────────────────────────────

  /// Operador reemite o token `/conta` de estadia aberta (>24h ou link
  /// perdido/vazado): token novo revoga o anterior na hora (só o
  /// verificador novo persiste — o Hub resolve por verificador, então o
  /// antigo vira `not_found`), TTL de 24h desde **esta** emissão
  /// (`account_token_issued_at`), claro só neste retorno, uma vez.
  /// Agência não tem token público e folio terminal não reabre acesso:
  /// ambos recusam. A mutação entra na outbox como upsert do folio
  /// (verificador + issued/expires, nunca o claro) — offline, a
  /// revogação vale no servidor quando a outbox drenar.
  Future<FolioTokenReissueResult> reissueAccountToken({
    required String folioRef,
    required FolioActor actor,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicateFolio(idempotencyKey);
    if (duplicate != null) {
      // Replay: o token já foi entregue uma vez e não é recuperável.
      return FolioTokenReissueResult(folio: duplicate);
    }
    final folio = _requireOpenFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    if (folio.kind != FolioKind.stay) {
      throw FolioConflict(
        'FOLIO_KIND_INVALID',
        422,
        entityId: folioRef,
        message: 'agency não tem account_token (§2/§9)',
      );
    }
    final now = _clock();
    var token = SecureIds.traceId() + SecureIds.traceId();
    while (tokenVerifier(token) == folio.accountTokenVerifier) {
      token = SecureIds.traceId() + SecureIds.traceId();
    }
    final reissued = folio.copyWith(
      accountTokenVerifier: tokenVerifier(token),
      accountTokenIssuedAt: now,
      accountTokenExpiresAt: now.add(accountTokenTtl),
    );
    await _persistFolio(reissued, idempotencyKey);
    return FolioTokenReissueResult(folio: reissued, accountToken: token);
  }

  String _generatedRoomLabel() =>
      'H-${SecureIds.short(length: 4).toUpperCase()}';

  GuestFolio? _duplicateFolio(String? idempotencyKey) {
    if (idempotencyKey == null) return null;
    final ref = _store.processedResult(idempotencyKey);
    return ref == null ? null : folioByRef(ref);
  }

  Future<void> _persistFolio(GuestFolio folio, String? idempotencyKey) async {
    await _store.saveFolio(folio);
    await _record([
      SyncMutation.upsert(
        OutboxStore.entityGuestFolio,
        folio.folioRef,
        folio.toJson(),
      ),
    ]);
    if (idempotencyKey != null) {
      await _store.markProcessed(idempotencyKey, folio.folioRef);
    }
  }

  // ── folio.close (§6.2) ──────────────────────────────────────────────

  /// Saldo 0 → `settled`; saldo > 0 exige `mode=unpaid` + `reason` →
  /// `closed_unpaid`. O token revoga no desfecho (expira de imediato; o
  /// verificador permanece para auditoria, §9).
  Future<GuestFolio> close({
    required String folioRef,
    required FolioActor actor,
    String? mode,
    String? reason,
    Iterable<FolioSettlement>? settlements,
  }) async {
    final folio = _requireOpenFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    final now = _clock();
    final balance = balanceCents(folioRef, settlements: settlements);
    final GuestFolio closed;
    if (balance <= 0) {
      closed = folio.copyWith(
        state: FolioState.settled,
        settledAt: now,
        accountTokenExpiresAt: now,
      );
    } else {
      if (mode != 'unpaid' || reason == null || reason.trim().isEmpty) {
        throw FolioConflict('FOLIO_BALANCE_UNSETTLED', 409, entityId: folioRef);
      }
      closed = folio.copyWith(
        state: FolioState.closedUnpaid,
        closedAt: now,
        accountTokenExpiresAt: now,
      );
    }
    await _persistFolio(closed, null);
    return closed;
  }

  // ── folio.transfer (§6.3) ───────────────────────────────────────────

  /// Move os charges `posted` para o folio `agency` e encerra a origem
  /// como `transferred`. Só gerente; bloqueia com pedido aberto
  /// (`ORDER_PENDING`) — o pedido ainda não virou charge.
  Future<GuestFolio> transfer({
    required String folioRef,
    required String agencyFolioRef,
    required FolioActor actor,
    required String reason,
  }) async {
    final origin = _requireOpenFolio(folioRef);
    actor.ensurePlace(origin.placeId);
    if (!actor.isManager) {
      throw FolioConflict('FORBIDDEN_ROLE', 403);
    }
    if (origin.kind != FolioKind.stay) {
      throw FolioConflict('AGENCY_FOLIO_REQUIRED', 409, entityId: folioRef);
    }
    final destination = folioByRef(agencyFolioRef);
    if (destination == null ||
        !destination.isOpen ||
        destination.kind != FolioKind.agency) {
      throw FolioConflict(
        'AGENCY_FOLIO_REQUIRED',
        409,
        entityId: agencyFolioRef,
      );
    }
    if (destination.placeId != origin.placeId) {
      throw FolioConflict('TRANSFER_SCOPE_MISMATCH', 409);
    }
    FolioNaturalKeys.ensureNoPendingOrder(folioRef, _store.orders());

    final mutations = <SyncMutation>[];
    for (final charge in _store.charges()) {
      if (charge.folioRef != folioRef || !charge.isPosted) continue;
      // charge.transferred: mesmo charge, novo folio — a série preserva
      // o lançamento original e o saldo sai da origem (§1.3/§6.3).
      final moved = charge.transferredTo(agencyFolioRef);
      await _store.saveCharge(moved);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityFolioCharge,
          moved.chargeRef,
          moved.toJson(),
        ),
      );
    }
    final now = _clock();
    final transferred = origin.copyWith(
      state: FolioState.transferred,
      closedAt: now,
      accountTokenExpiresAt: now,
    );
    await _store.saveFolio(transferred);
    mutations.add(
      SyncMutation.upsert(
        OutboxStore.entityGuestFolio,
        transferred.folioRef,
        transferred.toJson(),
      ),
    );
    await _record(mutations);
    return transferred;
  }

  // ── folio.correct (§6.6) ────────────────────────────────────────────

  /// Correção auditável do folio — papel corretor (coordenador/admin,
  /// §13). Corrigíveis: `room_label`, `subfolios`, `credit_limit_cents`,
  /// `period` (agency aberta). Remover subconta com charges rejeita.
  Future<GuestFolio> correctFolio({
    required String folioRef,
    required FolioActor actor,
    String? roomLabel,
    List<String>? subfolios,
    int? creditLimitCents,
    bool clearCreditLimit = false,
    String? period,
  }) async {
    final folio = _requireOpenFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    if (!actor.isCoordinator) {
      throw FolioConflict('FORBIDDEN_ROLE', 403);
    }
    if (subfolios != null) {
      final removed = folio.subfolios.where((s) => !subfolios.contains(s));
      for (final subfolio in removed) {
        final inUse = _store.charges().any(
          (c) => c.folioRef == folioRef && c.subfolioRef == subfolio,
        );
        if (inUse) {
          throw FolioConflict(
            'SUBFOLIO_HAS_CHARGES',
            409,
            entityId: folioRef,
            message: 'subconta $subfolio tem lançamentos',
          );
        }
      }
    }
    if (period != null && folio.kind != FolioKind.agency) {
      throw FolioConflict('FOLIO_KIND_INVALID', 422);
    }
    final corrected = folio.copyWith(
      roomLabel: roomLabel,
      subfolios: subfolios,
      creditLimitCents: creditLimitCents,
      clearCreditLimit: clearCreditLimit,
      period: period,
    );
    if (period != null) {
      FolioNaturalKeys.ensureFolioCanOpen(corrected, _store.folios());
    }
    await _persistFolio(corrected, null);
    return corrected;
  }

  // ── charge.post (§6.4) ──────────────────────────────────────────────

  /// Lança consumo: folio `open` + estadia `no_local` (stay), subconta
  /// existente, saldo projetado dentro do `credit_limit_cents` e
  /// `service_date` civil BRT até amanhã.
  Future<FolioCharge> postCharge({
    required String folioRef,
    required FolioActor actor,
    required String sessionId,
    required ChargeKind kind,
    required String label,
    required int qty,
    required int unitAmountCents,
    String? chargeRef,
    String? subfolioRef,
    String? serviceDate,
    FolioStaySnapshot? stay,
    Iterable<FolioSettlement>? settlements,
    String? idempotencyKey,
  }) async {
    if (idempotencyKey != null) {
      final ref = _store.processedResult(idempotencyKey);
      if (ref != null) return _requireCharge(ref);
    }
    final folio = _requireOpenFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    if (folio.kind == FolioKind.stay && (stay == null || !stay.isInHouse)) {
      throw FolioConflict(
        'STAY_NOT_IN_HOUSE',
        409,
        entityId: folio.reservationRef,
      );
    }
    FolioNaturalKeys.ensureSubfolioExists(folio, subfolioRef);
    final now = _clock();
    final date = serviceDate ?? brtDayKey(now);
    _ensureServiceDateValid(date, now);
    final charge = FolioCharge(
      chargeRef: chargeRef ?? _ref('chg_'),
      folioRef: folioRef,
      placeId: folio.placeId,
      sessionId: sessionId,
      kind: kind,
      label: label,
      qty: qty,
      unitAmountCents: unitAmountCents,
      subfolioRef: subfolioRef,
      serviceDate: date,
      source: ChargeSource.appTablet,
      postedAt: now,
    );
    FolioNaturalKeys.ensureChargeRefAvailable(
      charge.chargeRef,
      _store.charges(),
    );
    final limit = folio.creditLimitCents;
    if (limit != null &&
        balanceCents(folioRef, settlements: settlements) + charge.amountCents >
            limit) {
      throw FolioConflict('CREDIT_LIMIT_EXCEEDED', 409, entityId: folioRef);
    }
    await _persistCharge(charge, idempotencyKey);
    return charge;
  }

  void _ensureServiceDateValid(String serviceDate, DateTime now) {
    final parsed = DateTime.tryParse(serviceDate);
    if (parsed == null ||
        serviceDate.length != 10 ||
        civilDayKey(parsed) != serviceDate) {
      throw FolioConflict('CHARGE_DATE_INVALID', 422);
    }
    // Consumo futuro além de amanhã (dia civil BRT) rejeita (§6.4).
    final tomorrow = brtToday(now).add(const Duration(days: 1));
    if (parsed.isAfter(tomorrow)) {
      throw FolioConflict('CHARGE_DATE_INVALID', 422);
    }
  }

  Future<void> _persistCharge(
    FolioCharge charge,
    String? idempotencyKey,
  ) async {
    await _store.saveCharge(charge);
    await _record([
      SyncMutation.upsert(
        OutboxStore.entityFolioCharge,
        charge.chargeRef,
        charge.toJson(),
      ),
    ]);
    if (idempotencyKey != null) {
      await _store.markProcessed(idempotencyKey, charge.chargeRef);
    }
  }

  // ── charge.void (§6.5) ──────────────────────────────────────────────

  /// Estorno compensatório — nada se apaga. Operador voida até
  /// `voidLimitCents` (default 0 = qualquer estorno exige gerente) e na
  /// mesma sessão do lançamento (§13); gerente voida qualquer valor.
  Future<FolioCharge> voidCharge({
    required String chargeRef,
    required FolioActor actor,
    required String sessionId,
    required String reason,
    int voidLimitCents = 0,
  }) async {
    final charge = _requireCharge(chargeRef);
    actor.ensurePlace(charge.placeId);
    _requireOpenFolio(charge.folioRef);
    if (!charge.isPosted) {
      throw FolioConflict('CHARGE_NOT_POSTED', 409, entityId: chargeRef);
    }
    if (reason.trim().isEmpty) {
      throw FolioConflict(
        'CHARGE_NOT_POSTED',
        422,
        message: 'reason obrigatório',
      );
    }
    final withinOperatorAuthority =
        charge.amountCents <= voidLimitCents && charge.sessionId == sessionId;
    if (!actor.isManager && !withinOperatorAuthority) {
      throw FolioConflict('VOID_EXCEEDS_AUTHORITY', 403, entityId: chargeRef);
    }
    final voided = charge.voided(at: _clock(), reason: reason, by: actor.id);
    await _persistCharge(voided, null);
    return voided;
  }

  // ── charge.correct (§6.6) ───────────────────────────────────────────

  /// Correção auditável de charge `posted` em folio aberto — papel
  /// corretor. Recomputa `amount_cents` derivado.
  Future<FolioCharge> correctCharge({
    required String chargeRef,
    required FolioActor actor,
    String? label,
    int? qty,
    int? unitAmountCents,
    String? subfolioRef,
    bool clearSubfolio = false,
    ChargeKind? kind,
    String? serviceDate,
  }) async {
    final charge = _requireCharge(chargeRef);
    actor.ensurePlace(charge.placeId);
    final folio = _requireOpenFolio(charge.folioRef);
    if (!actor.isCoordinator) {
      throw FolioConflict('FORBIDDEN_ROLE', 403);
    }
    if (!charge.isPosted) {
      throw FolioConflict('CHARGE_NOT_POSTED', 409, entityId: chargeRef);
    }
    if (!clearSubfolio) {
      FolioNaturalKeys.ensureSubfolioExists(folio, subfolioRef);
    }
    if (serviceDate != null) _ensureServiceDateValid(serviceDate, _clock());
    final corrected = charge.corrected(
      label: label,
      qty: qty,
      unitAmountCents: unitAmountCents,
      subfolioRef: subfolioRef,
      clearSubfolio: clearSubfolio,
      kind: kind,
      serviceDate: serviceDate,
    );
    await _persistCharge(corrected, null);
    return corrected;
  }
}
