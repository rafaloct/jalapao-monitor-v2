import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/printer/escpos_printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_channel.dart';

/// Canal fake — grava bytes e injeta falhas de transporte classificadas.
class FakeChannel implements PrinterChannel {
  FakeChannel(this.endpoint);

  @override
  final PrinterEndpoint endpoint;

  bool open_ = false;
  bool openSucceeds = true;
  PrinterChannelException? nextWriteError;
  PrinterChannelStatus? probeStatus;
  int openCalls = 0;
  final List<Uint8List> written = [];

  @override
  bool get isOpen => open_;

  @override
  Future<void> open() async {
    openCalls++;
    if (!openSucceeds) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'fake offline',
      );
    }
    open_ = true;
  }

  @override
  Future<void> write(Uint8List bytes) async {
    final err = nextWriteError;
    nextWriteError = null;
    if (err != null) throw err;
    if (!open_) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'fechado',
      );
    }
    written.add(bytes);
  }

  @override
  Future<PrinterChannelStatus?> probe() async => probeStatus;

  @override
  Future<void> close() async {
    open_ = false;
  }
}

EscPosPrinterAdapter adapterOf(
  FakeChannel ch, {
  PrinterCapabilities? caps,
  Duration? jobTimeout,
}) => EscPosPrinterAdapter(
  channel: ch,
  capabilities: caps,
  jobTimeout: jobTimeout ?? EscPosPrinterAdapter.defaultJobTimeout,
);

PrintDocument doc(String ref, {String? qr, bool cut = true}) => PrintDocument(
  jobRef: ref,
  payload: Uint8List.fromList('DOC $ref'.codeUnits),
  qrPayload: qr,
  cut: cut,
);

