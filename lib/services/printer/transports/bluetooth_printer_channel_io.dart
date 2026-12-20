import 'dart:typed_data';

import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';

import 'bluetooth_printer_channel_common.dart';

export 'bluetooth_printer_channel_common.dart';

/// Implementação real sobre `package:print_bluetooth_thermal`.
///
/// O plugin trata SPP clássico e BLE na mesma superfície (`connect` por MAC) —
/// o perfil escolhido é detalhe de implementação (spec §9-D6). Todas as
/// chamadas degradam graciosamente sem plugin/permissão: link indisponível,
/// nunca crash.
class PluginBluetoothLink implements BluetoothLink {
  /// Link Bluetooth real.
  const PluginBluetoothLink();

  @override
  Future<bool> get isPermissionGranted async {
    try {
      return await PrintBluetoothThermal.isPermissionBluetoothGranted;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> get isEnabled async {
    try {
      return await PrintBluetoothThermal.bluetoothEnabled;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<List<BluetoothDeviceDescriptor>> pairedDevices() async {
    try {
      final paired = await PrintBluetoothThermal.pairedBluetooths;
      return paired
          .map(
            (d) => BluetoothDeviceDescriptor(
              name: d.name,
              macAddress: d.macAdress,
            ),
          )
          .toList();
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<bool> connect(String macAddress) async {
    try {
      return await PrintBluetoothThermal.connect(macPrinterAddress: macAddress);
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> write(Uint8List bytes) async {
    try {
      return await PrintBluetoothThermal.writeBytes(bytes);
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> disconnect() async {
    try {
      return await PrintBluetoothThermal.disconnect;
    } catch (_) {
      return false;
    }
  }
}

/// Registra o link real como padrão do canal (chamado no import nativo).
final bool _registered = () {
  BluetoothChannel.defaultLinkFactory = () => const PluginBluetoothLink();
  return true;
}();

/// Força o registro do link nativo.
bool get bluetoothNativeRegistered => _registered;
