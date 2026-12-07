/// Transporte USB — impressora térmica acoplada por USB OTG serial
/// (`docs/contracts/printer-adapter.md` §3).
///
/// O canal fala com um `UsbSerialLink` — fronteira mínima e injetável sobre o
/// plugin `usb_serial` (drivers CDC-ACM/FTDI/CP210x/CH34x/PL2303 vendored).
/// Em testes, um link fake exerce o mesmo contrato sem hardware nem
/// MethodChannel.
library;

import 'dart:typed_data';

import 'package:usb_serial/usb_serial.dart';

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

/// Implementação real sobre `package:usb_serial` (Android).
class PluginUsbSerialLink implements UsbSerialLink {
  /// Link USB real.
  const PluginUsbSerialLink();

  @override
  Future<List<UsbDeviceDescriptor>> listDevices() async {
    try {
      final devices = await UsbSerial.listDevices();
      return devices
          .map(
            (d) => UsbDeviceDescriptor(
              devicePath: d.deviceName,
              productName: d.productName,
              manufacturerName: d.manufacturerName,
            ),
          )
          .toList();
    } catch (_) {
      // Sem plugin/permissão (ex.: não-Android, teste, USB host ausente):
      // enumeração vazia → fallback gracioso, nunca crash.
      return const [];
    }
  }

  @override
  Future<UsbSerialHandle?> open(String devicePath) async {
    try {
      final devices = await UsbSerial.listDevices();
      UsbDevice? target;
      for (final d in devices) {
        if (d.deviceName == devicePath) {
          target = d;
          break;
        }
      }
      if (target == null) return null;
      final port = await target.create();
      if (port == null) return null;
      final opened = await port.open();
      if (!opened) return null;
      await port.setDTR(true);
      await port.setRTS(true);
      await port.setPortParameters(
        115200,
        UsbPort.DATABITS_8,
        UsbPort.STOPBITS_1,
        UsbPort.PARITY_NONE,
      );
      return _PluginUsbHandle(port);
    } catch (_) {
      return null;
    }
  }
}

class _PluginUsbHandle implements UsbSerialHandle {
  final UsbPort _port;

  _PluginUsbHandle(this._port);

  @override
  Future<void> write(Uint8List bytes) => _port.write(bytes);

  @override
  Stream<Uint8List>? get input => _port.inputStream;

  @override
  Future<void> close() async {
    await _port.close();
  }
}

/// Canal USB sobre [UsbSerialLink] — erro classificado em
/// `PrinterChannelException` (sem diagnóstico inventado, spec §5 regra 3).
class UsbChannel implements PrinterChannel {
  @override
  final PrinterEndpoint endpoint;

  final UsbSerialLink _link;
  UsbSerialHandle? _handle;

  /// Canal USB do dispositivo `endpoint.devicePath`.
  UsbChannel(this.endpoint, {UsbSerialLink? link})
    : _link = link ?? const PluginUsbSerialLink();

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