void main() {
  const endpoint = PrinterEndpoint(
    printerRef: 'prn_lan1',
    transport: PrinterTransport.lan,
    host: '192.168.0.50',
    port: 9100,
  );

  group('EscPosPrinterAdapter — ciclo de conexão (spec §4)', () {
    test('connect abre canal e vai a ready; idempotente', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);

      await a.connect();
      expect((await a.queryStatus()).state, PrinterAdapterState.ready);
      await a.connect();
      expect(ch.openCalls, 1); // não reabre canal já pronto
    });

    test('falha de open → disconnected (não fault), sem lançar', () async {
      final ch = FakeChannel(endpoint)..openSucceeds = false;
      final a = adapterOf(ch);
      addTearDown(a.dispose);

      await a.connect();
      final s = await a.queryStatus();
      expect(s.state, PrinterAdapterState.disconnected);
      expect(s.health, PrinterHealth.unreachable);
    });

    test('statusStream emite transições', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      final states = <PrinterAdapterState>[];
      final sub = a.statusStream.listen((s) => states.add(s.state));
      addTearDown(sub.cancel);

      await a.connect();
      await a.printDocument(doc('j1'));
      await a.disconnect();
      // Broadcast: a entrega do evento ao listener é assíncrona.
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(states, contains(PrinterAdapterState.connecting));
      expect(states, contains(PrinterAdapterState.ready));
      expect(states, contains(PrinterAdapterState.printing));
      expect(states, contains(PrinterAdapterState.disconnected));
    });
  });

  group('EscPosPrinterAdapter — jobs (spec §1/§5)', () {
    test('printDocument transmite payload + QR + corte no frame', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      await a.connect();

      final r = await a.printDocument(
        doc('j1', qr: 'JMV2-RCP1:XYZ', cut: true),
      );
      expect(r.ok, isTrue);
      expect(ch.written, hasLength(1));
      final frame = ch.written.single;
      // Payload vem primeiro.
      expect(frame.sublist(0, 5), 'DOC j'.codeUnits);
      // QR ESC/POS `GS ( k` presente.
      expect(frame, containsAllInOrder([0x1D, 0x28, 0x6B]));
      // Corte `GS V 66 0` no final.
      final tail = frame.sublist(frame.length - 4);
      expect(tail, [0x1D, 0x56, 0x42, 0x00]);
    });

    test('sem supportsQr declarado → QR não entra no frame', () async {
      final ch = FakeChannel(endpoint);
      final caps = PrinterCapabilities(
        transport: PrinterTransport.lan,
        canDiscover: false,
        canQueryStatus: false,
        supportsQr: false,
        hasCutter: false,
        paperWidthMm: 80,
      );
      final a = adapterOf(ch, caps: caps);
      addTearDown(a.dispose);
      await a.connect();

      await a.printDocument(doc('j2', qr: 'JMV2-RCP1:XYZ', cut: true));
      final frame = ch.written.single;
      expect(
        frame.toList().indexWhere((b) => b == 0x1D),
        -1,
        reason: 'nenhum comando GS (QR/corte) sem capacidade declarada',
      );
    });

    test('canal fechado → printerOffline, nunca lança', () async {
      final ch = FakeChannel(endpoint)..openSucceeds = false;
      final a = adapterOf(ch);
      addTearDown(a.dispose);

      final r = await a.printDocument(doc('j3'));
      expect(r.ok, isFalse);
      expect(r.errorKind, PrinterErrorKind.printerOffline);
    });

    test('falha de transporte → fault + errorKind observável', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      await a.connect();
      ch.nextWriteError = const PrinterChannelException(
        PrinterErrorKind.paperOut,
        'fim de papel',
      );

      final r = await a.printDocument(doc('j4'));
      expect(r.ok, isFalse);
      expect(r.errorKind, PrinterErrorKind.paperOut);
      expect((await a.queryStatus()).state, PrinterAdapterState.fault);
    });

    test('fila bounded: 9º job recusa adapterError (spec §9-D5)', () async {
      // Canal nunca conclui write → jobs ficam pendentes na fila.
      final a = EscPosPrinterAdapter(channel: _BlockingChannel(endpoint));
      addTearDown(a.dispose);

      final futures = <Future<PrintResult>>[];
      for (var i = 0; i < EscPosPrinterAdapter.maxLocalQueue; i++) {
        futures.add(a.printDocument(doc('q$i')));
      }
      final refused = await a.printDocument(doc('q_over'));
      expect(refused.ok, isFalse);
      expect(refused.errorKind, PrinterErrorKind.adapterError);
      expect(refused.detail, contains('fila local'));
      // Os 8 aceitos continuam pendentes — resolvem no dispose.
      expect(futures, hasLength(EscPosPrinterAdapter.maxLocalQueue));
    });

    test('payload/jobRef vazios lançam ArgumentError', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      expect(
        () =>
            a.printDocument(PrintDocument(jobRef: 'x', payload: Uint8List(0))),
        throwsArgumentError,
      );
      expect(() => a.printDocument(doc('')), throwsArgumentError);
    });

    test('disconnect resolve job pendente com printerOffline', () async {
      final ch = _BlockingChannel(endpoint);
      final a = EscPosPrinterAdapter(channel: ch);
      addTearDown(a.dispose);
      await a.connect();
      final pending = a.printDocument(doc('j5'));
      await Future<void>.delayed(const Duration(milliseconds: 20));
      await a.disconnect();
      final r = await pending;
      expect(r.ok, isFalse);
      expect(r.errorKind, PrinterErrorKind.printerOffline);
    });
  });

  group('replay e QR utf8 (auditoria #6)', () {
    test('statusStream emite corrente na assinatura, sem transição', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      // Assinante tardio após ready recebe ready de imediato (spec §8).
      await a.connect();
      final first = await a.statusStream.first.timeout(
        const Duration(seconds: 2),
      );
      expect(first.state, PrinterAdapterState.ready);
    });

    test('QR não-ASCII vai em utf8, sem truncar codeUnits', () async {
      final ch = FakeChannel(endpoint);
      final a = adapterOf(ch);
      addTearDown(a.dispose);
      await a.connect();
      const qr = 'JMV2-RCP1:çã€';
      final r = await a.printDocument(doc('jqr', qr: qr));
      expect(r.ok, isTrue);
      final frame = ch.written.single;
      final qrBytes = utf8.encode(qr);
      // Store-data header carrega len = bytes utf8 + 3.
      final header = [
        0x1D,
        0x28,
        0x6B,
        qrBytes.length + 3,
        0x00,
        0x31,
        0x50,
        0x30,
      ];
      expect(frame, containsAllInOrder([...header, ...qrBytes]));
    });
  });
}

/// Canal que abre mas nunca conclui `write` — exercita a fila bounded.
class _BlockingChannel implements PrinterChannel {
  _BlockingChannel(this.endpoint);

  @override
  final PrinterEndpoint endpoint;

  @override
  bool get isOpen => true;

  @override
  Future<void> open() async {}

  @override
  Future<void> write(Uint8List bytes) =>
      Future<void>.delayed(const Duration(days: 1));

  @override
  Future<PrinterChannelStatus?> probe() async => null;

  @override
  Future<void> close() async {}
}
