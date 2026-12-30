import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/db/print_job_store.dart';
import 'package:jalapao_monitor/models/enterprise_receipt.dart';
import 'package:jalapao_monitor/services/enterprise/receipt_issuer.dart';
import 'package:jalapao_monitor/services/printer/fake_printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/print_queue_service.dart';
import 'package:jalapao_monitor/services/printer/printer_manager.dart';

/// Fila cuja primeira tentativa de enqueue falha (ex.: SQLite ocupado) —
/// a emissão já persistida não pode lançar por isso.
class _FlakyQueue extends PrintQueueService {
  _FlakyQueue(super.jobs, super.manager);
  bool failNext = true;

  @override
  Future<EnqueuePrintResult> enqueue(EnqueuePrintRequest req) {
    if (failNext) {
      failNext = false;
      throw StateError('fila indisponível (sintético)');
    }
    return super.enqueue(req);
  }
}

// Dados 100% sintéticos — auditoria impressora/governança #6 (2026-12-19).
void main() {
  late Directory tempDir;
  late Box<EnterpriseReceipt> receipts;
  late Box config;
  late OutboxStore outbox;
  late PrintJobStore jobs;
  late FakePrinterAdapter fake;
  late PrinterManager manager;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_rcp_retry_');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(4)) {
      Hive.registerAdapter(EnterpriseReceiptAdapter());
    }
    receipts = await Hive.openBox<EnterpriseReceipt>('rcp_retry');
    config = await Hive.openBox('cfg_retry');
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    jobs = PrintJobStore(outbox.database);
    fake = FakePrinterAdapter();
    manager = PrinterManager(configBox: config, adapterOverride: fake);
  });

  tearDown(() async {
    await manager.dispose();
    await outbox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('retry idempotente enfileira se faltou; sem duplicar via', () async {
    // Emissão sem fila (render/enqueue ausente): documento existe.
    final semFila = ReceiptIssuer(receiptsBox: receipts, configBox: config);
    final doc = await semFila.issueQueueTicket(
      placeId: 'plc_synth',
      placeName: 'Fervedouro — “Sintético” 5€',
      linkedRef: 'grp_synth_1',
      ticketLabel: 'F-001',
      paxQty: 2,
    );
    expect(await jobs.pendingCount(), 0);

    // Retry com fila: mesmo documento, job físico criado (nome com
    // pontuação tipográfica/€ não quebra o render).
    final queue = PrintQueueService(jobs, manager, outbox);
    addTearDown(queue.dispose);
    final comFila = ReceiptIssuer(
      receiptsBox: receipts,
      configBox: config,
      printQueue: queue,
    );
    final retry = await comFila.issueQueueTicket(
      placeId: 'plc_synth',
      placeName: 'Fervedouro — “Sintético” 5€',
      linkedRef: 'grp_synth_1',
      ticketLabel: 'F-001',
      paxQty: 2,
    );
    expect(retry.id, doc.id);
    expect(receipts.values, hasLength(1));
    expect(fake.printed, hasLength(1));

    // Terceiro retry: job já existe — nenhuma via nova.
    await comFila.issueQueueTicket(
      placeId: 'plc_synth',
      placeName: 'Fervedouro — “Sintético” 5€',
      linkedRef: 'grp_synth_1',
      ticketLabel: 'F-001',
      paxQty: 2,
    );
    expect(fake.printed, hasLength(1));
  });

  test('enqueue falhando após persistir não lança em issue/reprint', () async {
    final queue = _FlakyQueue(jobs, manager);
    addTearDown(queue.dispose);
    final issuer = ReceiptIssuer(
      receiptsBox: receipts,
      configBox: config,
      printQueue: queue,
    );
    final doc = await issuer.issueMenuOrder(
      placeId: 'plc_synth',
      placeName: 'Loja – Sintética',
      linkedRef: 'ord_synth_1',
      totalCents: 1500,
      paymentMethodRef: 'pm_pix',
      itemQty: 1,
    );
    expect(receipts.get(doc.id), isNotNull);
    expect(fake.printed, isEmpty);

    // Retry idempotente agora enfileira a via que faltou.
    final retry = await issuer.issueMenuOrder(
      placeId: 'plc_synth',
      placeName: 'Loja – Sintética',
      linkedRef: 'ord_synth_1',
      totalCents: 1500,
      paymentMethodRef: 'pm_pix',
      itemQty: 1,
    );
    expect(retry.id, doc.id);
    expect(fake.printed, hasLength(1));

    // Reprint válido com enqueue falhando não lança após incrementar.
    final ticket = await issuer.issueQueueTicket(
      placeId: 'plc_synth',
      placeName: 'Loja – Sintética',
      linkedRef: 'grp_synth_2',
      ticketLabel: 'F-002',
      paxQty: 1,
    );
    queue.failNext = true;
    final reprint = await issuer.reprintQueueTicket(
      ticket.id,
      placeName: 'Loja – Sintética',
    );
    expect(reprint.reprintCount, 1);
    expect(receipts.get(ticket.id)?.reprintCount, 1);
  });
}
