/// Transporte USB — impressora térmica acoplada por USB OTG serial
/// (`docs/contracts/printer-adapter.md` §3).
///
/// O canal fala com um `UsbSerialLink` — fronteira mínima e injetável sobre o
/// plugin `usb_serial` (drivers CDC-ACM/FTDI/CP210x/CH34x/PL2303 vendored).
/// Em testes, um link fake exerce o mesmo contrato sem hardware nem
/// MethodChannel.
library;

import 'dart:typed_data';

import '../printer_adapter.dart';
import '../printer_channel.dart';

/// Descritor de dispositivo USB enumerado pelo SO.
class UsbDeviceDescriptor {
  /// Identificador do dispositivo acoplado (`PrinterEndpoint.devicePath`).
  final String devicePath;

  /// Nome do produto reportado pelo dispositivo (quando disponível).
  final String? productName;

  /// Fabricante reportado pelo dispositivo (quando disponível).
  final String? manufacturerName;

  /// Descritor enumerado pelo SO.
  const UsbDeviceDescriptor({
    required this.devicePath,
    this.productName,
    this.manufacturerName,
  });

  /// Rótulo curto para UX (sem expor VID/PID como identidade do papel).
  String get label => [
    productName,
    manufacturerName,
    devicePath,
  ].whereType<String>().where((s) => s.trim().isNotEmpty).first;
}

/// Handle de porta serial aberta — escrita unidirecional + leitura
/// opcional para sondas de status.
abstract class UsbSerialHandle {
  /// Transmite bytes ao dispositivo.
  Future<void> write(Uint8List bytes);

  /// Leitura do dispositivo (status ESC/POS), quando disponível.
  Stream<Uint8List>? get input;

  /// Fecha a porta.
  Future<void> close();
}

/// Fronteira do transporte USB — a implementação real usa `usb_serial`;
/// testes injetam um link fake.
abstract class UsbSerialLink {
  /// Enumera dispositivos USB OTG serial visíveis ao SO.
  Future<List<UsbDeviceDescriptor>> listDevices();

  /// Abre a porta do dispositivo [devicePath]. `null` quando o dispositivo
  /// não está mais enumerado (removido/OTG solto).
  Future<UsbSerialHandle?> open(String devicePath);
}

/// Canal USB sobre [UsbSerialLink] — erro classificado em
/// `PrinterChannelException` (sem diagnóstico inventado, spec §5 regra 3).
class UsbChannel implements PrinterChannel {
  static UsbSerialLink Function() defaultLinkFactory = () =>
      const UnavailableUsbSerialLink();

  @override
  final PrinterEndpoint endpoint;

  final UsbSerialLink _link;
  UsbSerialHandle? _handle;

  /// Canal USB do dispositivo `endpoint.devicePath`.
  UsbChannel(this.endpoint, {UsbSerialLink? link})
    : _link = link ?? defaultLinkFactory();

  @override
  bool get isOpen => _handle != null;

  @override
  Future<void> open() async {
    if (isOpen) return;
    final devicePath = endpoint.devicePath;
    if (devicePath == null || devicePath.trim().isEmpty) {
      throw const PrinterChannelException(
        PrinterErrorKind.adapterError,
        'endpoint USB sem devicePath configurado',
      );
    }
    try {
      _handle = await _link.open(devicePath);
    } catch (e) {
      throw PrinterChannelException(
        PrinterErrorKind.adapterError,
        'falha ao abrir USB: $e',
      );
    }
    if (_handle == null) {
      throw PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'dispositivo USB $devicePath não enumerado',
      );
    }
  }

  @override
  Future<void> write(Uint8List bytes) async {
    final handle = _handle;
    if (handle == null) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'canal USB fechado',
      );
    }
    try {
      await handle.write(bytes);
    } catch (e) {
      throw PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'falha de escrita USB: $e',
      );
    }
  }

  @override
  Future<PrinterChannelStatus?> probe() async => null;

  @override
  Future<void> close() async {
    final handle = _handle;
    _handle = null;
    if (handle != null) {
      try {
        await handle.close();
      } catch (_) {}
    }
  }
}

/// Link sem hardware (navegador): `usb_serial` é Android-only. WebUSB exige
/// gesto/origem segura e driver compatível — fora desta fatia; a fila
/// durável segura o comprovante (fallback PDF/tablet).
class UnavailableUsbSerialLink implements UsbSerialLink {
  const UnavailableUsbSerialLink();
  @override
  Future<List<UsbDeviceDescriptor>> listDevices() async => const [];
  @override
  Future<UsbSerialHandle?> open(String devicePath) async => null;
}
