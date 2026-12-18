/// Settlement do folio (FOL-01 Incremento 4, `docs/contracts/folio.md` §5).
///
/// **Não há entidade `folio_settlement` nem comando de pagamento novo:**
/// cada parcela do acerto é o `payment` já contratado
/// (`payment-print-events.md` §5) com `linked_ref=fol_*` e `method_ref`
/// do catálogo do empreendimento (`payment-methods-config.md`).
/// Pagamento misto = N payments; agência em lote = um payment
/// `channel=agency` de método `agency_invoice` (deferred) por
/// competência. O folio vira `settled` quando o saldo derivado (§1.3)
/// zera; `payment.authorized` pendente mantém o folio `open` sem
/// bloquear o checkout (princípio 5) — o pendente vira finding
/// `open_folio`/`open_payment` no fechamento diário (§11).
///
/// Offline-first como os demais comandos: valida contra a projeção
/// local, persiste e registra na outbox transacional; retry com a mesma
/// `idempotency_key` devolve a parcela já aplicada (`duplicate`), nunca
/// cobra duas vezes. Saldo é sempre derivado, nunca persistido.
library;

import '../../db/outbox_store.dart';
import '../../models/folio.dart';
import '../../models/payment.dart';
import '../../utils/secure_id.dart';
import 'folio_commands.dart';

/// Resultado de uma parcela do acerto: o payment aplicado e o folio
/// após a parcela (pode ter virado `settled` nesta parcela).
class FolioSettlementResult {
  const FolioSettlementResult({
    required this.payment,
    required this.folio,
    required this.balanceCents,
  });

  final Payment payment;
  final GuestFolio folio;

  /// Saldo derivado restante após a parcela (0 = liquidado).
  final int balanceCents;

  bool get folioSettled => folio.state == FolioState.settled;
}

class FolioSettlementCommands {
  FolioSettlementCommands({
    required FolioLocalStore store,
    required FolioMutationRecorder recordMutations,
    Iterable<PaymentMethod> catalog = defaultPaymentMethods,
    DateTime Function()? clock,
    String Function(String prefix)? refGenerator,
  }) : _store = store,
       _record = recordMutations,
       _catalog = catalog.toList(),
       _clock = clock ?? (() => DateTime.now().toUtc()),
       _ref = refGenerator ?? _defaultRef;

  final FolioLocalStore _store;
  final FolioMutationRecorder _record;
  final List<PaymentMethod> _catalog;
  final DateTime Function() _clock;
  final String Function(String prefix) _ref;

  static String _defaultRef(String prefix) =>
      '$prefix${SecureIds.short(length: 15 - prefix.length)}';

  // ── consultas ───────────────────────────────────────────────────────

  List<Payment> paymentsOf(String folioRef) =>
      _store.payments().where((p) => p.linkedRef == folioRef).toList()
        ..sort((a, b) => a.authorizedAt.compareTo(b.authorizedAt));

  Payment? paymentByRef(String paymentRef) {
    for (final payment in _store.payments()) {
      if (payment.paymentRef == paymentRef) return payment;
    }
    return null;
  }

  GuestFolio _requireFolio(String folioRef) {
    for (final folio in _store.folios()) {
      if (folio.folioRef == folioRef) return folio;
    }
    throw FolioConflict('FOLIO_NOT_FOUND', 404, entityId: folioRef);
  }

  /// Saldo derivado atual (§1.3): charges `posted` atribuídos ao folio
  /// menos payments settled líquidos de estorno.
  int balanceCents(String folioRef) => folioBalanceCents(
    folioRef: folioRef,
    charges: _store.charges(),
    settlements: [
      for (final payment in paymentsOf(folioRef))
        FolioSettlement(
          folioRef: folioRef,
          amountCents: payment.settledAmountCents,
          settled: payment.isSettled,
        ),
    ],
  );

  // ── parcelas do acerto (§5) ─────────────────────────────────────────

  /// `payment.settle` perfil (b) — pagamento imediato conferido no ato
  /// (dinheiro, PIX conferido). Método `deferred` rejeita
  /// `METHOD_REQUIRES_AUTHORIZE`: o caminho dele é [authorizePayment] →
  /// [confirmPayment]. Parcela parcial mantém o folio `open`; a parcela
  /// que zera o saldo liquida o folio (`settled`, token revogado).
  Future<FolioSettlementResult> settlePayment({
    required String folioRef,
    required FolioActor actor,
    required String sessionId,
    required String methodRef,
    required int amountCents,
    PaymentChannel channel = PaymentChannel.walkIn,
    String? paymentRef,
    String? idempotencyKey,
  }) => _applyPayment(
    folioRef: folioRef,
    actor: actor,
    sessionId: sessionId,
    methodRef: methodRef,
    amountCents: amountCents,
    channel: channel,
    paymentRef: paymentRef,
    idempotencyKey: idempotencyKey,
    directSettle: true,
  );

