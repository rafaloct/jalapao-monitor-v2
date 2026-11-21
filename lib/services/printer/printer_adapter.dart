/// Stub de tipos da spec `docs/contracts/printer-adapter.md` (issue #87).
///
/// Contrato da interface `PrinterAdapter` — sem driver, SDK de impressora
/// ou I/O real. Implementações por transporte são tarefa futura.
library;

import 'dart:async';
import 'dart:typed_data';

/// Transporte físico do canal entre o tablet e a impressora térmica
/// (spec §3).
enum PrinterTransport {
  /// Rede local — socket TCP (perfil de referência: porta 9100).
  lan,

  /// USB — dispositivo acoplado ao tablet (OTG/acessório).
  usb,

  /// Bluetooth — SPP clássico ou GATT/BLE (perfil livre, spec §9-D6).
  bluetooth,
}

/// Estado do ciclo de conexão do adapter (spec §4).
enum PrinterAdapterState {
  /// Tablet sem `printer_ref` vinculado.
  unpaired,

  /// Vínculo conhecido, canal fechado.
  disconnected,

  /// Canal em estabelecimento.
  connecting,

  /// Canal aberto, apto a receber job.
  ready,

  /// Job em transmissão/execução.
  printing,

  /// Falha que impede operação até ação corretiva ou retry.
  fault,
}

/// Classe de erro de impressão — espelho 1:1 de `print_job.error_kind`
/// (`docs/contracts/payment-print-events.md` §3; spec §5).
enum PrinterErrorKind {
  /// Papel travado (sensor do dispositivo).
  paperJam,

  /// Fim de papel (sensor do dispositivo).
  paperOut,

  /// Periférico inalcançável no transporte (BT fora, LAN sem resposta,
  /// USB removido).
  printerOffline,

  /// Job excedeu o deadline de transmissão/execução.
  timeout,

  /// Falha de transporte não classificável nas demais classes.
  adapterError,
}

/// Saúde percebida do periférico para o heartbeat mediado do tablet —
/// enum de `peripherals[].status` (`docs/contracts/device-heartbeat.md`
/// §3.1.1; spec §6).
enum PrinterHealth {
  /// Operacional sem ressalva.
  ok,

  /// Operacional com aviso (ex.: papel acabando, link instável).
  degraded,

  /// Sem alcançabilidade no transporte.
  unreachable,

  /// Sem dado — não pareada ou transporte sem leitura de status.
  unknown,
}

/// Capacidades declaradas do par transporte+dispositivo (spec §3).
class PrinterCapabilities {
  /// Transporte ao qual as capacidades se aplicam.
  final PrinterTransport transport;

  /// Se o transporte enumera periféricos (spec §3).
  final bool canDiscover;

  /// Se `queryStatus()` devolve dado real do dispositivo (spec §3, §5
  /// regra 3).
  final bool canQueryStatus;

  /// Se o dispositivo renderiza QR a partir de `PrintDocument.qrPayload`.
  final bool supportsQr;

  /// Se há corte automático de papel.
  final bool hasCutter;

  /// Largura útil de impressão em milímetros (58/80 típico).
  final int paperWidthMm;

  /// Capacidades declaradas — nunca presumidas (spec §3).
  const PrinterCapabilities({
    required this.transport,
    required this.canDiscover,
    required this.canQueryStatus,
    required this.supportsQr,
    required this.hasCutter,
    required this.paperWidthMm,
  });
}

/// Endereço físico do periférico — configuração **local** do tablet;
/// campos de endereço nunca trafegam na API (spec §3, regra 1).
class PrinterEndpoint {
  /// `printer_ref` (`prn_*`) — vínculo lógico declarado nos jobs.
  final String printerRef;

  /// Transporte do canal.
  final PrinterTransport transport;

  /// LAN: host/IP do atrativo.
  final String? host;

  /// LAN: porta TCP (9100 no perfil ESC/POS de referência).
  final int? port;

  /// USB: identificador do dispositivo acoplado.
  final String? devicePath;

  /// Bluetooth: endereço MAC do pareamento.
  final String? macAddress;

