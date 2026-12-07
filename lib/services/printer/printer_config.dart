/// `PrinterConfig` — vínculo de impressora **por empreendimento** (PRN-01).
///
/// Configuração **local** do tablet (spec §3, regra 1): campos de endereço
/// (`host`/`port`, `devicePath`, `macAddress`) nunca trafegam na API. A
/// persistência é JSON na `config` box do Hive sob a chave
/// `printerConfig:<placeId>` — o empreendimento é o `place` operado.
library;

import 'dart:convert';

import 'package:hive/hive.dart';

import 'printer_adapter.dart';

/// Vínculo declarado pelo operador no painel de configuração.
class PrinterConfig {
  /// `printer_ref` (`prn_*`) — vínculo lógico que vai nos jobs.
  final String printerRef;

  /// Transporte do canal.
  final PrinterTransport transport;

  /// LAN: host/IP do atrativo.
  final String? host;

  /// LAN: porta TCP (9100 no perfil de referência).
  final int? port;

  /// USB: `deviceName` enumerado pelo SO.
  final String? devicePath;

  /// Bluetooth: MAC do pareamento.
  final String? macAddress;

  /// Rótulo de UX (nome do periférico no pareamento/enumeração).
  final String? label;

  /// Largura útil de papel em mm (58/80).
  final int paperWidthMm;

  /// Dispositivo renderiza QR a partir de `qrPayload`.
  final bool supportsQr;

  /// Corte automático disponível.
  final bool hasCutter;

  /// `queryStatus()` devolve dado real do dispositivo.
  final bool canQueryStatus;

  const PrinterConfig({
    required this.printerRef,
    required this.transport,
    this.host,
    this.port,
    this.devicePath,
    this.macAddress,
    this.label,
    this.paperWidthMm = 80,
    this.supportsQr = true,
    this.hasCutter = true,
    this.canQueryStatus = false,
  });

  /// Endpoint físico deste vínculo — só campos do transporte escolhido.
  PrinterEndpoint get endpoint => PrinterEndpoint(
    printerRef: printerRef,
    transport: transport,
    host: transport == PrinterTransport.lan ? host : null,
    port: transport == PrinterTransport.lan ? port : null,
    devicePath: transport == PrinterTransport.usb ? devicePath : null,
    macAddress: transport == PrinterTransport.bluetooth ? macAddress : null,
  );

  /// Capacidades declaradas do par transporte+dispositivo.
  PrinterCapabilities get capabilities => PrinterCapabilities(
    transport: transport,
    canDiscover: transport != PrinterTransport.lan,
    canQueryStatus: canQueryStatus,
    supportsQr: supportsQr,
    hasCutter: hasCutter,
    paperWidthMm: paperWidthMm,
  );

  /// Se o vínculo tem o mínimo de endereço para abrir canal.
  bool get isAddressable {
    switch (transport) {
      case PrinterTransport.lan:
        return host != null && host!.trim().isNotEmpty;
      case PrinterTransport.usb:
        return devicePath != null && devicePath!.trim().isNotEmpty;
      case PrinterTransport.bluetooth:
        return macAddress != null && macAddress!.trim().isNotEmpty;
    }
  }

  Map<String, dynamic> toJson() => {
    'printerRef': printerRef,
    'transport': transport.name,
    if (host != null) 'host': host,
    if (port != null) 'port': port,
    if (devicePath != null) 'devicePath': devicePath,
    if (macAddress != null) 'macAddress': macAddress,
    if (label != null) 'label': label,
    'paperWidthMm': paperWidthMm,
    'supportsQr': supportsQr,
    'hasCutter': hasCutter,
    'canQueryStatus': canQueryStatus,
  };

  /// Parse tolerante — config inválida/ausente devolve `null` (o tablet cai
  /// no fallback `unpaired`, nunca crash).
  static PrinterConfig? fromJson(Map<String, dynamic> json) {
    final printerRef = json['printerRef'];
    final transportName = json['transport'];
    if (printerRef is! String ||
        printerRef.isEmpty ||
        transportName is! String) {
      return null;
    }
    PrinterTransport? transport;
    for (final t in PrinterTransport.values) {
      if (t.name == transportName) {
        transport = t;
        break;
      }
    }
    if (transport == null) return null;
    return PrinterConfig(
      printerRef: printerRef,
      transport: transport,
      host: json['host'] as String?,
      port: (json['port'] as num?)?.toInt(),
      devicePath: json['devicePath'] as String?,
      macAddress: json['macAddress'] as String?,
      label: json['label'] as String?,
      paperWidthMm: (json['paperWidthMm'] as num?)?.toInt() ?? 80,
      supportsQr: json['supportsQr'] as bool? ?? true,
      hasCutter: json['hasCutter'] as bool? ?? true,
      canQueryStatus: json['canQueryStatus'] as bool? ?? false,
    );
  }
}

/// Persistência do vínculo na `config` box — chave por empreendimento.
class PrinterConfigStore {
  PrinterConfigStore._();

  static const String _prefix = 'printerConfig:';

  /// Chave da config de um empreendimento (`placeId`) — `default` quando a
  /// sessão ainda não escolheu local.
  static String keyFor(String? placeId) =>
      '$_prefix${placeId == null || placeId.isEmpty ? 'default' : placeId}';

  /// Lê o vínculo do empreendimento — `null` quando não pareado.
  static PrinterConfig? read(Box configBox, {String? placeId}) {
    final raw = configBox.get(keyFor(placeId));
    if (raw is! String || raw.isEmpty) return null;
    try {
      return PrinterConfig.fromJson(
        Map<String, dynamic>.from(jsonDecode(raw) as Map),
      );
    } catch (_) {
      return null;
    }
  }

  /// Grava o vínculo do empreendimento.
  static Future<void> write(
    Box configBox,
    PrinterConfig config, {
    String? placeId,
  }) => configBox.put(keyFor(placeId), jsonEncode(config.toJson()));

  /// Desvincula a impressora do empreendimento (volta a `unpaired`).
  static Future<void> clear(Box configBox, {String? placeId}) =>
      configBox.delete(keyFor(placeId));
}