  /// `payment.authorize` — parcela deferred (ex.: `agency_invoice`,
  /// transferência a confirmar). Nasce `authorized`: **não** abate o
  /// saldo nem bloqueia o checkout; a confirmação posterior é
  /// [confirmPayment].
  Future<FolioSettlementResult> authorizePayment({
    required String folioRef,
    required FolioActor actor,
    required String sessionId,
    required String methodRef,
    required int amountCents,
    PaymentChannel channel = PaymentChannel.walkIn,
    String? paymentRef,
    String? idempotencyKey,
  }) => _applyPayment(
    folioRef: folioRef,
    actor: actor,
    sessionId: sessionId,
    methodRef: methodRef,
    amountCents: amountCents,
    channel: channel,
    paymentRef: paymentRef,
    idempotencyKey: idempotencyKey,
    directSettle: false,
  );

  /// Liquidação em lote da conta de agência (§5): **um** payment
  /// `channel=agency` de método `agency_invoice` pelo saldo integral da
  /// competência. Como o método é deferred, nasce `authorized` e o
  /// folio só vira `settled` quando a agência efetivamente paga e o
  /// operador confirma com [confirmPayment] — espelho da prática
  /// "saldo acumulado que se liquida contra nota/transferência".
  Future<FolioSettlementResult> settleAgencyBatch({
    required String folioRef,
    required FolioActor actor,
    required String sessionId,
    String methodRef = 'pm_conta_agencia',
    String? paymentRef,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicate(idempotencyKey);
    if (duplicate != null) return duplicate;
    final folio = _requireFolio(folioRef);
    if (folio.kind != FolioKind.agency) {
      throw FolioConflict('AGENCY_FOLIO_REQUIRED', 409, entityId: folioRef);
    }
    return _applyPayment(
      folioRef: folioRef,
      actor: actor,
      sessionId: sessionId,
      methodRef: methodRef,
      amountCents: balanceCents(folioRef),
      channel: PaymentChannel.agency,
      paymentRef: paymentRef,
      idempotencyKey: idempotencyKey,
      directSettle: false,
      requireAgencyInvoice: true,
    );
  }

  /// `payment.settle` perfil (a) — confirma parcela `authorized`. Não
  /// revalida o catálogo (o dinheiro pendente segue o ciclo mesmo se o
  /// método foi desabilitado). Replay com a mesma `idempotency_key`
  /// devolve o resultado; confirmar de novo sem a chave rejeita
  /// `PAYMENT_INVALID_STATE`.
  Future<FolioSettlementResult> confirmPayment({
    required String paymentRef,
    required FolioActor actor,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicate(idempotencyKey);
    if (duplicate != null) return duplicate;
    final payment = _requirePayment(paymentRef);
    actor.ensurePlace(payment.placeId);
    final settled = payment.settled(at: _clock());
    return _persist(settled, idempotencyKey);
  }

  /// `payment.void` — cancela parcela ainda `authorized` (ex.: agência
  /// desistiu do faturamento). Settled não voida: é [refundPayment].
  Future<FolioSettlementResult> voidPayment({
    required String paymentRef,
    required FolioActor actor,
    required String reason,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicate(idempotencyKey);
    if (duplicate != null) return duplicate;
    if (reason.trim().isEmpty) {
      throw PaymentConflict(
        'PAYMENT_INVALID_STATE',
        422,
        message: 'reason obrigatório',
      );
    }
    final payment = _requirePayment(paymentRef);
    actor.ensurePlace(payment.placeId);
    return _persist(payment.voided(at: _clock()), idempotencyKey);
  }

  /// `payment.refund` existente (§5 da spec do folio): estorno total ou
  /// parcial de parcela settled, com `reason` obrigatório. O folio
  /// terminal não reabre (D6) — saldo que reaparece após refund em
  /// folio `settled` é divergência do fechamento, não reabertura.
  Future<FolioSettlementResult> refundPayment({
    required String paymentRef,
    required FolioActor actor,
    required String reason,
    int? amountCents,
    String? idempotencyKey,
  }) async {
    final duplicate = _duplicate(idempotencyKey);
    if (duplicate != null) return duplicate;
    if (reason.trim().isEmpty) {
      throw PaymentConflict(
        'PAYMENT_NOT_SETTLED',
        422,
        message: 'reason obrigatório',
      );
    }
    final payment = _requirePayment(paymentRef);
    actor.ensurePlace(payment.placeId);
    final refunded = payment.refunded(at: _clock(), amountCents: amountCents);
    return _persist(refunded, idempotencyKey);
  }

  // ── internos ────────────────────────────────────────────────────────

  Payment _requirePayment(String paymentRef) {
    final payment = paymentByRef(paymentRef);
    if (payment == null) {
      throw PaymentConflict('PAYMENT_NOT_FOUND', 404, entityId: paymentRef);
    }
    return payment;
  }

  FolioSettlementResult? _duplicate(String? idempotencyKey) {
    if (idempotencyKey == null) return null;
    final ref = _store.processedResult(idempotencyKey);
    if (ref == null) return null;
    final payment = paymentByRef(ref);
    if (payment == null) return null;
    return FolioSettlementResult(
      payment: payment,
      folio: _requireFolio(payment.linkedRef),
      balanceCents: balanceCents(payment.linkedRef),
    );
  }

  Future<FolioSettlementResult> _applyPayment({
    required String folioRef,
    required FolioActor actor,
    required String sessionId,
    required String methodRef,
    required int amountCents,
    required PaymentChannel channel,
    required bool directSettle,
    String? paymentRef,
    String? idempotencyKey,
    bool requireAgencyInvoice = false,
  }) async {
    final duplicate = _duplicate(idempotencyKey);
    if (duplicate != null) return duplicate;
    final folio = _requireFolio(folioRef);
    actor.ensurePlace(folio.placeId);
    // Acerto aceita folio `open` e cobrança posterior de `closed_unpaid`
    // (§7.1); `settled` já zerou e `transferred` migrou o saldo para a
    // conta da agência — parcela nova neles é erro de destino.
    if (folio.state != FolioState.open &&
        folio.state != FolioState.closedUnpaid) {
      throw FolioConflict('FOLIO_NOT_OPEN', 409, entityId: folioRef);
    }
    if (folio.kind == FolioKind.agency && channel != PaymentChannel.agency) {
      throw PaymentConflict(
        'METHOD_CHANNEL_MISMATCH',
        409,
        message: 'conta de agência liquida no canal agency (§5)',
      );
    }
    final method = resolvePaymentMethod(
      _catalog,
      methodRef: methodRef,
      placeId: folio.placeId,
      channel: channel,
      directSettle: directSettle,
    );
    if (requireAgencyInvoice && !method.isAgencyInvoice) {
      throw PaymentConflict(
        'METHOD_CHANNEL_MISMATCH',
        409,
        entityId: methodRef,
        message: 'lote de agência exige método agency_invoice (§5)',
      );
    }
    if (amountCents < 1) {
      throw PaymentConflict('PAYMENT_AMOUNT_INVALID', 422, entityId: folioRef);
    }
    // Parcela maior que o saldo derivado é troco/erro de digitação, não
    // acerto: rejeita em vez de deixar saldo negativo silencioso. O
    // teto é o saldo settled-based; parcela authorized pendente não
    // reserva saldo (confirmar depois não é defeito, princípio 5).
    final balance = balanceCents(folioRef);
    if (amountCents > balance) {
      throw PaymentConflict(
        'PAYMENT_EXCEEDS_BALANCE',
        409,
        entityId: folioRef,
        message: 'parcela $amountCents acima do saldo $balance',
      );
    }
    final ref = paymentRef ?? _ref('pay_');
    if (paymentByRef(ref) != null) {
      throw PaymentConflict('PAYMENT_REF_ALREADY_EXISTS', 409, entityId: ref);
    }
    final now = _clock();
    final payment = Payment(
      paymentRef: ref,
      placeId: folio.placeId,
      sessionId: sessionId,
      linkedRef: folioRef,
      methodRef: methodRef,
      amountCents: amountCents,
      channel: channel,
      state: directSettle ? PaymentState.settled : PaymentState.authorized,
      authorizedAt: now,
      settledAt: directSettle ? now : null,
    );
    return _persist(payment, idempotencyKey);
  }

  /// Persiste a parcela e, se ela zerou o saldo de um folio `open`,
  /// liquida o folio na mesma leva de mutações da outbox (payment +
  /// folio sobem juntos; retry não separa os dois).
  Future<FolioSettlementResult> _persist(
    Payment payment,
    String? idempotencyKey,
  ) async {
    await _store.savePayment(payment);
    final mutations = <SyncMutation>[
      SyncMutation.upsert(
        OutboxStore.entityPayment,
        payment.paymentRef,
        payment.toJson(),
      ),
    ];
    var folio = _requireFolio(payment.linkedRef);
    final balance = balanceCents(payment.linkedRef);
    if (folio.isOpen && balance <= 0) {
      final now = _clock();
      folio = folio.copyWith(
        state: FolioState.settled,
        settledAt: now,
        accountTokenExpiresAt: now,
      );
      await _store.saveFolio(folio);
      mutations.add(
        SyncMutation.upsert(
          OutboxStore.entityGuestFolio,
          folio.folioRef,
          folio.toJson(),
        ),
      );
    }
    await _record(mutations);
    if (idempotencyKey != null) {
      await _store.markProcessed(idempotencyKey, payment.paymentRef);
    }
    return FolioSettlementResult(
      payment: payment,
      folio: folio,
      balanceCents: balance,
    );
  }
}
