import 'dart:typed_data';

import '../printer_adapter.dart';
import '../printer_channel.dart';

/// Fábrica de socket — só existe no nativo; no web o tipo é opaco para a
/// API compartilhada compilar sem `dart:io`.
typedef LanSocketFactory = Future<Object> Function(
  String host,
  int port,
  Duration timeout,
);

/// Canal LAN no navegador: TCP cru (porta 9100) não existe na web — sem
/// socket, sem descoberta mDNS. `open` classifica impressora offline e a
/// fila durável segura o comprovante; fallback é PDF/`printing` ou o
/// tablet com a térmica. Um agente local (bridge) é trabalho futuro.
class LanChannel implements PrinterChannel {
  @override
  final PrinterEndpoint endpoint;

  final Duration connectTimeout;
  final Duration probeTimeout;

  LanChannel(
    this.endpoint, {
    LanSocketFactory? socketFactory,
    this.connectTimeout = const Duration(seconds: 4),
    this.probeTimeout = const Duration(seconds: 2),
  });

  @override
  bool get isOpen => false;

  @override
  Future<void> open() async {
    throw const PrinterChannelException(
      PrinterErrorKind.printerOffline,
      'impressora de rede (TCP 9100) indisponível no navegador — '
      'use o tablet ou o PDF do comprovante',
    );
  }

  @override
  Future<void> write(Uint8List bytes) async {
    throw const PrinterChannelException(
      PrinterErrorKind.printerOffline,
      'canal LAN indisponível no navegador',
    );
  }

  @override
  Future<PrinterChannelStatus?> probe() async => null;

  @override
  Future<void> close() async {}
}
