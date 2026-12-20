/// `EscPosPrinterAdapter` — implementação universal do contrato
/// `PrinterAdapter` (`docs/contracts/printer-adapter.md`, PRN-01).
///
/// O mesmo adapter atende os três transportes: a diferença entre
/// LAN/USB/Bluetooth fica confinada no [PrinterChannel] injetado — nenhuma
/// linha aqui depende de modelo, marca ou SDK de fabricante. Os frames de QR
/// e corte são o subconjunto ESC/POS genérico (`GS ( k` / `GS V`), emitidos
/// somente quando a capacidade correspondente é declarada.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'printer_adapter.dart';
import 'printer_channel.dart';

/// Job interno aguardando transmissão — resolve exatamente um
/// [PrintResult] terminal (spec §1: o job é a unidade de resultado).
class _PendingJob {
  final PrintDocument document;
  final Completer<PrintResult> completer = Completer<PrintResult>();
  _PendingJob(this.document);
}

/// Adapter ESC/POS universal — saída unidirecional sobre [PrinterChannel].
class EscPosPrinterAdapter implements PrinterAdapter {
  /// Fila local bounded (spec §9-D5): máx. 8 jobs pendentes por adapter;
  /// a recusa é sinalizada ao domínio (`adapter_error` + `detail`), nunca
  /// silenciosa.
  static const int maxLocalQueue = 8;

  /// Deadline de transmissão/execução de um job (`timeout` do spec §5).
  static const Duration defaultJobTimeout = Duration(seconds: 15);

  @override
  final PrinterEndpoint endpoint;

  @override
  final PrinterCapabilities capabilities;

  final PrinterChannel _channel;

  /// Deadline por job — injetável para testes.
  final Duration jobTimeout;

  PrinterAdapterState _state = PrinterAdapterState.disconnected;
  PrinterHealth _health = PrinterHealth.unknown;
  String? _detail;
  final StreamController<PrinterStatus> _statusCtrl =
      StreamController<PrinterStatus>.broadcast();
  final List<_PendingJob> _queue = <_PendingJob>[];
  _PendingJob? _inFlight;
  bool _pumping = false;
  bool _disposed = false;

  /// Adapter sobre [channel]. [capabilities] é a declaração do par
  /// transporte+dispositivo (painel de configuração); omitido, cai no
  /// perfil conservador do transporte — a UX nunca presume capacidade
  /// não declarada (spec §3).
  EscPosPrinterAdapter({
    required PrinterChannel channel,
    PrinterCapabilities? capabilities,
    this.jobTimeout = defaultJobTimeout,
  }) : _channel = channel,
       endpoint = channel.endpoint,
       capabilities =
           capabilities ?? defaultCapabilitiesFor(channel.endpoint.transport);

  /// Perfil conservador por transporte — ponto de partida da configuração,
  /// editável no painel (a declaração final fica no `PrinterConfig`).
  static PrinterCapabilities defaultCapabilitiesFor(PrinterTransport t) {
    switch (t) {
      case PrinterTransport.lan:
        return PrinterCapabilities(
          transport: t,
          canDiscover: false, // configuração manual; mDNS opcional
          canQueryStatus: true, // DLE DC4 comum em ESC/POS de rede
          supportsQr: true,
          hasCutter: true,
          paperWidthMm: 80,
        );
      case PrinterTransport.usb:
        return PrinterCapabilities(
          transport: t,
          canDiscover: true, // enumeração do SO
          canQueryStatus: false, // depende do perfil do dispositivo
          supportsQr: true,
          hasCutter: true,
          paperWidthMm: 80,
        );
      case PrinterTransport.bluetooth:
        return PrinterCapabilities(
          transport: t,
          canDiscover: true, // pareamento do SO
          canQueryStatus: false, // limitado em BLE GATT
          supportsQr: true,
          hasCutter: true,
          paperWidthMm: 80,
        );
    }
  }

  @override
  Stream<PrinterStatus> get statusStream => Stream.multi((controller) {
    // Spec §8: status corrente na assinatura (replay), depois transições.
    // Add + listen no mesmo bloco síncrono: nenhuma transição se perde.
    controller.add(currentStatus);
    final sub = _statusCtrl.stream.listen(
      controller.add,
      onError: controller.addError,
      onDone: controller.close,
    );
    controller.onCancel = sub.cancel;
  });

  /// Status instantâneo — mesmo valor emitido por [statusStream] na
  /// assinatura.
  PrinterStatus get currentStatus => PrinterStatus(
    state: _state,
    health: _health,
    detail: _detail,
    observedAt: DateTime.now(),
  );

