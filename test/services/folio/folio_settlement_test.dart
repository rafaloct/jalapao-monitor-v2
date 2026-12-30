import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/models/payment.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/folio_settlement.dart';
import 'package:jalapao_monitor/services/folio/folio_statement.dart';

// Dados 100% sintéticos (spec folio.md §5/§10, FOL-01 Incremento 4).
void main() {
  late InMemoryFolioStore store;
  late List<SyncMutation> recorded;
  late FolioCommands commands;
  late FolioSettlementCommands settlement;
  var refSeq = 0;

  const operador = FolioActor(id: 'op_synth', role: 'operador');
  const stay = FolioStaySnapshot(
    reservationRef: 'res_synth07',
    placeId: 'plc_synth_pou01',
    status: 'no_local',
    tableLabel: 'Q-03',
  );

  setUp(() {
    store = InMemoryFolioStore();
    recorded = [];
    refSeq = 0;
    String refs(String prefix) =>
        '$prefix${(++refSeq).toString().padLeft(4, '0')}';
    commands = FolioCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      clock: () => DateTime.utc(2026, 12, 8, 20),
      refGenerator: refs,
    );
    settlement = FolioSettlementCommands(
      store: store,
      recordMutations: (mutations) async => recorded.addAll(mutations),
      clock: () => DateTime.utc(2026, 12, 8, 23),
      refGenerator: refs,
    );
  });

  Future<String> openStayWithCharges({int totalCents = 10000}) async {
    final opened = await commands.openOnCheckIn(
      stay: stay,
      sessionId: 'ses_synth02',
      actor: operador,
      subfolios: const ['H-1'],
    );
    await commands.postCharge(
      folioRef: opened.folio.folioRef,
      actor: operador,
      sessionId: 'ses_synth02',
      kind: ChargeKind.lodging,
      label: 'Diaria',
      qty: 1,
      unitAmountCents: totalCents,
      stay: stay,
    );
    return opened.folio.folioRef;
  }

  group('settlement stay (§5)', () {
    test('acerto total liquida o folio e revoga o token', () async {
      final folioRef = await openStayWithCharges();
      final result = await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_dinheiro',
        amountCents: 10000,
      );
      expect(result.balanceCents, 0);
      expect(result.folioSettled, isTrue);
      expect(result.folio.settledAt, isNotNull);
      expect(result.folio.accountTokenExpiresAt, result.folio.settledAt);
      expect(result.payment.linkedRef, folioRef);
      expect(result.payment.state, PaymentState.settled);
      // Payment + folio sobem juntos na outbox.
      expect(
        recorded.map((m) => m.entityType),
        containsAll([OutboxStore.entityPayment, OutboxStore.entityGuestFolio]),
      );
      // Saldo derivado, nunca persistido no folio.
      expect(result.folio.toJson().keys, isNot(contains('balance_cents')));
    });

    test('acerto parcial mantém folio open com saldo derivado', () async {
      final folioRef = await openStayWithCharges();
      final result = await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_pix',
        amountCents: 4000,
      );
      expect(result.balanceCents, 6000);
      expect(result.folio.state, FolioState.open);
      expect(settlement.balanceCents(folioRef), 6000);
      expect(commands.balanceCents(folioRef), 6000);
    });

    test('pagamento misto: dinheiro + PIX + agency_invoice deferred', () async {
      final folioRef = await openStayWithCharges();
      await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_dinheiro',
        amountCents: 3000,
      );
      await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_pix',
        amountCents: 4000,
      );
      // Resto faturado à agência: deferred nasce authorized, não abate
      // o saldo nem liquida o folio até a confirmação.
      final agency = await settlement.authorizePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_conta_agencia',
        amountCents: 3000,
        channel: PaymentChannel.agency,
      );
      expect(agency.payment.state, PaymentState.authorized);
      expect(agency.balanceCents, 3000);
      expect(agency.folio.state, FolioState.open);

      final confirmed = await settlement.confirmPayment(
        paymentRef: agency.payment.paymentRef,
        actor: operador,
      );
      expect(confirmed.balanceCents, 0);
      expect(confirmed.folioSettled, isTrue);
      expect(settlement.paymentsOf(folioRef), hasLength(3));
    });

    test('authorized pendente não bloqueia checkout unpaid', () async {
      final folioRef = await openStayWithCharges();
      await settlement.authorizePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_conta_agencia',
        amountCents: 10000,
        channel: PaymentChannel.agency,
      );
      // Princípio 5: hóspede sai, pendente vira finding — não refém.
      final closed = await commands.close(
        folioRef: folioRef,
        actor: operador,
        mode: 'unpaid',
        reason: 'saida antes da recepcao abrir',
      );
      expect(closed.state, FolioState.closedUnpaid);
      // Cobrança posterior em closed_unpaid é aceita (§7.1) e o folio
      // terminal não reabre nem vira settled.
      final payment = settlement.paymentsOf(folioRef).single;
      final confirmed = await settlement.confirmPayment(
        paymentRef: payment.paymentRef,
        actor: operador,
      );
      expect(confirmed.balanceCents, 0);
      expect(confirmed.folio.state, FolioState.closedUnpaid);
    });

    test('conflitos nomeados do settlement', () async {
      final folioRef = await openStayWithCharges();
      // Deferred não aceita settle direto.
      await expectLater(
        settlement.settlePayment(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          methodRef: 'pm_conta_agencia',
          amountCents: 1000,
          channel: PaymentChannel.agency,
        ),
        throwsA(
          isA<PaymentConflict>().having(
            (e) => e.code,
            'code',
            'METHOD_REQUIRES_AUTHORIZE',
          ),
        ),
      );
      // agency_invoice fora do canal agency.
      await expectLater(
        settlement.authorizePayment(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          methodRef: 'pm_conta_agencia',
          amountCents: 1000,
        ),
        throwsA(
          isA<PaymentConflict>().having(
            (e) => e.code,
            'code',
            'METHOD_CHANNEL_MISMATCH',
          ),
        ),
      );
      // Parcela acima do saldo derivado.
      await expectLater(
        settlement.settlePayment(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          methodRef: 'pm_dinheiro',
          amountCents: 10001,
        ),
        throwsA(
          isA<PaymentConflict>().having(
            (e) => e.code,
            'code',
            'PAYMENT_EXCEEDS_BALANCE',
          ),
        ),
      );
      // Método fora do catálogo.
      await expectLater(
        settlement.settlePayment(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          methodRef: 'pm_inexistente',
          amountCents: 1000,
        ),
        throwsA(
          isA<PaymentConflict>().having(
            (e) => e.code,
            'code',
            'METHOD_NOT_FOUND',
          ),
        ),
      );
      expect(settlement.paymentsOf(folioRef), isEmpty);
    });

    test('retry com mesma idempotency_key não duplica parcela', () async {
      final folioRef = await openStayWithCharges();
      final first = await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_pix',
        amountCents: 10000,
        idempotencyKey: 'idem_synth_1',
      );
      final retry = await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_pix',
        amountCents: 10000,
        idempotencyKey: 'idem_synth_1',
      );
      expect(retry.payment.paymentRef, first.payment.paymentRef);
      expect(settlement.paymentsOf(folioRef), hasLength(1));
      // Confirmar parcela settled sem chave é conflito nomeado.
      await expectLater(
        settlement.confirmPayment(
          paymentRef: first.payment.paymentRef,
          actor: operador,
        ),
        throwsA(
          isA<PaymentConflict>().having(
            (e) => e.code,
            'code',
            'PAYMENT_INVALID_STATE',
          ),
        ),
      );
    });

    test('refund parcial e total seguem payment.refund existente', () async {
      final folioRef = await openStayWithCharges();
      final paid = await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_cartao_credito',
        amountCents: 10000,
      );
      final partial = await settlement.refundPayment(
        paymentRef: paid.payment.paymentRef,
        actor: operador,
        reason: 'item cobrado a maior',
        amountCents: 2500,
      );
      expect(partial.payment.state, PaymentState.settled);
      expect(partial.payment.settledAmountCents, 7500);
      expect(partial.balanceCents, 2500);
      // Folio terminal não reabre (D6): divergência é do fechamento.
      expect(partial.folio.state, FolioState.settled);

      final total = await settlement.refundPayment(
        paymentRef: paid.payment.paymentRef,
        actor: operador,
        reason: 'estorno integral',
      );
      expect(total.payment.state, PaymentState.refunded);
      expect(total.balanceCents, 10000);
    });

    test('void de authorized cancela a parcela pendente', () async {
      final folioRef = await openStayWithCharges();
      final authorized = await settlement.authorizePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_conta_agencia',
        amountCents: 10000,
        channel: PaymentChannel.agency,
      );
      final voided = await settlement.voidPayment(
        paymentRef: authorized.payment.paymentRef,
        actor: operador,
        reason: 'agencia nao confirmou faturamento',
      );
      expect(voided.payment.state, PaymentState.voided);
      expect(voided.balanceCents, 10000);
      expect(voided.folio.state, FolioState.open);
    });
  });

  group('agência em lote (§5)', () {
    test('um payment agency_invoice liquida a competência', () async {
      final opened = await commands.openAgency(
        placeId: 'plc_synth_pou01',
        agencyRef: 'ag_synth01',
        period: '2026-12',
        sessionId: 'ses_synth02',
        actor: operador,
      );
      final folioRef = opened.folio.folioRef;
      expect(opened.accountToken, isNull);
      for (final amount in [45000, 30000]) {
        await commands.postCharge(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar grupo',
          qty: 1,
          unitAmountCents: amount,
        );
      }
      final batch = await settlement.settleAgencyBatch(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        idempotencyKey: 'idem_lote_1',
      );
      expect(batch.payment.channel, PaymentChannel.agency);
      expect(batch.payment.methodRef, 'pm_conta_agencia');
      expect(batch.payment.amountCents, 75000);
      expect(batch.payment.state, PaymentState.authorized);
      expect(batch.folio.state, FolioState.open);

      // Retry do lote não gera segundo payment.
      final retry = await settlement.settleAgencyBatch(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        idempotencyKey: 'idem_lote_1',
      );
      expect(retry.payment.paymentRef, batch.payment.paymentRef);
      expect(settlement.paymentsOf(folioRef), hasLength(1));

      final confirmed = await settlement.confirmPayment(
        paymentRef: batch.payment.paymentRef,
        actor: operador,
      );
      expect(confirmed.balanceCents, 0);
      expect(confirmed.folioSettled, isTrue);
    });

    test('lote em folio stay rejeita AGENCY_FOLIO_REQUIRED', () async {
      final folioRef = await openStayWithCharges();
      await expectLater(
        settlement.settleAgencyBatch(
          folioRef: folioRef,
          actor: operador,
          sessionId: 'ses_synth02',
        ),
        throwsA(
          isA<FolioConflict>().having(
            (e) => e.code,
            'code',
            'AGENCY_FOLIO_REQUIRED',
          ),
        ),
      );
    });
  });

  group('extrato folio_statement (§10)', () {
    test('itens, subcontas, payments e saldo derivados', () async {
      final folioRef = await openStayWithCharges(totalCents: 8000);
      await commands.postCharge(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        kind: ChargeKind.product,
        label: 'Cerveja 600ml',
        qty: 2,
        unitAmountCents: 1200,
        subfolioRef: 'H-1',
        stay: stay,
      );
      final voided = await commands.postCharge(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        kind: ChargeKind.product,
        label: 'Item duplicado',
        qty: 1,
        unitAmountCents: 999,
        stay: stay,
      );
      await commands.voidCharge(
        chargeRef: voided.chargeRef,
        actor: const FolioActor(id: 'ger_synth', role: 'gerente'),
        sessionId: 'ses_synth02',
        reason: 'duplicado',
      );
      await settlement.settlePayment(
        folioRef: folioRef,
        actor: operador,
        sessionId: 'ses_synth02',
        methodRef: 'pm_pix',
        amountCents: 10400,
      );

      final folio = store.folios().single;
      final statement = buildFolioStatement(
        folio: folio,
        charges: store.charges(),
        payments: store.payments(),
        issuedAt: DateTime.utc(2026, 12, 9, 11),
      );
      expect(FolioStatement.documentKind, 'folio_statement');
      expect(statement.folioRef, folioRef);
      expect(statement.postedCents, 10400);
      expect(statement.paidCents, 10400);
      expect(statement.balanceCents, 0);
      expect(statement.subfolioTotalsCents[null], 8000);
      expect(statement.subfolioTotalsCents['H-1'], 2400);
      // Void aparece marcado na evidência, fora do somatório.
      final voidLine = statement.charges.singleWhere((c) => c.voided);
      expect(voidLine.label, 'Item duplicado');
      expect(statement.payments.single.methodLabel, 'PIX');
      expect(statement.printLines().last, 'SALDO: R\$ 0,00');
      expect(statement.toJson()['legend'], FolioStatement.legend);
      // Snapshot ida-e-volta (reimpressão reproduz o original).
      final restored = FolioStatement.fromJson(statement.toJson());
      expect(restored.balanceCents, 0);
      expect(restored.subfolioTotalsCents['H-1'], 2400);
      expect(restored.charges, hasLength(3));
    });
  });
}
