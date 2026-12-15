import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/db/print_job_store.dart';
import 'package:jalapao_monitor/models/daily_close.dart';
import 'package:jalapao_monitor/models/enterprise_receipt.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/providers/enterprise_provider.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/services/enterprise/daily_close_service.dart';
import 'package:jalapao_monitor/services/printer/fake_printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/print_queue_service.dart';
import 'package:jalapao_monitor/services/printer/printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_manager.dart';
import 'package:jalapao_monitor/services/payments/menu_cache_store.dart';
import 'package:jalapao_monitor/services/payments/menu_service.dart';
import 'package:jalapao_monitor/services/payments/order_charge_service.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';
import 'package:jalapao_monitor/services/sync_service.dart';
import 'package:jalapao_monitor/utils/brt.dart';
import 'package:jalapao_monitor/models/menu_item.dart' as mi;
import 'package:pocketbase/pocketbase.dart';

/// Probe offline — o walkthrough inteiro roda sem canal: todo dado de
/// campo permanece pendente na outbox transacional até o sync abrir.
class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// ACEITE RES-01 — walkthrough do loop operacional do empreendimento
/// pousada+restaurante:
/// `reserva → check-in → recibo não-fiscal (adapter fake) → fechamento diário
/// sem divergência`, com o sync offline preservado (tudo pendente na outbox
/// transacional — nenhum byte sai do tablet sem canal).
void main() {
  late Directory tempDir;
  late Box<Place> placesBox;
  late Box<PlaceVisit> placeVisitsBox;
  late Box<Reservation> reservationsBox;
  late Box<EnterpriseReceipt> receiptsBox;
  late Box<DailyClose> closesBox;
  late Box configBox;
  late OutboxStore outbox;
  late PrintJobStore jobs;

  late PlaceProvider places;
  late PrinterManager manager;
  late PrintQueueService queue;
  late EnterpriseProvider ent;

  /// Instância nova por teste — `HiveObject` não pode ir em duas boxes.
  Place buildPlace() => Place(
    id: 'rest_tabuleiro',
    name: 'Restaurante Tabuleiro',
    type: 'restaurante',
    latitude: -10.3,
    longitude: -46.6,
    capacityTotal: 60,
    ownerName: '',
    contactPhone: '',
    status: 'active',
  );

  late Place place;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_res01_');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
    if (!Hive.isAdapterRegistered(2)) {
      Hive.registerAdapter(PlaceVisitAdapter());
    }
    if (!Hive.isAdapterRegistered(3)) {
      Hive.registerAdapter(ReservationAdapter());
    }
    if (!Hive.isAdapterRegistered(4)) {
      Hive.registerAdapter(EnterpriseReceiptAdapter());
    }
    if (!Hive.isAdapterRegistered(5)) Hive.registerAdapter(DailyCloseAdapter());
    placesBox = await Hive.openBox<Place>('places_test');
    placeVisitsBox = await Hive.openBox<PlaceVisit>('place_visits_test');
    reservationsBox = await Hive.openBox<Reservation>('reservations_test');
    receiptsBox = await Hive.openBox<EnterpriseReceipt>('receipts_test');
    closesBox = await Hive.openBox<DailyClose>('daily_closes_test');
    configBox = await Hive.openBox('config_test');

    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    jobs = PrintJobStore(outbox.database);

    place = buildPlace();
    await placesBox.put(place.id, place);

    // Provider real sobre as boxes + outbox + probe offline: o sync
    // periódico é parado no dispose e o canal nunca abre — tudo
    // permanece pendente na outbox.
    places = PlaceProvider(
      placesBox,
      placeVisitsBox,
      reservationsBox,
      configBox,
      outbox: outbox,
      connectivityProbe: _OfflineProbe(),
    );
    manager = PrinterManager(
      configBox: configBox,
      adapterOverride: FakePrinterAdapter(
        endpoint: const PrinterEndpoint(
          printerRef: 'prn_balcao',
          transport: PrinterTransport.usb,
        ),
      ),
    );
    queue = PrintQueueService(jobs, manager, outbox);
    ent = EnterpriseProvider(
      reservationsBox: reservationsBox,
      receiptsBox: receiptsBox,
      closesBox: closesBox,
      configBox: configBox,
      outbox: outbox,
      printQueue: queue,
      printJobs: jobs,
    );
  });

  tearDown(() async {
    places.dispose();
    ent.dispose();
    queue.dispose();
    await manager.dispose();
    await outbox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('ACEITE: reserva → check-in → check-out+recibo (fake) → fechamento '
      'sem divergência, offline preservado', () async {
    // ── 1. Reserva prévia com mesa/comanda ──────────────────────────
    await places.addReservation(
      placeId: place.id,
      paxQty: 3,
      guestName: 'Grupo Silva',
      scheduledTime: DateTime.now(),
      tableLabel: 'Mesa 4',
      channel: 'online',
    );
    final res = reservationsBox.values.single;
    expect(res.status, 'reserva');
    expect(res.tableLabel, 'Mesa 4');
    expect(res.channel, 'online');

    // ── 2. Check-in: reserva → no_local ─────────────────────────────
    await places.checkIn(res.id);
    expect(places.reservationById(res.id)!.status, 'no_local');

    // ── 3. Check-out + cobrança + recibo não-fiscal ─────────────────
    final receipt = await ent.checkOutAndIssueReceipt(
      places: places,
      reservation: places.reservationById(res.id)!,
      place: place,
      methodRef: 'pm_dinheiro',
      amountCents: 12000,
    );
    expect(places.reservationById(res.id)!.status, 'concluida');
    expect(receipt.state, 'issued');
    expect(receipt.receiptRef, startsWith('rcp_'));
    expect(receipt.receiptNumber, endsWith('-R-000001'));
    expect(receipt.linkedRef, res.id);
    expect(receipt.tableLabel, 'Mesa 4');
    expect(receipt.channel, 'online');
    expect(receipt.paymentRef, startsWith('pay_'));
    expect(receipt.paymentMethodRef, 'pm_dinheiro');
    expect(receipt.paymentAmountCents, 12000);
    expect(receipt.paymentState, 'settled');
    expect(receipt.verifyCode, isNotEmpty);

    // Idempotência por linked_ref: reemitir devolve o documento vigente.
    final dup = await ent.checkOutAndIssueReceipt(
      places: places,
      reservation: places.reservationById(res.id)!,
      place: place,
      methodRef: 'pm_dinheiro',
      amountCents: 12000,
    );
    expect(dup.id, receipt.id);
    expect(receiptsBox.values.where((r) => r.state == 'issued'), hasLength(1));

    // ── Adapter fake recebeu a via física (ESC/POS + QR) ────────────
    final fake = manager.adapter as FakePrinterAdapter;
    expect(fake.printed, hasLength(1));
    expect(fake.printed.single.qrPayload, 'JMV2-RCP1:${receipt.verifyCode}');
    final jobRows = await jobs.database
        .customSelect('SELECT state FROM print_queue')
        .get();
    expect(jobRows, hasLength(1));
    expect(jobRows.single.read<String>('state'), PrintJobStore.stateDone);

    // ── 4. Fechamento diário derivado — sem divergência ─────────────
    final close = await ent.computeClose(place.id, brtToday());
    expect(close.state, 'computed');
    expect(close.divergences, isEmpty);
    expect(close.hasFailFinding, isFalse);

    final totals = close.totals;
    expect(totals['visits']['checkins'], 1);
    expect(totals['visits']['checkouts'], 1);
    expect(totals['visits']['pax_entered'], 3);
    expect(totals['visits']['pax_exited'], 3);
    expect(totals['receipts']['issued'], 1);
    expect(totals['receipts']['number_first'], 1);
    expect(totals['receipts']['gaps'], isEmpty);
    expect(totals['payments']['total_settled_cents'], 12000);
    expect(totals['payments']['unpaid_checkouts'], 0);
    expect(totals['payments']['by_method']['pm_dinheiro']['count'], 1);
    expect(totals['payments']['by_method']['pm_dinheiro']['cents'], 12000);
    expect(totals['print']['requested'], 1);
    expect(totals['print']['completed'], 1);
    // input_mode=legacy: blocos sem envelope canônico são declarados.
    expect(totals['sessions'], 'not_computable');
    expect(totals['queue'], 'not_computable');
    expect(close.findings.any((f) => f['kind'] == 'legacy_mode'), isTrue);

    // ── 5. Sync offline preservado: tudo pendente na outbox ─────────
    final ops = await outbox.pendingBatch(limit: 50);
    // A outbox deduplica por entidade — a reserva fica com o estado
    // final `concluida` na única op pendente.
    final resOps = ops
        .where((o) => o.entityType == OutboxStore.entityReservation)
        .toList();
    expect(resOps.single.payload['status'], 'concluida');
    expect(resOps.single.payload['table_label'], 'Mesa 4');
    expect(resOps.single.payload['channel'], 'online');
    final receiptOps = ops
        .where((o) => o.entityType == OutboxStore.entityReceipt)
        .toList();
    expect(receiptOps.single.payload['state'], 'issued');
    expect(receiptOps.single.payload['receipt_id'], receipt.receiptRef);
    expect(
      ops
          .where((o) => o.entityType == OutboxStore.entityPrintJob)
          .map((o) => o.payload['event']),
      containsAll(<String>['requested', 'completed']),
    );
    final closeOps = ops
        .where((o) => o.entityType == OutboxStore.entityDailyClose)
        .toList();
    expect(closeOps.single.payload['state'], 'computed');
    expect(closeOps.single.payload['close_ref'], close.closeRef);
    expect(await outbox.pendingCount(), greaterThan(0));
  });

  test('QUEUE-01: queue_ticket vira documento durável, imprime QR público e '
      'reimprime auditado', () async {
    const queueUrl =
        'https://jalapao-staging.ipexdesenvolvimento.cloud/fila/tokenpublico123';

    final ticket = await ent.issueQueueTicket(
      placeId: place.id,
      placeName: place.name,
      linkedRef: 'visit_g042',
      ticketLabel: 'G-042',
      paxQty: 4,
      queueUrl: queueUrl,
      sessionId: 'session_campo',
      deviceId: 'TAB-01',
    );

    expect(ticket.documentKind, 'queue_ticket');
    expect(ticket.receiptNumber, endsWith('-S-000001'));
    expect(ticket.linkedRef, 'visit_g042');
    expect(ticket.ticketLabel, 'G-042');
    expect(ticket.paxQty, 4);
    expect(ticket.channel, 'walk_in');
    expect(ticket.paymentRef, isNull);
    expect(ticket.paymentAmountCents, isNull);
    expect(ticket.verifyCode, isNotEmpty);

    final fake = manager.adapter as FakePrinterAdapter;
    expect(fake.printed, hasLength(1));
    expect(fake.printed.single.qrPayload, queueUrl);
    var rows = await jobs.database
        .customSelect(
          'SELECT linked_ref, reprint_count, state FROM print_queue ORDER BY seq',
        )
        .get();
    expect(rows, hasLength(1));
    expect(rows.single.read<String>('linked_ref'), ticket.receiptRef);
    expect(rows.single.read<int>('reprint_count'), 0);
    expect(rows.single.read<String>('state'), PrintJobStore.stateDone);

    // Idempotência por transação de origem: restart/retry do fluxo não emite
    // segunda senha nem segunda via física para o mesmo grupo.
    final dup = await ent.issueQueueTicket(
      placeId: place.id,
      placeName: place.name,
      linkedRef: 'visit_g042',
      ticketLabel: 'G-042',
      paxQty: 4,
      queueUrl: queueUrl,
    );
    expect(dup.id, ticket.id);
    expect(fake.printed, hasLength(1));
    expect(
      receiptsBox.values.where((r) => r.documentKind == 'queue_ticket'),
      hasLength(1),
    );

    final reprinted = await ent.reprintQueueTicket(
      ticket.id,
      placeName: place.name,
      queueUrl: queueUrl,
    );
    expect(reprinted.reprintCount, 1);
    expect(reprinted.receiptNumber, ticket.receiptNumber);
    expect(reprinted.verifyCode, ticket.verifyCode);
    expect(fake.printed, hasLength(2));
    expect(fake.printed.last.qrPayload, queueUrl);

    rows = await jobs.database
        .customSelect(
          'SELECT linked_ref, reprint_count, state FROM print_queue ORDER BY seq',
        )
        .get();
    expect(rows, hasLength(2));
    expect(rows.last.read<String>('linked_ref'), ticket.receiptRef);
    expect(rows.last.read<int>('reprint_count'), 1);

    final ops = await outbox.pendingBatch(limit: 80);
    final receiptOps = ops
        .where((o) => o.entityType == OutboxStore.entityReceipt)
        .toList();
    expect(receiptOps.single.entityId, ticket.id);
    expect(receiptOps.single.payload['document_kind'], 'queue_ticket');
    expect(receiptOps.single.payload['reprint_count'], 1);
    expect(receiptOps.single.payload['payment_ref'], isNull);
    final printEvents = ops
        .where((o) => o.entityType == OutboxStore.entityPrintJob)
        .map((o) => o.payload)
        .toList();
    expect(
      printEvents.where((e) => e['linked_ref'] == ticket.receiptRef),
      isNotEmpty,
    );
  });

  test('PAY-6: diária cobrada entra na conciliação por método e quita o '
      'check-out sem recibo', () async {
    final now = DateTime.now();
    final inDay = DateTime(now.year, now.month, now.day, 10);

    // Hóspede 1: diária em dinheiro — 2 noites × R$150 = R$300.
    final r1 = Reservation(
      id: 'res_diaria_din',
      placeId: place.id,
      paxQty: 2,
      guestName: 'Casal Dinheiro',
      scheduledTime: inDay,
      arrivalTime: inDay,
      exitTime: inDay.add(const Duration(hours: 6)),
      status: 'concluida',
      dailyRateCents: 15000,
      nights: 2,
      paymentMethodDiaria: 'dinheiro',
      diariaPaidAt: inDay.add(const Duration(hours: 5)),
    );
    // Hóspede 2: diária via PIX MP — 1 noite × R$150 (fallback external
    // grava method=external; aqui exercita mp_link → pm_mercado_pago).
    final r2 = Reservation(
      id: 'res_diaria_mp',
      placeId: place.id,
      paxQty: 1,
      guestName: 'Hospede Pix',
      scheduledTime: inDay,
      arrivalTime: inDay,
      exitTime: inDay.add(const Duration(hours: 7)),
      status: 'concluida',
      dailyRateCents: 15000,
      nights: 1,
      paymentRefDiaria: 'ord_abc123',
      paymentMethodDiaria: 'mp_link',
      diariaPaidAt: inDay.add(const Duration(hours: 6)),
    );
    // Hóspede 3: check-out SEM cobrança nenhuma — deve seguir flagged.
    final r3 = Reservation(
      id: 'res_sem_pagamento',
      placeId: place.id,
      paxQty: 4,
      guestName: 'Grupo Calote',
      scheduledTime: inDay,
      arrivalTime: inDay,
      exitTime: inDay.add(const Duration(hours: 4)),
      status: 'concluida',
    );
    await reservationsBox.put(r1.id, r1);
    await reservationsBox.put(r2.id, r2);
    await reservationsBox.put(r3.id, r3);

    final close = await ent.computeClose(place.id, now);
    final totals = close.totals;
    final byMethod = totals['payments']['by_method'] as Map<String, dynamic>;

    // Conciliação separa gateway × dinheiro — o extrato MP bate com
    // pm_mercado_pago e a gaveta com pm_dinheiro.
    expect(byMethod['pm_dinheiro']['count'], 1);
    expect(byMethod['pm_dinheiro']['cents'], 30000);
    expect(byMethod['pm_mercado_pago']['count'], 1);
    expect(byMethod['pm_mercado_pago']['cents'], 15000);
    expect(totals['payments']['total_settled_cents'], 45000);
    expect(totals['payments']['diaria_count'], 2);

    // Quem pagou diária NÃO é check-out sem cobrança; quem não pagou é.
    expect(totals['payments']['unpaid_checkouts'], 1);
    final openPayment = close.findings.firstWhere(
      (f) => f['kind'] == 'open_payment',
    );
    expect((openPayment['entity_refs'] as List).single, 'res_sem_pagamento');

    // Mapeamento método → pm_ref é determinístico.
    expect(
      DailyCloseService.pmRefForDiariaMethod('mp_link'),
      'pm_mercado_pago',
    );
    expect(DailyCloseService.pmRefForDiariaMethod('external'), 'pm_externo');
    expect(DailyCloseService.pmRefForDiariaMethod('dinheiro'), 'pm_dinheiro');
    expect(DailyCloseService.pmRefForDiariaMethod('pix_externo'), 'pm_pix');
    expect(DailyCloseService.pmRefForDiariaMethod('outro'), 'pm_outro');
  });

  test('fechamento: attest exige dia encerrado; diverge/reopen preservam a '
      'trilha de revisões', () async {
    // Datas civis de Brasília, como o serviço compara (brtDayKey). Com o
    // relógio do aparelho (UTC no CI), entre 00h e 03h UTC o "ontem" local
    // ainda é hoje em BRT e o attest era recusado com CLOSE_DATE_NOT_ENDED.
    final today = brtToday();
    final yesterday = DateTime(today.year, today.month, today.day - 1);

    // Close de hoje em computed — attest rejeita (dia não encerrado).
    final closeToday = await ent.computeClose(place.id, today);
    await expectLater(
      () => ent.attestClose(closeRef: closeToday.closeRef, actorId: 'gerente'),
      throwsStateError,
    );

    // Divergência declarada não altera totals derivados.
    final cashBefore =
        closeToday.totals['payments']['total_settled_cents'] as int;
    final withDvg = await ent.declareDivergence(
      closeRef: closeToday.closeRef,
      kind: 'cash_total',
      observedCents: 11900,
      note: 'Caixa físico menor que o registrado.',
      recordedBy: 'gerente',
    );
    expect(withDvg.divergences, hasLength(1));
    expect(withDvg.divergences.single['kind'], 'cash_total');
    expect(withDvg.divergences.single['expected_cents'], cashBefore);
    expect(withDvg.totals['payments']['total_settled_cents'], cashBefore);
    final dvgOps = (await outbox.pendingBatch(limit: 50))
        .where((o) => o.entityType == OutboxStore.entityCloseDivergence)
        .toList();
    expect(dvgOps, hasLength(1));
    expect(dvgOps.single.payload['dvg_ref'], startsWith('dvg_'));

    // Close de ontem: attest → attested; compute rejeita; reopen →
    // superseded; novo compute abre revision=2 com a cadeia inteira.
    final closeY = await ent.computeClose(place.id, yesterday);
    final attested = await ent.attestClose(
      closeRef: closeY.closeRef,
      actorId: 'gerente',
    );
    expect(attested.state, 'attested');
    await expectLater(
      () => ent.computeClose(place.id, yesterday),
      throwsStateError,
    );
    final superseded = await ent.reopenClose(
      closeRef: closeY.closeRef,
      trigger: 'declared_error',
      reason: 'Lançamento tardio descoberto em conferência.',
      actorId: 'gerente',
    );
    expect(superseded.state, 'superseded');
    expect(superseded.reopenCount, 1);
    final rev2 = await ent.computeClose(place.id, yesterday);
    expect(rev2.state, 'computed');
    expect(rev2.revision, 2);
    expect(ent.closeChain(place.id, yesterday), hasLength(2));
  });

  test('recibo: void exige estorno prévio do pagamento; reprint é via '
      'auditada com contador', () async {
    // Walk-in com comanda (restaurante) — channel walk_in automático.
    await places.quickEntry(
      placeId: place.id,
      paxQty: 2,
      tableLabel: 'Comanda 7',
    );
    final res = reservationsBox.values.single;
    expect(res.channel, 'walk_in');
    expect(res.status, 'no_local');

    final receipt = await ent.checkOutAndIssueReceipt(
      places: places,
      reservation: places.reservationById(res.id)!,
      place: place,
      methodRef: 'pm_pix',
      amountCents: 5000,
    );
    expect(receipt.channel, 'walk_in');
    expect(receipt.tableLabel, 'Comanda 7');

    // Void com pagamento settled exige o estorno antes (ordem
    // dinheiro→papel — receipt.md §4.3).
    await expectLater(
      () => ent.voidReceipt(receipt.id, reason: 'teste'),
      throwsStateError,
    );

    // Reprint: mesma numeração/QR, reprint_count auditado, nova via.
    final fake = manager.adapter as FakePrinterAdapter;
    final reprinted = await ent.reprintReceipt(receipt.id, place: place);
    expect(reprinted.reprintCount, 1);
    expect(fake.printed, hasLength(2));
    expect(fake.printed.last.qrPayload, 'JMV2-RCP1:${receipt.verifyCode}');

    // Void com refund → voided terminal + payment refunded; reprint
    // de documento anulado rejeita.
    final voided = await ent.voidReceipt(
      receipt.id,
      reason: 'Estorno solicitado pelo cliente.',
      refund: true,
    );
    expect(voided.state, 'voided');
    expect(voided.paymentState, 'refunded');
    await expectLater(
      () => ent.reprintReceipt(receipt.id, place: place),
      throwsStateError,
    );
    // O buraco da série é evidência — número preservado no void.
    expect(voided.receiptNumber, receipt.receiptNumber);
  });
  test('GRAFO-PAY5: venda de comanda reconcilia no fechamento diario '
      'sem consultar rede', () async {
    // Aresta de interoperabilidade: a comanda emite `receipt` na serie R —
    // o close, que deriva exclusivamente da caixa de recibos, deve agregar
    // a venda exatamente como agrega check-outs de reserva.
    await ent.issueMenuOrderReceipt(
      placeId: place.id,
      placeName: place.name,
      linkedRef: 'ord_teste_comanda_001',
      totalCents: 2600,
      paymentMethodRef: 'pm_pix',
      itemQty: 3,
    );
    await ent.issueMenuOrderReceipt(
      placeId: place.id,
      placeName: place.name,
      linkedRef: 'ord_teste_comanda_002',
      totalCents: 1200,
      paymentMethodRef: 'pm_dinheiro',
      itemQty: 1,
    );

    final close = await ent.computeClose(place.id, brtToday());
    final totals = close.totals;

    expect(totals['payments']['total_settled_cents'], 3800);
    expect(totals['payments']['by_method']['pm_pix']['cents'], 2600);
    expect(totals['payments']['by_method']['pm_dinheiro']['cents'], 1200);

    // Idempotencia por linkedRef: retry da cobranca nao duplica documento.
    await ent.issueMenuOrderReceipt(
      placeId: place.id,
      placeName: place.name,
      linkedRef: 'ord_teste_comanda_001',
      totalCents: 2600,
      paymentMethodRef: 'pm_pix',
      itemQty: 3,
    );
    final close2 = await ent.computeClose(place.id, brtToday());
    final totals2 = close2.totals;
    expect(totals2['payments']['total_settled_cents'], 3800);
  });

  test('PAY5-OFFLINE: venda externa sem rede entra na outbox como menu_order '
      'paid e reconcilia no fechamento', () async {
    // Campo sem sinal: o pedido nao toca PB nem pay-api — vai direto para
    // a outbox SYNC-01 como `menu_order` paid/external_offline, e o recibo
    // serie R e emitido localmente. O fechamento reconcilia pela caixa de
    // recibos sem nenhum byte de rede.
    final menu = MenuService(
      pb: PocketBase('http://localhost:1'), // unreachable — nunca chamado
      charge: OrderChargeService(api: PayApiClient()),
      outbox: outbox,
    );
    final item = mi.MenuItem(
      itemId: 'it_pastel',
      placeId: place.id,
      category: 'balcao',
      name: 'Pastel de queijo',
      description: '',
      priceCents: 1200,
      photoIds: const [],
      isAvailable: true,
      sortOrder: 1,
    );
    final orderId = await menu.placeOrderOffline(
      placeId: place.id,
      lines: [mi.ComandaLine(item: item, qty: 2)],
      paymentMethodRef: 'pm_dinheiro',
    );

    // 1) Outbox pendente com o payload completo da venda.
    final pending = await outbox.pendingBatch(limit: 100);
    final ops = pending
        .where((o) => o.entityType == OutboxStore.entityMenuOrder)
        .toList();
    expect(ops, hasLength(1));
    expect(ops.single.operation, OutboxStore.opCreate);
    final payload = ops.single.payload;
    expect(payload['order_id'], orderId);
    expect(payload['status'], 'paid');
    expect(payload['payment_method'], 'external_offline');
    expect(payload['total_cents'], 2400);
    expect(payload['place_id'], place.id);
    expect(ops.single.collection, 'menu_orders');

    // 2) Recibo serie R emitido localmente reconcilia no fechamento.
    await ent.issueMenuOrderReceipt(
      placeId: place.id,
      placeName: place.name,
      linkedRef: orderId,
      totalCents: 2400,
      paymentMethodRef: 'pm_dinheiro',
      itemQty: 2,
    );
    final close = await ent.computeClose(place.id, brtToday());
    final totals = close.totals;
    expect(totals['payments']['by_method']['pm_dinheiro']['cents'], 2400);

    // 3) Idempotencia: re-registro do mesmo order_id nao duplica op pendente
    // (a outbox deduplica por entidade — retry de tela e seguro).
    await outbox.recordMutations([
      SyncMutation.create(OutboxStore.entityMenuOrder, orderId, payload),
    ]);
    final pending2 = await outbox.pendingBatch(limit: 100);
    final ops2 = pending2
        .where((o) => o.entityType == OutboxStore.entityMenuOrder)
        .toList();
    expect(ops2, hasLength(1));
  });

  test('PAY5-CACHE: cardapio cai no cache quando o PB nao responde', () async {
    final cacheBox = await Hive.openBox<String>('menu_items_cache_test');
    addTearDown(() async {
      await cacheBox.clear();
      await cacheBox.close();
    });
    final cache = MenuCacheStore(cacheBox);
    final item = mi.MenuItem(
      itemId: 'it_cafe',
      placeId: place.id,
      category: 'balcao',
      name: 'Cafe expresso',
      description: '',
      priceCents: 600,
      photoIds: const [],
      isAvailable: true,
      sortOrder: 1,
    );
    await cache.saveItems(place.id, [item]);

    // PB unreachable: a carga deve vir do cache, marcada offline.
    final menu = MenuService(
      pb: PocketBase('http://localhost:1'),
      charge: OrderChargeService(api: PayApiClient()),
      cache: cache,
      outbox: outbox,
    );
    final result = await menu.loadItems(place.id);
    expect(result.offline, isTrue);
    expect(result.items, hasLength(1));
    expect(result.items.single.name, 'Cafe expresso');
    expect(result.items.single.priceCents, 600);

    // Sem cache algum: falha honesta (sem cardapio nao ha venda cega).
    final menuSemCache = MenuService(
      pb: PocketBase('http://localhost:1'),
      charge: OrderChargeService(api: PayApiClient()),
    );
    expect(() => menuSemCache.loadItems('place_sem_cache'), throwsStateError);
  });
}
