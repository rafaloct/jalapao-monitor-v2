/// Fachada da UI do folio no tablet (operador).
///
/// A tela não fala com `PlaceProvider` nem com a outbox diretamente:
/// lê projeções locais e executa os comandos offline já existentes
/// (`FolioCommands` inc. 2 + `MealOrderCommands` inc. 3), que validam
/// elegibilidade, persistem a projeção e registram na outbox. Saldo é
/// sempre derivado (spec §1.3) — nenhum total é digitado ou guardado.
///
/// Settlement (acerto, inc. 4) é o `payment` existente com
/// `linked_ref=fol_*` (spec §5), executado por
/// `FolioSettlementCommands`: parcela imediata (dinheiro/PIX/cartão)
/// abate o saldo derivado na hora, pagamento misto é N parcelas,
/// parcial mantém a conta aberta com o saldo restante e a parcela que
/// zera liquida a conta (`settled`). Método faturado
/// (`agency_invoice`) nasce `authorized` pendente: **não** abate o
/// saldo nem finge conta acertada — confirma depois, no extrato.
/// O extrato numerado série `F` (`folio_statement`, §10) é emitido
/// pelo `ReceiptIssuer` via callback injetado ([printStatement]).
library;

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../models/ephemeral_group_code.dart';
import '../../models/folio.dart';
import '../../models/menu_item.dart';
import '../../models/payment.dart';
import '../../providers/enterprise_provider.dart';
import '../../providers/place_provider.dart';
import '../../utils/brt.dart';
import '../../utils/folio_labels.dart';
import '../auth_service.dart';
import '../device_session.dart';
import '../payments/menu_cache_store.dart';
import '../payments/menu_service.dart';
import '../payments/order_charge_service.dart';
import '../payments/pay_api_client.dart';
import 'folio_commands.dart';
import 'folio_settlement.dart';
import 'folio_statement.dart';
import 'meal_order_commands.dart';

/// Emite o extrato numerado (`folio_statement` série `F`, §10) e
/// enfileira a impressão; devolve o número do documento. Injetado
/// para a tela/teste não conhecerem o `ReceiptIssuer`.
typedef FolioStatementIssuer = Future<String> Function({
  required GuestFolio folio,
  required String placeName,
  required FolioStatement statement,
});

/// Linha da lista de contas: folio + saldo derivado + elegibilidade.
class FolioListEntry {
  const FolioListEntry({
    required this.folio,
    required this.balanceCents,
    required this.eligible,
    required this.openOrders,
    this.ineligibleReason,
    this.stayCode,
  });

  final GuestFolio folio;
  final int balanceCents;

  /// Pode receber lançamento agora (aberta + estadia `no_local`, §1.4).
  final bool eligible;
  final String? ineligibleReason;
  final int openOrders;

  /// Código `G-###` da estadia (reserva anônima), p/ a lista mostrar
  /// qual conta é qual sem expor nome de hóspede.
  final String? stayCode;
}

/// Estadia `no_local` ainda sem conta (recuperação do §6.1 perfil b:
/// o check-in não cascateou neste tablet, ex.: conta aberta em outro
/// aparelho ainda não sincronizou).
class StayWithoutFolio {
  const StayWithoutFolio({required this.stay, this.paxQty});

  final FolioStaySnapshot stay;
  final int? paxQty;
}

/// Resumo de um serviço na tela da cozinha (§1.6/§8.4).
class KitchenServiceSummary {
  const KitchenServiceSummary({
    required this.service,
    required this.covers,
    required this.orders,
    required this.cutoffAt,
  });

  final MealService service;
  final MealOrderCovers covers;
  final List<MealOrder> orders;

  /// Cutoff derivado do primeiro pedido, ou o default da spec
  /// (16:00 BRT) quando ainda não há pedido no serviço.
  final DateTime cutoffAt;
}

