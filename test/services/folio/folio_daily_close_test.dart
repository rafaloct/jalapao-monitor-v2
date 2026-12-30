import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/daily_close.dart';
import 'package:jalapao_monitor/models/enterprise_receipt.dart';
import 'package:jalapao_monitor/models/folio.dart';
import 'package:jalapao_monitor/models/payment.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/services/enterprise/daily_close_service.dart';
import 'package:jalapao_monitor/services/folio/folio_commands.dart';
import 'package:jalapao_monitor/services/folio/folio_daily_close.dart';
import 'package:jalapao_monitor/utils/brt.dart';

// Dados 100% sintéticos (spec folio.md §11, FOL-01 Incremento 4).
void main() {
  const placeId = 'plc_synth_pou01';
  // Janela do dia civil BRT 2026-12-08: 03:00Z → 03:00Z do dia seguinte.
  final windowStart = DateTime.utc(2026, 12, 8, 3);
  final windowEnd = DateTime.utc(2026, 12, 9, 3);
  final inWindow = DateTime.utc(2026, 12, 8, 23); // 20h BRT

  GuestFolio stayFolio(
    String ref,
    String reservationRef, {
    FolioState state = FolioState.open,
    DateTime? settledAt,
    DateTime? closedAt,
  }) => GuestFolio(
    folioRef: ref,
    placeId: placeId,
    kind: FolioKind.stay,
    reservationRef: reservationRef,
    roomLabel: 'Q-03',
    accountTokenVerifier: 'verifier_synth_hash',
    sessionId: 'ses_synth02',
    state: state,
    openedAt: DateTime.utc(2026, 12, 7, 20),
    settledAt: settledAt,
    closedAt: closedAt,
  );

  FolioCharge charge(
    String ref,
    String folioRef,
    int amount, {
    DateTime? postedAt,
    bool voided = false,
  }) {
    final base = FolioCharge(
      chargeRef: ref,
      folioRef: folioRef,
      placeId: placeId,
      sessionId: 'ses_synth02',
      kind: ChargeKind.dinner,
      label: 'Jantar',
      qty: 1,
      unitAmountCents: amount,
      serviceDate: '2026-12-08',
      source: ChargeSource.kitchen,
      postedAt: postedAt ?? inWindow,
    );
    return voided
        ? base.voided(at: inWindow, reason: 'duplicado', by: 'ger_synth')
        : base;
  }

  Payment payment(
    String ref,
    String folioRef,
    int amount, {
    PaymentState state = PaymentState.settled,
    String methodRef = 'pm_pix',
    int refunded = 0,
    DateTime? settledAt,
    DateTime? refundedAt,
  }) => Payment(
    paymentRef: ref,
    placeId: placeId,
    sessionId: 'ses_synth02',
    linkedRef: folioRef,
    methodRef: methodRef,
    amountCents: amount,
    channel: PaymentChannel.walkIn,
    state: state,
    refundedAmountCents: refunded,
    authorizedAt: inWindow,
    settledAt:
        settledAt ?? (state == PaymentState.authorized ? null : inWindow),
    refundedAt: refundedAt,
  );

  FolioDailyCloseSection section({
    required List<GuestFolio> folios,
    required List<FolioCharge> charges,
    List<Payment> payments = const [],
    List<FolioCloseStay> stays = const [],
  }) => computeFolioDailyClose(
    placeId: placeId,
    windowStart: windowStart,
    windowEnd: windowEnd,
    folios: folios,
    charges: charges,
    payments: payments,
    stays: stays,
  );

  test('open_folio: charge na janela com folio ainda aberto', () {
    final result = section(
      folios: [stayFolio('fol_aberto', 'res_1')],
      charges: [charge('chg_1', 'fol_aberto', 4500)],
    );
    final finding = result.findings.singleWhere(
      (f) => f['kind'] == 'open_folio',
    );
    expect(finding['severity'], 'warn');
    expect(finding['entity_refs'], ['fol_aberto']);
    expect(result.foliosTotals['open_count'], 1);
    expect(result.foliosTotals['posted_cents'], 4500);
    expect(result.foliosTotals['unpaid_cents'], 4500);
  });

  test('folio_unpaid_exit: estadia concluída devendo + closed_unpaid', () {
    final result = section(
      folios: [
        stayFolio('fol_saiu', 'res_1'),
        stayFolio(
          'fol_madrugada',
          'res_2',
          state: FolioState.closedUnpaid,
          closedAt: inWindow,
        ),
        // Liquidado: sem finding.
        stayFolio(
          'fol_pago',
          'res_3',
          state: FolioState.settled,
          settledAt: inWindow,
        ),
      ],
      charges: [
        charge('chg_1', 'fol_saiu', 6000),
        charge('chg_2', 'fol_madrugada', 8000),
        charge('chg_3', 'fol_pago', 5000),
      ],
      payments: [payment('pay_1', 'fol_pago', 5000)],
      stays: [
        FolioCloseStay(
          reservationRef: 'res_1',
          status: 'concluida',
          exitTime: inWindow,
        ),
        FolioCloseStay(
          reservationRef: 'res_3',
          status: 'concluida',
          exitTime: inWindow,
        ),
      ],
    );
    final finding = result.findings.singleWhere(
      (f) => f['kind'] == 'folio_unpaid_exit',
    );
    expect(finding['entity_refs'], ['fol_madrugada', 'fol_saiu']);
    expect(result.foliosTotals['closed_unpaid_count'], 1);
    expect(result.foliosTotals['settled_count'], 1);
    expect(result.foliosTotals['unpaid_cents'], 14000);
    // Settlement entra em totals.payments por método.
    expect(result.settledByMethod['pm_pix'], {'count': 1, 'cents': 5000});
    expect(result.settledCents, 5000);
  });

  test('authorized pendente não entra em payments nem liquida', () {
    final result = section(
      folios: [stayFolio('fol_pendente', 'res_1')],
      charges: [charge('chg_1', 'fol_pendente', 9000)],
      payments: [
        payment(
          'pay_1',
          'fol_pendente',
          9000,
          state: PaymentState.authorized,
          methodRef: 'pm_conta_agencia',
        ),
      ],
    );
    expect(result.settledCents, 0);
    expect(result.foliosTotals['unpaid_cents'], 9000);
    expect(result.findings.map((f) => f['kind']), contains('open_folio'));
  });

  test('void na janela e refund líquido no recorte', () {
    final result = section(
      folios: [
        stayFolio(
          'fol_pago',
          'res_1',
          state: FolioState.settled,
          settledAt: inWindow,
        ),
      ],
      charges: [
        charge('chg_1', 'fol_pago', 5000),
        charge('chg_2', 'fol_pago', 1500, voided: true),
      ],
      payments: [payment('pay_1', 'fol_pago', 5000, refunded: 1000)],
    );
    expect(result.foliosTotals['posted_cents'], 5000);
    expect(result.foliosTotals['voided_cents'], 1500);
    expect(result.settledCents, 4000);
  });

  group('DailyCloseService com folioStore', () {
    late Directory tempDir;
    late Box<Reservation> reservations;
    late Box<EnterpriseReceipt> receipts;
    late Box<DailyClose> closes;
    late InMemoryFolioStore folioStore;
    late DailyCloseService service;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('jalapao_fol4_');
      Hive.init(tempDir.path);
      if (!Hive.isAdapterRegistered(3)) {
        Hive.registerAdapter(ReservationAdapter());
      }
      if (!Hive.isAdapterRegistered(4)) {
        Hive.registerAdapter(EnterpriseReceiptAdapter());
      }
      if (!Hive.isAdapterRegistered(5)) {
        Hive.registerAdapter(DailyCloseAdapter());
      }
      reservations = await Hive.openBox<Reservation>('res_fol4');
      receipts = await Hive.openBox<EnterpriseReceipt>('rcp_fol4');
      closes = await Hive.openBox<DailyClose>('cls_fol4');
      folioStore = InMemoryFolioStore();
      service = DailyCloseService(
        reservationsBox: reservations,
        receiptsBox: receipts,
        closesBox: closes,
        folioStore: folioStore,
      );
    });

    tearDown(() async {
      await Hive.close();
      if (await tempDir.exists()) await tempDir.delete(recursive: true);
    });

    test('compute mescla folios, payments e findings', () async {
      // Dia civil BRT de hoje: charge/payment agora caem na janela.
      final now = DateTime.now().toUtc();
      final folio = GuestFolio(
        folioRef: 'fol_hoje',
        placeId: placeId,
        kind: FolioKind.stay,
        reservationRef: 'res_hoje',
        roomLabel: 'Q-03',
        accountTokenVerifier: 'verifier_synth_hash',
        sessionId: 'ses_synth02',
        openedAt: now,
      );
      await folioStore.saveFolio(folio);
      await folioStore.saveCharge(
        FolioCharge(
          chargeRef: 'chg_hoje',
          folioRef: 'fol_hoje',
          placeId: placeId,
          sessionId: 'ses_synth02',
          kind: ChargeKind.dinner,
          label: 'Jantar',
          qty: 1,
          unitAmountCents: 7000,
          serviceDate: '2026-12-08',
          source: ChargeSource.kitchen,
          postedAt: now,
        ),
      );
      await folioStore.savePayment(
        Payment(
          paymentRef: 'pay_hoje',
          placeId: placeId,
          sessionId: 'ses_synth02',
          linkedRef: 'fol_hoje',
          methodRef: 'pm_pix',
          amountCents: 3000,
          channel: PaymentChannel.walkIn,
          state: PaymentState.settled,
          authorizedAt: now,
          settledAt: now,
        ),
      );

      final close = await service.compute(
        placeId: placeId,
        closeDate: DailyCloseService.closeDateOf(brtToday()),
      );
      expect((close.totals['folios'] as Map)['posted_cents'], 7000);
      expect((close.totals['payments'] as Map)['folio_settled_cents'], 3000);
      expect(
        ((close.totals['payments'] as Map)['by_method'] as Map)['pm_pix'],
        {'count': 1, 'cents': 3000},
      );
      expect(close.findings.map((f) => f['kind']), contains('open_folio'));
    });

    test('divergências novas: unrecorded_charge e folio_writeoff', () async {
      final close = await service.compute(
        placeId: placeId,
        closeDate: DailyCloseService.closeDateOf(brtToday()),
      );
      final withCharge = await service.diverge(
        closeRef: close.closeRef,
        kind: 'unrecorded_charge',
        observedCents: 1200,
        note: 'consumo nao lancado declarado',
      );
      expect(withCharge.divergences.single['kind'], 'unrecorded_charge');

      // Writeoff sem autoridade de gerente rejeita.
      await expectLater(
        service.diverge(
          closeRef: close.closeRef,
          kind: 'folio_writeoff',
          observedCents: 5000,
          note: 'baixa sem cobranca',
          actorRole: 'operador',
        ),
        throwsA(
          isA<StateError>().having(
            (e) => e.message,
            'message',
            'FOLIO_WRITEOFF_FORBIDDEN_ROLE',
          ),
        ),
      );
      final withWriteoff = await service.diverge(
        closeRef: close.closeRef,
        kind: 'folio_writeoff',
        observedCents: 5000,
        note: 'baixa sem cobranca aprovada',
        actorRole: 'gerente',
      );
      expect(withWriteoff.divergences.last['kind'], 'folio_writeoff');
    });
  });
}