  @override
  Future<void> connect() async {
    if (_disposed) return;
    if (_state == PrinterAdapterState.ready ||
        _state == PrinterAdapterState.printing) {
      return; // idempotente sobre canal aberto (spec §4)
    }
    _transition(PrinterAdapterState.connecting);
    try {
      await _channel.open();
      _transition(PrinterAdapterState.ready);
    } on PrinterChannelException catch (e) {
      // spec §4: connecting ──falha──► disconnected (sem fault).
      _transition(
        PrinterAdapterState.disconnected,
        health: _healthFor(e.errorKind),
        detail: e.detail,
      );
    } catch (e) {
      _transition(
        PrinterAdapterState.disconnected,
        detail: 'falha de conexão: $e',
      );
    }
  }

  @override
  Future<void> disconnect() async {
    // Job pendente ou **em voo** não fica órfão silencioso (spec §4
    // invariante): resolve printerOffline ao chamador — um `write` ainda
    // pendente no canal é descartado pelo guarda `isCompleted` no _transmit.
    for (final job in _queue) {
      _cancel(job);
    }
    _queue.clear();
    final inFlight = _inFlight;
    if (inFlight != null) _cancel(inFlight);
    await _channel.close();
    _transition(PrinterAdapterState.disconnected);
  }

  void _cancel(_PendingJob job) {
    if (!job.completer.isCompleted) {
      job.completer.complete(
        const PrintResult.failure(
          PrinterErrorKind.printerOffline,
          detail: 'canal fechado pelo operador',
        ),
      );
    }
  }

  @override
  Future<PrinterStatus> queryStatus() async {
    if (!capabilities.canQueryStatus) {
      // Transporte cego: `health=unknown`, sem inventar leitura (spec §3).
      _transition(_state, health: PrinterHealth.unknown);
      return currentStatus;
    }
    try {
      final status = await _channel.probe();
      if (status == null) {
        // Canal fechado preserva a saúde observada na última falha de
        // conexão (ex.: `unreachable`); canal aberto sem leitura é `unknown`.
        if (_channel.isOpen || _health != PrinterHealth.unreachable) {
          _transition(_state, health: PrinterHealth.unknown);
        }
      } else if (status.paperOut || status.paperJam) {
        _transition(
          _state,
          health: PrinterHealth.degraded,
          detail:
              status.detail ??
              (status.paperOut ? 'sem papel' : 'papel travado'),
        );
      } else if (status.paperNearEnd) {
        _transition(
          _state,
          health: PrinterHealth.degraded,
          detail: 'papel acabando',
        );
      } else {
        _transition(_state, health: PrinterHealth.ok, detail: status.detail);
      }
    } on PrinterChannelException catch (e) {
      _transition(_state, health: _healthFor(e.errorKind), detail: e.detail);
    } catch (_) {
      _transition(_state, health: PrinterHealth.unknown);
    }
    return currentStatus;
  }

  @override
  Future<PrintResult> printDocument(PrintDocument document) {
    if (document.jobRef.trim().isEmpty) {
      throw ArgumentError.value(
        document.jobRef,
        'jobRef',
        'PrintDocument exige jobRef não vazio',
      );
    }
    if (document.payload.isEmpty) {
      throw ArgumentError.value(
        document.payload.length,
        'payload',
        'PrintDocument exige payload não vazio',
      );
    }
    if (_disposed) {
      return Future.value(
        const PrintResult.failure(
          PrinterErrorKind.printerOffline,
          detail: 'adapter encerrado',
        ),
      );
    }
    // Pending = fila de espera + job em voo (spec §9-D5: máx. 8 pendentes).
    final pending = _queue.length + (_inFlight != null ? 1 : 0);
    if (pending >= maxLocalQueue) {
      return Future.value(
        const PrintResult.failure(
          PrinterErrorKind.adapterError,
          detail: 'fila local cheia (máx. 8 jobs)',
        ),
      );
    }
    final job = _PendingJob(document);
    _queue.add(job);
    unawaited(_pump());
    return job.completer.future;
  }

  /// Dreno single-flight: um job por vez; reconexão automática permitida
  /// quando o canal está fechado (spec §4).
  Future<void> _pump() async {
    if (_pumping) return;
    _pumping = true;
    try {
      while (_queue.isNotEmpty && !_disposed) {
        final job = _queue.removeAt(0);
        if (job.completer.isCompleted) continue;
        _inFlight = job;
        final result = await _transmit(job);
        _inFlight = null;
        if (!job.completer.isCompleted) job.completer.complete(result);
      }
    } finally {
      _pumping = false;
    }
  }