class FolioOperator extends ChangeNotifier {
  FolioOperator({
    required FolioCommands commands,
    required MealOrderCommands mealCommands,
    FolioSettlementCommands? settlement,
    List<Payment> Function()? payments,
    FolioStatementIssuer? issueStatement,
    Future<List<MenuItem>> Function(String placeId)? menuItemsLoader,
    required List<GuestFolio> Function() folios,
    required List<FolioCharge> Function() charges,
    required List<MealOrder> Function() orders,
    required Map<String, FolioStaySnapshot> Function(String placeId) staysByRef,
    required List<StayWithoutFolio> Function(String placeId) staysOnSite,
    required FolioActor Function() actor,
    required String Function() sessionId,
    required int Function() pendingOutboxCount,
    required String? Function() syncError,
    DateTime? Function()? lastSyncAt,
    required Future<void> Function() forceSync,
    void Function()? onChanged,
    Listenable? upstream,
  }) : _commands = commands,
       _mealCommands = mealCommands,
       _settlement = settlement,
       _payments = payments,
       _issueStatement = issueStatement,
       _menuItemsLoader = menuItemsLoader,
       _folios = folios,
       _charges = charges,
       _orders = orders,
       _staysByRef = staysByRef,
       _staysOnSite = staysOnSite,
       _actor = actor,
       _sessionId = sessionId,
       _pendingOutboxCount = pendingOutboxCount,
       _syncError = syncError,
       _lastSyncAt = lastSyncAt ?? (() => null),
       _forceSync = forceSync,
       _onChanged = onChanged,
       _upstream = upstream {
    _upstream?.addListener(_relay);
  }

  /// Liga a fachada ao app: comandos/projeção do [PlaceProvider],
  /// ator do gestor logado ou do tablet (mesma regra de
  /// `field_actor.dart`) e estado de sync da outbox.
  factory FolioOperator.fromContext(
    BuildContext context, {
    required String placeId,
  }) {
    final provider = context.read<PlaceProvider>();
    final auth = context.read<AuthService>();
    final enterprise = context.read<EnterpriseProvider>();
    return FolioOperator(
      commands: provider.folioCommands,
      mealCommands: provider.mealOrderCommands,
      settlement: provider.folioSettlement,
      payments: () => provider.allFolioPayments,
      menuItemsLoader: (placeId) async {
        // Cardápio do local (online renova o cache; offline cai no
        // cache da última sincronia) p/ pré-preencher o preço do
        // lançamento — valor continua editável, nada é cobrado aqui.
        MenuCacheStore? cache;
        try {
          cache = await MenuCacheStore.open();
        } catch (_) {
          cache = null;
        }
        try {
          final result = await MenuService(
            pb: DeviceSession.client(),
            charge: OrderChargeService(api: PayApiClient()),
            cache: cache,
          ).loadItems(placeId);
          return result.items;
        } catch (_) {
          return cache?.itemsFor(placeId) ?? const <MenuItem>[];
        }
      },
      issueStatement:
          ({required folio, required placeName, required statement}) async {
            final receipt = await enterprise.issueFolioStatement(
              placeId: folio.placeId,
              placeName: placeName,
              statement: statement,
              sessionId: provider.folioSessionId,
              deviceId: provider.tabletId.isEmpty ? null : provider.tabletId,
            );
            return receipt.receiptNumber;
          },
      folios: () => provider.allFolios,
      charges: () => provider.allFolioCharges,
      orders: () => provider.allMealOrders,
      staysByRef: provider.folioStaysByRef,
      staysOnSite: (id) => [
        for (final r in provider.onSiteByPlace(id))
          StayWithoutFolio(
            stay: FolioStaySnapshot(
              reservationRef: r.id,
              placeId: r.placeId,
              status: r.status,
              tableLabel: r.tableLabel,
              stayCode: EphemeralGroupCode.normalize(r.guestName),
              paxQty: r.paxQty,
            ),
            paxQty: r.paxQty,
          ),
      ],
      actor: () {
        final name = auth.gestorName?.trim() ?? '';
        if (auth.isLoggedIn && name.isNotEmpty) {
          final rawRole = auth.pb.authStore.record?.data['role'] as String?;
          return FolioActor(
            id: name,
            role:
                const {
                  'gestor',
                  'gerente',
                  'coordenador',
                  'admin',
                  'fiscal',
                }.contains(rawRole)
                ? rawRole!
                : 'gestor',
            placeId: placeId,
          );
        }
        final tablet = provider.tabletId.isNotEmpty
            ? provider.tabletId
            : 'tablet-sem-id';
        return FolioActor(
          id: 'operador:$tablet',
          role: 'operador',
          placeId: placeId,
        );
      },
      sessionId: () => provider.folioSessionId,
      pendingOutboxCount: () => provider.pendingOutboxCount,
      syncError: () => provider.lastSyncError,
      // Mesma fonte da home (#374): sem isto Contas mostrava "Ainda não
      // sincronizou" com a home já sincronizada.
      lastSyncAt: () => provider.lastSyncAt,
      forceSync: provider.forceSync,
      onChanged: provider.notifyFolioChanged,
      upstream: provider,
    );
  }

