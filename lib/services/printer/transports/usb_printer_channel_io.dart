import 'dart:typed_data';

import 'package:usb_serial/usb_serial.dart';

import 'usb_printer_channel_common.dart';

export 'usb_printer_channel_common.dart';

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

final bool _registered = () {
  UsbChannel.defaultLinkFactory = () => const PluginUsbSerialLink();
  return true;
}();

bool get usbNativeRegistered => _registered;