  /// Apenas os campos do `transport` escolhido são preenchidos.
  const PrinterEndpoint({
    required this.printerRef,
    required this.transport,
    this.host,
    this.port,
    this.devicePath,
    this.macAddress,
  });
}

/// Documento já renderizado, agnóstico de domínio (spec §2): o adapter
/// recebe bytes prontos e não conhece senha, recibo ou pagamento.
class PrintDocument {
  /// `print_ref` (`prj_*`) do job lógico de origem — correlação com o
  /// `print_job` do servidor.
  final String jobRef;

  /// Bytes do documento no perfil de renderização negociado com a camada
  /// documental (tipografia/QR/corte ficam fora do adapter).
  final Uint8List payload;

  /// Payload opaco do QR de conferência (ex.: `JMV2-RCP1:<verify_code>`,
  /// `docs/contracts/receipt.md` §5); ignorado quando
  /// `PrinterCapabilities.supportsQr` é `false`.
  final String? qrPayload;

  /// Corte de papel ao final — honrado quando `hasCutter`.
  final bool cut;

  /// Documento pronto para transmissão.
  const PrintDocument({
    required this.jobRef,
    required this.payload,
    this.qrPayload,
    this.cut = true,
  });
}

/// Resultado terminal único de `printDocument` (spec §1: o job é a
/// unidade de resultado; retries internos não geram resultado
/// intermediário).
class PrintResult {
  /// `true` quando a impressão terminou com sucesso.
  final bool ok;

  /// Classe do erro quando `ok` é `false` — sempre o observável, nunca o
  /// presumido (spec §5, regra 3).
  final PrinterErrorKind? errorKind;

  /// Detalhe técnico curto (≤120 chars), sempre sem PII (spec §5, regra 1).
  final String? detail;

  /// Impressão concluída.
  const PrintResult.ok() : ok = true, errorKind = null, detail = null;

  /// Falha terminal do job — vira `print.fail` no domínio.
  const PrintResult.failure(this.errorKind, {this.detail}) : ok = false;
}

/// Status instantâneo observável do adapter (spec §4/§6).
class PrinterStatus {
  /// Estado do ciclo de conexão.
  final PrinterAdapterState state;

  /// Saúde reportável em `peripherals[]` do heartbeat mediado.
  final PrinterHealth health;

  /// Detalhe técnico curto, sem PII.
  final String? detail;

  /// Instante da observação.
  final DateTime observedAt;

  /// Status observado.
  const PrinterStatus({
    required this.state,
    required this.health,
    this.detail,
    required this.observedAt,
  });
}

/// Adapter de impressão térmica — saída **unidirecional**, sem credencial
/// própria (THREAT_MODEL §3.4-E). Cada instância gerencia um
/// [PrinterEndpoint]; o domínio entrega [PrintDocument] e recebe um
/// [PrintResult] terminal por job.
abstract class PrinterAdapter {
  /// Endpoint físico gerenciado por esta instância.
  PrinterEndpoint get endpoint;

  /// Capacidades do transporte/dispositivo — fonte da verdade para o que a
  /// UX pode prometer.
  PrinterCapabilities get capabilities;

  /// Status corrente + transições — alimenta UX e o `peripherals[]` do
  /// heartbeat. Emite o status vigente na assinatura.
  Stream<PrinterStatus> get statusStream;

  /// Abre o canal com [endpoint]. Idempotente sobre `ready`/`printing`;
  /// reconexão automática é permitida quando o transporte suporta.
  Future<void> connect();

  /// Fecha o canal a partir de qualquer estado; job em voo resolve
  /// `PrintResult.failure(PrinterErrorKind.printerOffline)`.
  Future<void> disconnect();

  /// Sonda o dispositivo. Quando `capabilities.canQueryStatus` é `false`,
  /// resolve status com `health == PrinterHealth.unknown` (spec §5,
  /// regra 3).
  Future<PrinterStatus> queryStatus();

  /// Envia [document] já renderizado. Nunca lança por falha de impressão —
  /// resolve `PrintResult.failure` com o `errorKind` observável. Erros de
  /// programação (estado inválido, documento malformado) lançam
  /// [StateError]/[ArgumentError].
  Future<PrintResult> printDocument(PrintDocument document);
}