  final FolioCommands _commands;
  final MealOrderCommands _mealCommands;
  final FolioSettlementCommands? _settlement;
  final List<Payment> Function()? _payments;
  final FolioStatementIssuer? _issueStatement;
  final Future<List<MenuItem>> Function(String placeId)? _menuItemsLoader;
  final Map<String, List<MenuItem>> _menuCache = {};
  final List<GuestFolio> Function() _folios;
  final List<FolioCharge> Function() _charges;
  final List<MealOrder> Function() _orders;
  final Map<String, FolioStaySnapshot> Function(String placeId) _staysByRef;
  final List<StayWithoutFolio> Function(String placeId) _staysOnSite;
  final FolioActor Function() _actor;
  final String Function() _sessionId;
  final int Function() _pendingOutboxCount;
  final String? Function() _syncError;
  final DateTime? Function() _lastSyncAt;
  final Future<void> Function() _forceSync;
  final void Function()? _onChanged;
  final Listenable? _upstream;

  void _relay() => notifyListeners();

  /// Solta a assinatura no provider quando a tela sai. Não chama
  /// `dispose()` do ChangeNotifier: o `ListenableBuilder` da tela
  /// ainda remove o listener dele depois do `dispose` do pai, e
  /// remover listener de notifier disposto quebra em debug.
  void detachFromUpstream() {
    _upstream?.removeListener(_relay);
  }

  FolioActor get actor => _actor();
  bool get isManager => actor.isManager;
  bool get isCoordinator => actor.isCoordinator;
  int get pendingOutboxCount => _pendingOutboxCount();
  String? get syncError => _syncError();

  /// Último sync confirmado do aparelho (#374) — mesma fonte da home.
  DateTime? get lastSyncAt => _lastSyncAt();
  Future<void> forceSync() => _forceSync();

  void _changed() {
    notifyListeners();
    _onChanged?.call();
  }

  // ── consultas (projeção local, offline) ─────────────────────────────

  GuestFolio? folioByRef(String folioRef) => _commands.folioByRef(folioRef);

  int balanceCents(String folioRef) => _commands.balanceCents(folioRef);

  /// Contas do local por seleção em lista — nunca digitar quarto
  /// (§1.4). Abertas primeiro (elegíveis antes), encerradas recentes
  /// depois para o extrato continuar consultável no checkout.
  List<FolioListEntry> entriesForPlace(String placeId) {
    final stays = _staysByRef(placeId);
    final eligibleRefs = _commands
        .eligibleFolios(placeId: placeId, staysByRef: stays)
        .map((f) => f.folioRef)
        .toSet();
    final orders = _orders();
    final entries = <FolioListEntry>[];
    for (final folio in _folios().where((f) => f.placeId == placeId)) {
      final eligible = eligibleRefs.contains(folio.folioRef);
      entries.add(
        FolioListEntry(
          folio: folio,
          balanceCents: balanceCents(folio.folioRef),
          eligible: eligible,
          openOrders: orders
              .where((o) => o.folioRef == folio.folioRef && o.isOpen)
              .length,
          ineligibleReason: folio.isOpen && !eligible
              ? 'Estadia não está no local — lançamento bloqueado'
              : null,
          stayCode: stays[folio.reservationRef]?.stayCode,
        ),
      );
    }
    entries.sort((a, b) {
      int rank(FolioListEntry e) => e.folio.isOpen ? (e.eligible ? 0 : 1) : 2;
      final byRank = rank(a).compareTo(rank(b));
      if (byRank != 0) return byRank;
      return b.folio.openedAt.compareTo(a.folio.openedAt);
    });
    return entries;
  }

  /// Estadias no local sem conta aberta conhecida neste tablet.
  List<StayWithoutFolio> staysWithoutFolio(String placeId) {
    final withFolio = _folios()
        .where((f) => f.isOpen && f.kind == FolioKind.stay)
        .map((f) => f.reservationRef)
        .toSet();
    return _staysOnSite(placeId)
        .where((s) => !withFolio.contains(s.stay.reservationRef))
        .toList();
  }

