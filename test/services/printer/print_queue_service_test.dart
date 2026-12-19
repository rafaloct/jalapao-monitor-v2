import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/db/print_job_store.dart';
import 'package:jalapao_monitor/services/printer/escpos_renderer.dart';
import 'package:jalapao_monitor/services/printer/fake_printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/print_queue_service.dart';
import 'package:jalapao_monitor/services/printer/printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_manager.dart';

void main() {
  late Directory tempDir;
  late Box configBox;
  late OutboxStore outbox;
  late PrintJobStore jobs;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_prn_test_');
    Hive.init(tempDir.path);
    configBox = await Hive.openBox('config_prn_test');
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    jobs = PrintJobStore(outbox.database);
  });

  tearDown(() async {
    await outbox.close();
    await configBox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  PrinterManager managerFor(
    PrinterTransport transport, {
    String ref = 'prn_teste',
  }) {
    final fake = FakePrinterAdapter(
      endpoint: PrinterEndpoint(printerRef: ref, transport: transport),
    );
    final manager = PrinterManager(configBox: configBox, adapterOverride: fake);
    addTearDown(() async {
      await manager.dispose();
    });
    return manager;
  }

  EnqueuePrintRequest receiptReq({int reprint = 0}) {
    final doc = EscPosRenderer.render(
      const ReceiptPrintData(
        kind: PrintDocumentKind.receipt,
        placeName: 'Fervedouro da Ceiça',
        receiptNumber: 'FVD-S-000042',
        paxQty: 3,
        verifyCode: 'VRC0DE42',
        paymentMethodRef: 'pix',
        paymentAmountCents: 4200,
      ),
      jobRef: 'prj_doc',
      paperWidthMm: 80,
    );
    return EnqueuePrintRequest(
      documentKind: 'receipt',
      linkedRef: 'rcp_fvd42',
      payload: doc.payload,
      qrPayload: doc.qrPayload,
      cut: doc.cut,
      placeId: 'place1',
      deviceId: 'TAB-01',
      reprintCount: reprint,
    );
  }

  /// ACEITE PRN-01: "recibo renderiza + enfileira em adapter fake nos 3
  /// transportes" — o mesmo `EscPosRenderer` alimenta o adapter fake do
  /// transporte escolhido; o job físico termina `done` e a trilha `print_jobs`
  /// registra requested+completed com `idempotency_key`.
  for (final t in PrinterTransport.values) {
    test('ACEITE: recibo renderiza e enfileira via fake (${t.name})', () async {
      final manager = managerFor(t);
      final queue = PrintQueueService(jobs, manager, outbox);
      addTearDown(queue.dispose);

      final res = await queue.enqueue(receiptReq());
      expect(res.printed, isTrue);
      expect(res.jobRef, startsWith('prj_'));

      // Job físico concluído na fila durável.
      final row = await jobs.byJobRef(res.jobRef);
      expect(row?.state, PrintJobStore.stateDone);
      expect(row?.documentKind, 'receipt');
      expect(row?.printerRef, 'prn_teste');
      expect(row?.reprintCount, 0);

      // O adapter fake recebeu o frame ESC/POS (payload + QR + corte).
      final fake = manager.adapter as FakePrinterAdapter;
      expect(fake.printed, hasLength(1));
      expect(fake.printed.single.jobRef, res.jobRef);
      expect(fake.printed.single.qrPayload, 'JMV2-RCP1:VRC0DE42');

      // Trilha outbox: requested + completed para a collection `print_jobs`.
      final ops = await outbox.pendingBatch(limit: 20);
      final events = ops
          .where((o) => o.entityType == OutboxStore.entityPrintJob)
          .map((o) => o.payload)
          .toList();
      expect(events, hasLength(2));
      expect(events[0]['event'], 'requested');
      expect(events[1]['event'], 'completed');
      for (final e in events) {
        expect(e['job_ref'], res.jobRef);
        expect(e['idempotency_key'], isNotEmpty);
        expect(e['document_kind'], 'receipt');
        expect(e['linked_ref'], 'rcp_fvd42');
      }
    });
  }

  test('fallback sem impressora: job fica pending e nada bloqueia', () async {
    final manager = PrinterManager(
      configBox: configBox,
      adapterOverride: NoPrinterAdapter(),
    );
    addTearDown(() async {
      await manager.dispose();
    });
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);

    final res = await queue.enqueue(receiptReq());
    expect(res.printed, isFalse);
    expect(await queue.pendingCount, 1);
    final row = await jobs.byJobRef(res.jobRef);
    expect(row?.state, PrintJobStore.statePending);
    // `print.requested` ainda é trilhado — o servidor vê a demanda.
    final ops = await outbox.pendingBatch();
    final events = ops
        .where((o) => o.entityType == OutboxStore.entityPrintJob)
        .toList();
    expect(events.single.payload['event'], 'requested');
  });

  test('falha física → failed terminal + evento, sem queimar a fila', () async {
    final manager = managerFor(PrinterTransport.lan);
    final fake = manager.adapter as FakePrinterAdapter;
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);

    fake.nextResult = const PrintResult.failure(
      PrinterErrorKind.paperOut,
      detail: 'fim de papel',
    );
    final res = await queue.enqueue(receiptReq());
    expect(res.printed, isFalse);
    final row = await jobs.byJobRef(res.jobRef);
    expect(row?.state, PrintJobStore.stateFailed);
    expect(row?.errorKind, 'paper_out');

    final ops = await outbox.pendingBatch();
    final events = ops
        .where((o) => o.entityType == OutboxStore.entityPrintJob)
        .map((o) => o.payload['event'])
        .toList();
    expect(events, ['requested', 'failed']);

    // Próximo enqueue reconecta (fault → retry permitido, spec §4) e o job
    // sai — falhas passadas não travam a fila para sempre.
    final res2 = await queue.enqueue(receiptReq());
    expect(res2.printed, isTrue);
  });

  test('retry de job failed cria job novo com mesmo reprint_count', () async {
    final manager = managerFor(PrinterTransport.usb);
    final fake = manager.adapter as FakePrinterAdapter;
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);

    fake.nextResult = const PrintResult.failure(
      PrinterErrorKind.timeout,
      detail: 'deadline',
    );
    final res = await queue.enqueue(receiptReq(reprint: 1));
    expect((await jobs.byJobRef(res.jobRef))?.state, 'failed');

    // Link volta — retry cria job novo (§4.2: falha física não é via nova).
    final resRetry = await queue.retry(res.jobRef);
    expect(resRetry, isNotNull);
    expect(resRetry!.jobRef, isNot(res.jobRef));
    expect(resRetry.printed, isTrue);
    expect((await jobs.byJobRef(resRetry.jobRef))?.reprintCount, 1);
    expect((await jobs.byJobRef(res.jobRef))?.state, 'failed');
    expect(fake.printed.length, 1);
  });

  test(
    'job pendente sobrevive a "restart" (mesmo banco, store novo)',
    () async {
      final manager = managerFor(PrinterTransport.bluetooth);
      final fake = manager.adapter as FakePrinterAdapter;
      fake.connectSucceeds = false; // canal não abre → job fica pending
      final queue = PrintQueueService(jobs, manager, outbox);
      await queue.enqueue(receiptReq());
      expect(await queue.pendingCount, 1);
      await queue.dispose();

      // "Restart": novo service sobre o MESMO banco reabre pending e drena.
      fake.connectSucceeds = true;
      final queue2 = PrintQueueService(jobs, manager, outbox);
      addTearDown(queue2.dispose);
      await queue2.recoverAndDrain();
      expect(await queue2.pendingCount, 0);
      expect(fake.printed, hasLength(1));
    },
  );

  test('job travado em printing volta a pending (crash simulado)', () async {
    final manager = managerFor(PrinterTransport.lan);
    final seq = await jobs.enqueue(
      PendingPrintJob(
        jobRef: 'prj_crash',
        documentKind: 'receipt',
        linkedRef: 'rcp_x',
        payload: Uint8List.fromList('X'.codeUnits),
      ),
    );
    await jobs.markPrinting(seq);
    // Crash antes do terminal — recover reabre para reenvio.
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);
    final recovered = await queue.recoverAndDrain();
    expect(recovered, 1);
    expect((await jobs.byJobRef('prj_crash'))?.state, 'done');
  });

  test('enqueue rejeita documento vazio/incompleto', () async {
    final manager = managerFor(PrinterTransport.lan);
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);
    await expectLater(
      queue.enqueue(
        EnqueuePrintRequest(
          documentKind: 'receipt',
          linkedRef: 'r',
          payload: Uint8List(0),
        ),
      ),
      throwsArgumentError,
    );
  });

  test('drain imprime além do lote de 50 sem novo gatilho (#6)', () async {
    final manager = managerFor(PrinterTransport.lan);
    final fake = manager.adapter as FakePrinterAdapter;
    // 51 jobs pending acumulados offline (ex.: dia sem impressora): o
    // pendingBatch devolve 50 por vez, mas um único recoverAndDrain no
    // boot tem de esvaziar a fila — o 51º não pode esperar outro enqueue.
    for (var i = 0; i < 51; i++) {
      await jobs.enqueue(
        PendingPrintJob(
          jobRef: 'prj_lote_$i',
          documentKind: 'queue_ticket',
          linkedRef: 'rcp_lote_$i',
          payload: Uint8List.fromList('X'.codeUnits),
        ),
      );
    }
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);
    await queue.recoverAndDrain();
    expect(fake.printed, hasLength(51));
    expect(await queue.pendingCount, 0);
  });

  test('payload do evento print_jobs não vaza endereço físico', () async {
    final manager = managerFor(PrinterTransport.lan);
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);
    await queue.enqueue(receiptReq());
    final ops = await outbox.pendingBatch();
    for (final op in ops.where(
      (o) => o.entityType == OutboxStore.entityPrintJob,
    )) {
      final json = jsonEncode(op.payload);
      // Spec §3 regra 1: endereço físico nunca trafega na API.
      expect(json, isNot(contains('host')));
      expect(json, isNot(contains('mac')));
      expect(json, isNot(contains('9100')));
      expect(json, isNot(contains('/dev/')));
    }
  });

  test('Fake nextResult ok registra printed e volta a ready', () async {
    final fake = FakePrinterAdapter();
    addTearDown(fake.dispose);
    await fake.connect();
    fake.nextResult = const PrintResult.ok();
    final r = await fake.printDocument(
      PrintDocument(jobRef: 'prj_fake_ok', payload: Uint8List.fromList([65])),
    );
    expect(r.ok, isTrue);
    expect(fake.printed, hasLength(1));
    expect((await fake.queryStatus()).state, PrinterAdapterState.ready);
    // Replay do fake: assinante tardio recebe ready.
    expect((await fake.statusStream.first).state, PrinterAdapterState.ready);
  });

  test(
    'PrintQueue criada com adapter já ready drena pendente (replay)',
    () async {
      final manager = managerFor(PrinterTransport.lan);
      final fake = manager.adapter as FakePrinterAdapter;
      await fake.connect();
      // Manager já observou ready; job pendente entra direto na store.
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(
        (await manager.statusStream.first).state,
        PrinterAdapterState.ready,
      );
      await jobs.enqueue(
        PendingPrintJob(
          jobRef: 'prj_replay_ready',
          documentKind: 'queue_ticket',
          linkedRef: 'rcp_replay',
          payload: Uint8List.fromList('X'.codeUnits),
        ),
      );
      final queue = PrintQueueService(jobs, manager, outbox);
      addTearDown(queue.dispose);
      // Sem enqueue/connect novo: só o replay ready dispara o dreno.
      for (var i = 0; i < 50 && fake.printed.isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }
      expect(fake.printed, hasLength(1));
      expect(await queue.pendingCount, 0);
    },
  );
}
