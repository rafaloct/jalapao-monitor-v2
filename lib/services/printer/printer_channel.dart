/// Canal físico de bytes entre o tablet e a impressora térmica (PRN-01).
///
/// Camada imediatamente abaixo do `EscPosPrinterAdapter`: o canal sabe abrir,
/// escrever e fechar o transporte (`lan`/`usb`/`bluetooth`) — sem entender de
/// documento, job ou domínio. A falha de transporte é traduzida aqui para
/// `PrinterErrorKind` (espelho 1:1 de `print_job.error_kind`, spec §5).
library;

import 'dart:typed_data';

import 'printer_adapter.dart';

/// Falha de transporte classificada — o adapter reporta exatamente este
/// `errorKind` no `PrintResult` (spec §5, regra 3: só o observável).
class PrinterChannelException implements Exception {
  /// Classe do erro observável no transporte.
  final PrinterErrorKind errorKind;

  /// Detalhe técnico curto (≤120 chars), sempre sem PII (spec §5, regra 1).
  final String detail;

  const PrinterChannelException(this.errorKind, this.detail);

  @override
  String toString() => 'PrinterChannelException($errorKind): $detail';
}

/// Leitura física do periférico quando o transporte expõe status real
/// (`canQueryStatus=true`) — ex.: status ESC/POS `DLE DC4` na LAN/USB.
class PrinterChannelStatus {
  /// Sensor de fim de papel.
  final bool paperOut;

  /// Sensor de papel travado/tampa aberta.
  final bool paperJam;

  /// Sensor de papel acabando (near-end) — rebaixa para `degraded`.
  final bool paperNearEnd;

  /// Detalhe técnico curto, sem PII.
  final String? detail;

  /// Status observado do dispositivo.
  const PrinterChannelStatus({
    this.paperOut = false,
    this.paperJam = false,
    this.paperNearEnd = false,
    this.detail,
  });
}

/// Byte-channel de um transporte de impressão.
///
/// Contrato mínimo e unidirecional (THREAT_MODEL §3.4-E): `write` envia bytes
/// ao periférico; `probe` é telemetria somente-leitura — nunca canal de
/// comando ao tablet/backend.
abstract class PrinterChannel {
  /// Endpoint físico servido por este canal.
  PrinterEndpoint get endpoint;

  /// Canal aberto e apto a transmitir.
  bool get isOpen;

  /// Abre o canal com [endpoint]. Falhas de transporte lançam
  /// [PrinterChannelException] (`printerOffline`/`timeout`/`adapterError`).
  Future<void> open();

  /// Transmite [bytes] já renderizados. Falha de transporte lança
  /// [PrinterChannelException].
  Future<void> write(Uint8List bytes);

  /// Sonda o dispositivo. `null` quando o transporte não tem leitura real
  /// (`canQueryStatus=false`) — o chamador trata como `health=unknown`.
  Future<PrinterChannelStatus?> probe();

  /// Fecha o canal. Idempotente.
  Future<void> close();
}