  /// Extrato: lançamentos atualmente atribuídos à conta, do mais
  /// recente ao mais antigo. Estornados permanecem visíveis (§1.8);
  /// transferidos saem da origem e aparecem no extrato da agência —
  /// a série `charge.transferred` não é projetada localmente.
  List<FolioCharge> statement(String folioRef) {
    final charges = _charges().where((c) => c.folioRef == folioRef).toList()
      ..sort((a, b) => b.postedAt.compareTo(a.postedAt));
    return charges;
  }

  /// Parcelas do acerto da conta, da mais antiga à mais nova (§5).
  /// `authorized` pendente aparece no extrato sem abater o saldo.
  List<Payment> paymentsForFolio(String folioRef) {
    final payments =
        (_payments?.call() ?? const <Payment>[])
            .where((p) => p.linkedRef == folioRef)
            .toList()
          ..sort((a, b) => a.authorizedAt.compareTo(b.authorizedAt));
    return payments;
  }

  /// Soma das parcelas faturadas ainda pendentes de confirmação.
  int pendingPaymentsCents(String folioRef) =>
      paymentsForFolio(folioRef)
          .where((p) => p.isAuthorized)
          .fold(0, (sum, p) => sum + p.amountCents);

  bool get canSettle => _settlement != null;
  bool get canPrintStatement => _issueStatement != null;

  /// Extrato itemizado derivado do estado corrente (§10): charges,
  /// parcelas, subcontas e saldo — nenhum total digitado.
  FolioStatement statementDocument(GuestFolio folio) => buildFolioStatement(
    folio: folio,
    charges: _charges(),
    payments: _payments?.call() ?? const [],
  );

  Map<String?, int> subfolioTotals(String folioRef) =>
      folioSubfolioTotalsCents(folioRef: folioRef, charges: _charges());

  List<MealOrder> ordersForFolio(String folioRef) {
    final orders = _mealCommands.ordersForFolio(folioRef)
      ..sort((a, b) => b.placedAt.compareTo(a.placedAt));
    return orders;
  }

  /// Contas de agência abertas do local (destino de transferência).
  List<GuestFolio> openAgencyFolios(String placeId) => _folios()
      .where(
        (f) => f.placeId == placeId && f.isOpen && f.kind == FolioKind.agency,
      )
      .toList();

  /// Cozinha do dia: covers por serviço, `toPrepare` = confirmados.
  List<KitchenServiceSummary> kitchenForDay({
    required String placeId,
    required String serviceDate,
  }) {
    return [
      // Ordem do dia na cozinha: café → almoço → jantar.
      for (final service in const [
        MealService.breakfast,
        MealService.lunch,
        MealService.dinner,
      ])
        () {
          final orders = _mealCommands.ordersForService(
            placeId: placeId,
            serviceDate: serviceDate,
            service: service,
          );
          return KitchenServiceSummary(
            service: service,
            covers: _mealCommands.coversFor(
              placeId: placeId,
              serviceDate: serviceDate,
              service: service,
            ),
            orders: orders,
            cutoffAt: orders.isNotEmpty
                ? orders.first.cutoffAt
                : MealOrderCommands.cutoffAtFor(serviceDate: serviceDate),
          );
        }(),
    ];
  }

  /// Código `G-###` da estadia da conta, quando houver.
  String? stayCodeFor(GuestFolio folio) => _stayFor(folio)?.stayCode;

  /// Item do cardápio do local correspondente ao rótulo (ex.:
  /// `Jantar`), p/ pré-preencher o preço editável do lançamento.
  /// Sem cardápio/correspondência devolve `null` — nunca inventa preço.
  Future<MenuItem?> menuItemFor({
    required String placeId,
    required String label,
  }) async {
    final loader = _menuItemsLoader;
    if (loader == null) return null;
    var items = _menuCache[placeId];
    if (items == null) {
      try {
        items = await loader(placeId);
      } catch (_) {
        items = const <MenuItem>[];
      }
      _menuCache[placeId] = items;
    }
    return menuItemForLabel(items, label);
  }

  FolioStaySnapshot? _stayFor(GuestFolio folio) {
    if (folio.kind != FolioKind.stay) return null;
    return _staysByRef(folio.placeId)[folio.reservationRef];
  }

