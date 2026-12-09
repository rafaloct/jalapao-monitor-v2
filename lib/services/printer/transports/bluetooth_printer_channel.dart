/// Transporte Bluetooth — impressora térmica pareada por SPP clássico ou
/// BLE GATT (`docs/contracts/printer-adapter.md` §3 — perfil livre, §9-D6).
///
/// O canal fala com um `BluetoothLink` — fronteira mínima e injetável sobre o
/// plugin `print_bluetooth_thermal` (clássico + LE sem permissão de
/// localização). Em testes, um link fake exerce o mesmo contrato.
library;

import 'dart:typed_data';

import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';

import '../printer_adapter.dart';
import '../printer_channel.dart';

/// Descritor de periférico Bluetooth pareado/descoberto.
class BluetoothDeviceDescriptor {
  /// Nome visível do periférico (rótulo de pareamento do SO).
  final String name;

  /// Endereço MAC do pareamento (`PrinterEndpoint.macAddress`).
  final String macAddress;

  /// Descritor Bluetooth.
  const BluetoothDeviceDescriptor({
    required this.name,
    required this.macAddress,
  });
}

/// Fronteira do transporte Bluetooth — a implementação real usa
/// `print_bluetooth_thermal`; testes injetam um link fake.
abstract class BluetoothLink {
  /// `BLUETOOTH_CONNECT` concedida (Android 12+); plataformas anteriores
  /// reportam `true`.
  Future<bool> get isPermissionGranted;

  /// Adaptador Bluetooth ligado.
  Future<bool> get isEnabled;

  /// Periféricos pareados (Android) ou próximos (iOS) do SO.
  Future<List<BluetoothDeviceDescriptor>> pairedDevices();

  /// Conecta ao `macAddress` pareado — `false` quando inalcançável.
  Future<bool> connect(String macAddress);

  /// Transmite bytes — `false` quando o link caiu.
  Future<bool> write(Uint8List bytes);

  /// Desconecta o link atual.
  Future<bool> disconnect();
}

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

/// Canal Bluetooth sobre [BluetoothLink] — erro classificado em
/// `PrinterChannelException` (spec §5, regra 3).
class BluetoothChannel implements PrinterChannel {
  @override
  final PrinterEndpoint endpoint;

  final BluetoothLink _link;

  /// Canal Bluetooth do pareamento `endpoint.macAddress`.
  BluetoothChannel(this.endpoint, {BluetoothLink? link})
    : _link = link ?? const PluginBluetoothLink();

  @override
  bool get isOpen => _connected;
  bool _connected = false;

  @override
  Future<void> open() async {
    if (_connected) return;
    final mac = endpoint.macAddress;
    if (mac == null || mac.trim().isEmpty) {
      throw const PrinterChannelException(
        PrinterErrorKind.adapterError,
        'endpoint Bluetooth sem macAddress configurado',
      );
    }
    if (!await _link.isEnabled) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'Bluetooth desligado ou indisponível',
      );
    }
    if (!await _link.isPermissionGranted) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'permissão Bluetooth não concedida',
      );
    }
    final ok = await _link.connect(mac);
    if (!ok) {
      throw PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'pareamento $mac inalcançável',
      );
    }
    _connected = true;
  }

  @override
  Future<void> write(Uint8List bytes) async {
    if (!_connected) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'canal Bluetooth fechado',
      );
    }
    final ok = await _link.write(bytes);
    if (!ok) {
      _connected = false;
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'link Bluetooth caiu durante a escrita',
      );
    }
  }

  @override
  Future<PrinterChannelStatus?> probe() async => null;

  @override
  Future<void> close() async {
    _connected = false;
    await _link.disconnect();
  }
}
