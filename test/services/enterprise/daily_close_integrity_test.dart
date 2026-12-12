import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/daily_close.dart';
import 'package:jalapao_monitor/models/enterprise_receipt.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/services/enterprise/daily_close_service.dart';
import 'package:jalapao_monitor/services/enterprise/receipt_issuer.dart';
import 'package:jalapao_monitor/utils/brt.dart';

/// Integridade do fechamento diário: regressões encontradas em campo
/// (T835, 2026-12-11) — buraco falso na série e mistura de séries R/S.
void main() {
  late Directory tempDir;
  late Box<Reservation> reservations;
  late Box<EnterpriseReceipt> receipts;
  late Box<DailyClose> closes;
  late Box config;
  late DailyCloseService closeService;
  late ReceiptIssuer issuer;

  Place buildPlace() => Place(
    id: 'rest_a',
    name: 'Restaurante Teste',
    type: 'restaurante',
    latitude: -10.3,
    longitude: -46.6,
    capacityTotal: 30,
    ownerName: '',
    contactPhone: '',
    status: 'active',
  );

  Reservation checkedOut(String id, {String? channel}) {
    final now = DateTime.now();
    return Reservation(
      id: id,
      placeId: 'rest_a',
      paxQty: 2,
      guestName: 'G-001',
      scheduledTime: now,
      arrivalTime: now.subtract(const Duration(minutes: 30)),
      exitTime: now,
      status: 'saiu',
      channel: channel,
    );
  }

  String today() => DailyCloseService.closeDateOf(brtToday());

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_close_');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
    if (!Hive.isAdapterRegistered(3)) {
      Hive.registerAdapter(ReservationAdapter());
    }
    if (!Hive.isAdapterRegistered(4)) {
      Hive.registerAdapter(EnterpriseReceiptAdapter());
    }
    if (!Hive.isAdapterRegistered(5)) Hive.registerAdapter(DailyCloseAdapter());
    reservations = await Hive.openBox<Reservation>('res_t');
    receipts = await Hive.openBox<EnterpriseReceipt>('rcp_t');
    closes = await Hive.openBox<DailyClose>('cls_t');
    config = await Hive.openBox('cfg_t');
    closeService = DailyCloseService(
      reservationsBox: reservations,
      receiptsBox: receipts,
      closesBox: closes,
    );
    issuer = ReceiptIssuer(receiptsBox: receipts, configBox: config);
  });

  tearDown(() async {
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('dia sem recibos não acusa buraco na série', () async {
    final close = await closeService.compute(
      placeId: 'rest_a',
      closeDate: today(),
    );
    final r = close.totals['receipts'] as Map;
    expect(r['gaps'], isEmpty);
    expect(
      close.findings.map((f) => f['kind']),
      isNot(contains('receipt_number_gap')),
    );
  });

  test(
    'série contínua não acusa buraco; série com salto acusa só o salto',
    () async {
      final place = buildPlace();
      for (final id in ['r1', 'r2', 'r3']) {
        final res = checkedOut(id);
        await reservations.put(id, res);
        await issuer.issue(
          place: place,
          reservation: res,
          paymentMethodRef: 'pm_dinheiro',
          paymentAmountCents: 1000,
        );
      }
      var close = await closeService.compute(
        placeId: 'rest_a',
        closeDate: today(),
      );
      expect((close.totals['receipts'] as Map)['gaps'], isEmpty);

      // Remove o recibo nº 2 da caixa: o número consumido some → buraco real.
      final second = receipts.values.firstWhere((r) => r.seriesSeq == 2);
      await receipts.delete(second.id);
      close = await closeService.compute(placeId: 'rest_a', closeDate: today());
      expect((close.totals['receipts'] as Map)['gaps'], [2]);
    },
  );

  test(
    'fechamento conta só a série R: senha de fila não vira recibo',
    () async {
      final place = buildPlace();
      final res = checkedOut('r1');
      await reservations.put('r1', res);
      await issuer.issue(
        place: place,
        reservation: res,
        paymentMethodRef: 'pm_pix',
        paymentAmountCents: 5000,
      );
      // Senhas de fila da série S (número 1..3) no mesmo place.
      for (final v in ['v1', 'v2', 'v3']) {
        await issuer.issueQueueTicket(
          placeId: 'rest_a',
          placeName: place.name,
          linkedRef: v,
          ticketLabel: 'G-00$v',
          paxQty: 1,
        );
      }

      final close = await closeService.compute(
        placeId: 'rest_a',
        closeDate: today(),
      );
      final r = close.totals['receipts'] as Map;
      expect(r['issued'], 1, reason: 'senha de fila não é recibo emitido');
      expect(r['number_first'], 1);
      expect(r['number_last'], 1);
      expect(r['gaps'], isEmpty);
      final p = close.totals['payments'] as Map;
      expect(p['total_settled_cents'], 5000);
    },
  );

  test('senha de fila com o mesmo linked_ref não bloqueia o recibo', () async {
    final place = buildPlace();
    final res = checkedOut('same_id');
    await reservations.put('same_id', res);
    await issuer.issueQueueTicket(
      placeId: 'rest_a',
      placeName: place.name,
      linkedRef: 'same_id',
      ticketLabel: 'G-001',
      paxQty: 2,
    );
    final receipt = await issuer.issue(
      place: place,
      reservation: res,
      paymentMethodRef: 'pm_dinheiro',
      paymentAmountCents: 3000,
    );
    expect(receipt.documentKind, 'receipt');
    expect(receipt.paymentAmountCents, 3000);

    // E o check-out com senha (sem recibo) continuaria aberto no fechamento.
    final close = await closeService.compute(
      placeId: 'rest_a',
      closeDate: today(),
    );
    expect((close.totals['payments'] as Map)['unpaid_checkouts'], 0);
  });

  test('check-out só com senha de fila conta como sem cobrança', () async {
    final place = buildPlace();
    final res = checkedOut('only_ticket');
    await reservations.put('only_ticket', res);
    await issuer.issueQueueTicket(
      placeId: 'rest_a',
      placeName: place.name,
      linkedRef: 'only_ticket',
      ticketLabel: 'G-001',
      paxQty: 2,
    );
    final close = await closeService.compute(
      placeId: 'rest_a',
      closeDate: today(),
    );
    expect((close.totals['payments'] as Map)['unpaid_checkouts'], 1);
  });
}