  // ── comandos (outbox offline-first) ─────────────────────────────────

  /// Abertura explícita de recuperação (§6.1 perfil b), com subcontas
  /// geradas `H-1…H-n` quando o grupo separa extras por hóspede.
  Future<GuestFolio> openStayFolio(
    StayWithoutFolio entry, {
    int subfolioCount = 0,
  }) async {
    final result = await _commands.openOnCheckIn(
      stay: entry.stay,
      sessionId: _sessionId(),
      actor: actor,
      subfolios: [for (var i = 1; i <= subfolioCount; i++) 'H-$i'],
    );
    _changed();
    return result.folio;
  }

  Future<GuestFolio> openAgencyFolio({
    required String placeId,
    required String agencyRef,
    required String period,
  }) async {
    final result = await _commands.openAgency(
      placeId: placeId,
      agencyRef: agencyRef.trim(),
      period: period,
      sessionId: _sessionId(),
      actor: actor,
    );
    _changed();
    return result.folio;
  }

  Future<FolioCharge> postCharge({
    required GuestFolio folio,
    required ChargeKind kind,
    required String label,
    required int qty,
    required int unitAmountCents,
    String? subfolioRef,
  }) async {
    final charge = await _commands.postCharge(
      folioRef: folio.folioRef,
      actor: actor,
      sessionId: _sessionId(),
      kind: kind,
      label: label.trim(),
      qty: qty,
      unitAmountCents: unitAmountCents,
      subfolioRef: subfolioRef,
      stay: _stayFor(folio),
    );
    _changed();
    return charge;
  }

  Future<FolioCharge> voidCharge({
    required FolioCharge charge,
    required String reason,
  }) async {
    final voided = await _commands.voidCharge(
      chargeRef: charge.chargeRef,
      actor: actor,
      sessionId: _sessionId(),
      reason: reason.trim(),
    );
    _changed();
    return voided;
  }

  /// Adiciona a próxima subconta gerada (`H-n`). Correção auditável é
  /// papel corretor (§6.6/§13) — a tela só oferece a quem pode.
  Future<GuestFolio> addSubfolio(GuestFolio folio) async {
    final next = 'H-${folio.subfolios.length + 1}';
    final corrected = await _commands.correctFolio(
      folioRef: folio.folioRef,
      actor: actor,
      subfolios: [...folio.subfolios, next],
    );
    _changed();
    return corrected;
  }

  Future<MealOrder> placeOrder({
    required GuestFolio folio,
    required MealService service,
    required String serviceDate,
    required int covers,
    String? itemLabel,
    int? unitAmountCents,
    String? notes,
  }) async {
    final order = await _mealCommands.placeOrder(
      folioRef: folio.folioRef,
      actor: actor,
      sessionId: _sessionId(),
      service: service,
      serviceDate: serviceDate,
      covers: covers,
      itemLabel: (itemLabel == null || itemLabel.trim().isEmpty)
          ? null
          : itemLabel.trim(),
      unitAmountCents: unitAmountCents,
      notes: (notes == null || notes.trim().isEmpty) ? null : notes.trim(),
      stay: _stayFor(folio),
    );
    _changed();
    return order;
  }

  Future<MealOrder> confirmOrder(MealOrder order) async {
    final confirmed = await _mealCommands.confirmOrder(
      orderRef: order.orderRef,
      actor: actor,
    );
    _changed();
    return confirmed;
  }

  Future<MealOrder> cancelOrder(MealOrder order, String reason) async {
    final cancelled = await _mealCommands.cancelOrder(
      orderRef: order.orderRef,
      actor: actor,
      reason: reason.trim(),
    );
    _changed();
    return cancelled;
  }

  /// Servir = `order.fulfill`: gera o charge em cascata (§6.8).
  Future<MealOrderFulfillResult> fulfillOrder(MealOrder order) async {
    final result = await _mealCommands.fulfillOrder(
      orderRef: order.orderRef,
      actor: actor,
      sessionId: _sessionId(),
    );
    _changed();
    return result;
  }

  FolioSettlementCommands get _requireSettlement {
    final settlement = _settlement;
    if (settlement == null) {
      throw StateError('settlement do folio não ligado nesta fachada');
    }
    return settlement;
  }

