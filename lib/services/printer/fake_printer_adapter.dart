/// Adapters de apoio a teste e ao fallback "sem impressora" (PRN-01).
///
/// - `NoPrinterAdapter`: o estado `unpaired` do spec §4 — tablet sem
///   `printer_ref` vinculado. A operação do atrativo segue: o documento é
///   emitido e permanece reimprimível na fila; `printDocument` reporta
///   `printerOffline` sem bloquear nada.
/// - `FakePrinterAdapter`: grava documentos recebidos, simula o ciclo de
///   estados e injeta falhas configuráveis — o adapter fake do aceite
///   ("recibo renderiza + enfileira nos 3 transportes").
library;

import 'dart:async';

import 'escpos_printer_adapter.dart';
import 'printer_adapter.dart';

/// Adapter do estado `unpaired` — nenhuma impressora vinculada (spec §4).
///
/// Fallback gracioso: não bloqueia o fluxo de campo; responde status
/// `unpaired`/`unknown` e recusa jobs com `printerOffline` observável.
class NoPrinterAdapter implements PrinterAdapter {
  /// Transporte do vínculo ausente — só carrega identidade lógica.
  final PrinterTransport transport;

  /// Adapter sem impressora.
  NoPrinterAdapter({this.transport = PrinterTransport.lan});

  @override
  PrinterEndpoint get endpoint =>
      PrinterEndpoint(printerRef: 'prn_none', transport: transport);

  @override
  PrinterCapabilities get capabilities =>
      EscPosPrinterAdapter.defaultCapabilitiesFor(transport);

  @override
  Stream<PrinterStatus> get statusStream => Stream.value(_status);

  static PrinterStatus get _status => PrinterStatus(
    state: PrinterAdapterState.unpaired,
    health: PrinterHealth.unknown,
    detail: 'nenhuma impressora vinculada',
    observedAt: DateTime.now(),
  );

  @override
  Future<void> connect() async {}

  @override
  Future<void> disconnect() async {}

  @override
  Future<PrinterStatus> queryStatus() async => _status;

  @override
  Future<PrintResult> printDocument(PrintDocument document) async =>
      const PrintResult.failure(
        PrinterErrorKind.printerOffline,
        detail: 'nenhuma impressora vinculada',
      );
}

/// Adapter fake para testes e para o aceite do PRN-01: mesma superfície do
/// contrato, grava o que recebeu e permite injetar o próximo resultado.
class FakePrinterAdapter implements PrinterAdapter {
  @override
  final PrinterEndpoint endpoint;

  @override
  final PrinterCapabilities capabilities;

  PrinterAdapterState _state = PrinterAdapterState.disconnected;
  final _statusCtrl = StreamController<PrinterStatus>.broadcast();

  /// Documentos recebidos por `printDocument`, em ordem.
  final List<PrintDocument> printed = <PrintDocument>[];

  /// Resultado forçado do próximo job (falha injetada pelo teste).
  PrintResult? nextResult;

  /// Se `connect()` deve abrir o canal com sucesso.
  bool connectSucceeds = true;

  /// Número de chamadas a `connect()`.
  int connectCalls = 0;

  /// Adapter fake do transporte/endpoint dados.
  FakePrinterAdapter({PrinterEndpoint? endpoint, PrinterCapabilities? caps})
    : endpoint =
          endpoint ??
          const PrinterEndpoint(
            printerRef: 'prn_fake',
            transport: PrinterTransport.lan,
          ),
      capabilities =
          caps ??
          EscPosPrinterAdapter.defaultCapabilitiesFor(
            (endpoint ??
                    const PrinterEndpoint(
                      printerRef: 'prn_fake',
                      transport: PrinterTransport.lan,
                    ))
                .transport,
          );

  PrinterStatus get _current => PrinterStatus(
    state: _state,
    health: _state == PrinterAdapterState.ready
        ? PrinterHealth.ok
        : PrinterHealth.unknown,
    observedAt: DateTime.now(),
  );

  @override
  Stream<PrinterStatus> get statusStream => Stream.multi((controller) {
    controller.add(_current); // replay do corrente (spec §8)
    final sub = _statusCtrl.stream.listen(
      controller.add,
      onError: controller.addError,
      onDone: controller.close,
    );
    controller.onCancel = sub.cancel;
  });

  @override
  Future<void> connect() async {
    connectCalls++;
    _state = connectSucceeds
        ? PrinterAdapterState.ready
        : PrinterAdapterState.disconnected;
    if (!_statusCtrl.isClosed) _statusCtrl.add(_current);
  }

  @override
  Future<void> disconnect() async {
    _state = PrinterAdapterState.disconnected;
    if (!_statusCtrl.isClosed) _statusCtrl.add(_current);
  }

  @override
  Future<PrinterStatus> queryStatus() async => _current;

  @override
  Future<PrintResult> printDocument(PrintDocument document) async {
    if (document.jobRef.trim().isEmpty) {
      throw ArgumentError.value(document.jobRef, 'jobRef', 'vazio');
    }
    final forced = nextResult;
    nextResult = null;
    if (forced != null) {
      if (forced.ok) {
        printed.add(document);
        _state = PrinterAdapterState.ready;
      } else {
        _state = PrinterAdapterState.fault;
      }
      if (!_statusCtrl.isClosed) _statusCtrl.add(_current);
      return forced;
    }
    if (_state != PrinterAdapterState.ready) {
      return const PrintResult.failure(
        PrinterErrorKind.printerOffline,
        detail: 'adapter fake desconectado',
      );
    }
    _state = PrinterAdapterState.printing;
    printed.add(document);
    _state = PrinterAdapterState.ready;
    if (!_statusCtrl.isClosed) _statusCtrl.add(_current);
    return const PrintResult.ok();
  }

  /// Encerra o stream de status do fake.
  Future<void> dispose() => _statusCtrl.close();
}