  Future<PrintResult> _transmit(_PendingJob job) async {
    if (_state != PrinterAdapterState.ready) {
      await connect();
    }
    if (_state != PrinterAdapterState.ready) {
      return PrintResult.failure(
        PrinterErrorKind.printerOffline,
        detail: _detail ?? 'canal indisponível',
      );
    }
    if (job.completer.isCompleted) return const PrintResult.ok();
    _transition(PrinterAdapterState.printing);
    try {
      final frame = _assembleFrame(job.document);
      await _channel.write(frame).timeout(jobTimeout);
      // Job resolvido por disconnect() durante o write: resultado descartado
      // e nenhuma transição de estado acontece (operador mandou fechar).
      if (job.completer.isCompleted) return const PrintResult.ok();
      if (capabilities.canQueryStatus) {
        // Canal com leitura real: confirmação pelo dispositivo (spec §3.3) —
        // a falha física só é declarada quando observada.
        final status = await _channel.probe();
        if (status != null && (status.paperOut || status.paperJam)) {
          return _fail(
            status.paperJam
                ? PrinterErrorKind.paperJam
                : PrinterErrorKind.paperOut,
            status.detail,
          );
        }
      }
      _transition(PrinterAdapterState.ready, health: PrinterHealth.ok);
      return const PrintResult.ok();
    } on TimeoutException {
      if (job.completer.isCompleted) return const PrintResult.ok();
      return _fail(PrinterErrorKind.timeout, 'job excedeu o deadline');
    } on PrinterChannelException catch (e) {
      if (job.completer.isCompleted) return const PrintResult.ok();
      return _fail(e.errorKind, e.detail);
    } catch (e) {
      if (job.completer.isCompleted) return const PrintResult.ok();
      return _fail(PrinterErrorKind.adapterError, '$e');
    }
  }

  /// Monta o frame físico: `payload` já renderizado + bloco QR quando
  /// `supportsQr` (fallback do `verify_code` em texto fica na camada
  /// documental — spec §2) + corte quando `hasCutter` (spec §3).
  Uint8List _assembleFrame(PrintDocument document) {
    final out = BytesBuilder(copy: false)..add(document.payload);
    final qr = document.qrPayload;
    if (qr != null && qr.isNotEmpty && capabilities.supportsQr) {
      out.add(_qrFrame(qr));
    }
    if (document.cut && capabilities.hasCutter) {
      out.add(const [0x1D, 0x56, 0x42, 0x00]); // GS V 66 0 — feed + cut
    } else {
      out.add(const [0x0A, 0x0A, 0x0A]); // avanço manual
    }
    return out.toBytes();
  }

  /// Subconjunto ESC/POS genérico de QR (`GS ( k`, modelo 2, ECC M) — sem
  /// comando proprietário.
  static Uint8List _qrFrame(String data) {
    final bytes = utf8.encode(data); // codeUnits truncaria não-ASCII
    final len = bytes.length + 3;
    final out = BytesBuilder(copy: false)
      // modelo 2
      ..add(const [0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00])
      // módulo 6
      ..add(const [0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, 0x06])
      // ECC M
      ..add(const [0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x31])
      // store data
      ..add([0x1D, 0x28, 0x6B, len & 0xFF, (len >> 8) & 0xFF, 0x31, 0x50, 0x30])
      ..add(bytes)
      // print
      ..add(const [0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]);
    return out.toBytes();
  }

  PrintResult _fail(PrinterErrorKind kind, String? detail) {
    _transition(
      PrinterAdapterState.fault,
      health: _healthFor(kind),
      detail: detail,
    );
    return PrintResult.failure(kind, detail: detail);
  }

  /// `state` → `peripherals[].status` do heartbeat mediado (spec §6).
  static PrinterHealth _healthFor(PrinterErrorKind kind) {
    switch (kind) {
      case PrinterErrorKind.printerOffline:
        return PrinterHealth.unreachable;
      case PrinterErrorKind.paperJam:
      case PrinterErrorKind.paperOut:
        return PrinterHealth.degraded;
      case PrinterErrorKind.timeout:
      case PrinterErrorKind.adapterError:
        return PrinterHealth.degraded;
    }
  }

  void _transition(
    PrinterAdapterState next, {
    PrinterHealth? health,
    String? detail,
  }) {
    _state = next;
    if (health != null) _health = health;
    _detail = detail ?? _detail;
    if (next == PrinterAdapterState.disconnected &&
        _health == PrinterHealth.ok) {
      _health = PrinterHealth.unreachable;
    }
    if (next == PrinterAdapterState.ready && _health != PrinterHealth.ok) {
      _health = PrinterHealth.ok;
    }
    if (!_statusCtrl.isClosed) _statusCtrl.add(currentStatus);
  }

  /// Encerra o adapter — pending jobs resolvem `printerOffline`.
  Future<void> dispose() async {
    _disposed = true;
    await disconnect();
    await _statusCtrl.close();
  }
}