  /// Registra uma parcela do acerto (§5) e devolve o resultado com o
  /// saldo restante derivado:
  /// - método imediato (dinheiro/PIX/cartão): `payment.settle` direto,
  ///   abate na hora; parcial mantém a conta aberta, a parcela que
  ///   zera liquida (`settled`);
  /// - `agency_invoice` em conta de agência pelo saldo integral:
  ///   liquidação em lote da competência (`settleAgencyBatch`);
  /// - `agency_invoice` parcial ou em conta de estadia:
  ///   `payment.authorize` — nasce pendente, **não** abate o saldo.
  Future<FolioSettlementResult> settle({
    required GuestFolio folio,
    required String methodRef,
    required int amountCents,
  }) async {
    final settlement = _requireSettlement;
    PaymentMethod? method;
    for (final candidate in defaultPaymentMethods) {
      if (candidate.methodRef == methodRef) method = candidate;
    }
    final FolioSettlementResult result;
    if (method != null && method.isAgencyInvoice) {
      result =
          folio.kind == FolioKind.agency &&
              amountCents == balanceCents(folio.folioRef)
          ? await settlement.settleAgencyBatch(
              folioRef: folio.folioRef,
              actor: actor,
              sessionId: _sessionId(),
              methodRef: methodRef,
            )
          : await settlement.authorizePayment(
              folioRef: folio.folioRef,
              actor: actor,
              sessionId: _sessionId(),
              methodRef: methodRef,
              amountCents: amountCents,
              channel: PaymentChannel.agency,
            );
    } else {
      result = await settlement.settlePayment(
        folioRef: folio.folioRef,
        actor: actor,
        sessionId: _sessionId(),
        methodRef: methodRef,
        amountCents: amountCents,
      );
    }
    _changed();
    return result;
  }

  /// Confirma parcela faturada pendente (`payment.settle` perfil a):
  /// só agora ela abate o saldo — e liquida a conta se zerar.
  Future<FolioSettlementResult> confirmPayment(Payment payment) async {
    final result = await _requireSettlement.confirmPayment(
      paymentRef: payment.paymentRef,
      actor: actor,
    );
    _changed();
    return result;
  }

  /// Cancela parcela faturada pendente (`payment.void`), com motivo.
  Future<FolioSettlementResult> voidPayment(
    Payment payment, {
    required String reason,
  }) async {
    final result = await _requireSettlement.voidPayment(
      paymentRef: payment.paymentRef,
      actor: actor,
      reason: reason.trim(),
    );
    _changed();
    return result;
  }

  /// Emite e enfileira a impressão do extrato numerado série `F`
  /// (§10); devolve o número do documento. Falha física de impressão
  /// não bloqueia: o documento existe e o job fica na fila.
  Future<String> printStatement(
    GuestFolio folio, {
    required String placeName,
  }) async {
    final issue = _issueStatement;
    if (issue == null) {
      throw StateError('emissor de extrato não ligado nesta fachada');
    }
    final number = await issue(
      folio: folio,
      placeName: placeName,
      statement: statementDocument(folio),
    );
    _changed();
    return number;
  }

  /// Fechamento (§6.2): saldo derivado 0 (charges menos parcelas
  /// settled do acerto) → acertada; saldo > 0 exige `mode=unpaid` +
  /// motivo. Parcela pendente não zera saldo, então não fecha como
  /// acertada por este caminho.
  Future<GuestFolio> closeFolio(
    GuestFolio folio, {
    bool unpaid = false,
    String? reason,
    Iterable<FolioSettlement> settlements = const [],
  }) async {
    final closed = await _commands.close(
      folioRef: folio.folioRef,
      actor: actor,
      mode: unpaid ? 'unpaid' : null,
      reason: reason?.trim(),
      settlements: settlements,
    );
    _changed();
    return closed;
  }

  /// Transferência p/ conta de agência (gerente, §6.3).
  Future<GuestFolio> transferFolio({
    required GuestFolio folio,
    required GuestFolio agencyFolio,
    required String reason,
  }) async {
    final transferred = await _commands.transfer(
      folioRef: folio.folioRef,
      agencyFolioRef: agencyFolio.folioRef,
      actor: actor,
      reason: reason.trim(),
    );
    _changed();
    return transferred;
  }

  /// Competência corrente `YYYY-MM` (dia civil BRT).
  static String currentPeriod([DateTime? now]) =>
      brtDayKey(now ?? DateTime.now()).substring(0, 7);
}
