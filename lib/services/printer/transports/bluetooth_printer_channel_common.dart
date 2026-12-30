/// Transporte Bluetooth — impressora térmica pareada por SPP clássico ou
/// BLE GATT (`docs/contracts/printer-adapter.md` §3 — perfil livre, §9-D6).
///
/// O canal fala com um `BluetoothLink` — fronteira mínima e injetável sobre o
/// plugin `print_bluetooth_thermal` (clássico + LE sem permissão de
/// localização). Em testes, um link fake exerce o mesmo contrato.
library;

import 'dart:typed_data';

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

/// Canal Bluetooth sobre [BluetoothLink] — erro classificado em
/// `PrinterChannelException` (spec §5, regra 3).
class BluetoothChannel implements PrinterChannel {
  // Link padrão injetado pela plataforma (plugin nativo × indisponível web).
  static BluetoothLink Function() defaultLinkFactory = () =>
      const UnavailableBluetoothLink();

  @override
  final PrinterEndpoint endpoint;

  final BluetoothLink _link;

  /// Canal Bluetooth do pareamento `endpoint.macAddress`.
  BluetoothChannel(this.endpoint, {BluetoothLink? link})
    : _link = link ?? defaultLinkFactory();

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

/// Link sem hardware (navegador): Bluetooth clássico SPP não existe na web;
/// Web Bluetooth é BLE com gesto do usuário e não fala com a maioria das
/// térmicas SPP. O canal classifica como impressora offline e a fila
/// durável segura o comprovante (fallback PDF/tablet).
class UnavailableBluetoothLink implements BluetoothLink {
  const UnavailableBluetoothLink();
  @override
  Future<bool> get isPermissionGranted async => false;
  @override
  Future<bool> get isEnabled async => false;
  @override
  Future<List<BluetoothDeviceDescriptor>> pairedDevices() async => const [];
  @override
  Future<bool> connect(String macAddress) async => false;
  @override
  Future<bool> write(Uint8List bytes) async => false;
  @override
  Future<bool> disconnect() async => true;
}
