/// `PrinterManager` — ciclo de vida do `PrinterAdapter` ativo do tablet
/// (PRN-01).
///
/// Resolve o `PrinterConfig` do empreendimento corrente na `config` box,
/// constrói o adapter ESC/POS sobre o canal do transporte escolhido e
/// expõe `statusStream`/`adapter` para UX e fila. Sem vínculo o adapter é
/// `NoPrinterAdapter` (fallback gracioso — a operação nunca bloqueia).
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:hive/hive.dart';

import 'escpos_printer_adapter.dart';
import 'fake_printer_adapter.dart';
import 'printer_adapter.dart';
import 'printer_config.dart';
import 'transports/bluetooth_printer_channel.dart';
import 'transports/lan_printer_channel.dart';
import 'transports/lan_probe.dart';
import 'transports/usb_printer_channel.dart';

/// Candidato de pareamento devolvido por [PrinterManager.discover].
class PrinterCandidate {
  /// Endpoint de endereço conhecido (sem `printerRef` — o operador confirma).
  final PrinterTransport transport;
  final String? host;
  final int? port;
  final String? devicePath;
  final String? macAddress;

  /// Rótulo de UX (nome do periférico).
  final String label;

  const PrinterCandidate({
    required this.transport,
    required this.label,
    this.host,
    this.port,
    this.devicePath,
    this.macAddress,
  });

  /// Converte o candidato escolhido em `PrinterConfig` do empreendimento.
  PrinterConfig toConfig({required String printerRef}) => PrinterConfig(
    printerRef: printerRef,
    transport: transport,
    host: host,
    port: port,
    devicePath: devicePath,
    macAddress: macAddress,
    label: label,
  );
}

/// Gerencia o adapter ativo e a descoberta de periféricos.
class PrinterManager extends ChangeNotifier {
  /// `config` box do Hive — vínculos por empreendimento + sessão ativa.
  final Box configBox;
  final BluetoothLink _bluetoothLink;
  final UsbSerialLink _usbLink;
  final LanSocketFactory _lanSocketFactory;

  PrinterAdapter _adapter = NoPrinterAdapter();
  StreamSubscription<PrinterStatus>? _adapterSub;
  StreamSubscription<BoxEvent>? _sessionSub;
  final StreamController<PrinterStatus> _statusCtrl =
      StreamController<PrinterStatus>.broadcast();
  PrinterStatus? _lastStatus;

  /// Manager sobre a `config` box — observa `activeSessionPlaceId` para
  /// trocar o vínculo quando o turno muda de empreendimento.
  PrinterManager({
    required this.configBox,
    BluetoothLink? bluetoothLink,
    UsbSerialLink? usbLink,
    LanSocketFactory? lanSocketFactory,
    PrinterAdapter? adapterOverride,
  }) : _bluetoothLink = bluetoothLink ?? const PluginBluetoothLink(),
       _usbLink = usbLink ?? const PluginUsbSerialLink(),
       _lanSocketFactory = lanSocketFactory ?? _defaultLanFactory {
    if (adapterOverride != null) {
      _adapter = adapterOverride;
    } else {
      _sessionSub = configBox
          .watch(key: 'activeSessionPlaceId')
          .listen((_) => unawaited(rebindFromStore()));
      unawaited(rebindFromStore());
    }
    _listenAdapter();
  }

  // Nativo: Socket.connect via lan_probe_io; web: lança (sem TCP cru) e a
  // descoberta LAN devolve vazio — fallback PDF/tablet.
  static Future<Object> _defaultLanFactory(
    String host,
    int port,
    Duration timeout,
  ) => connectLanSocket(host, port, timeout);

  /// Adapter vigente — `NoPrinterAdapter` enquanto não houver vínculo.
  PrinterAdapter get adapter => _adapter;

  /// `printer_ref` do vínculo atual — `null` em `unpaired`.
  String? get printerRef {
    final ep = _adapter.endpoint;
    return ep.printerRef == 'prn_none' ? null : ep.printerRef;
  }

  /// Stream unificado de status — alimenta UX e heartbeat mediado (spec §6).
  Stream<PrinterStatus> get statusStream => Stream.multi((controller) {
    // Replay do corrente (spec §8): assinante tardio (ex.: PrintQueue
    // criada com adapter já ready) recebe o estado sem esperar transição.
    final last = _lastStatus;
    if (last != null) {
      controller.add(last);
    } else {
      unawaited(
        _adapter.queryStatus().then((s) {
          if (!controller.isClosed && _lastStatus == null) {
            _lastStatus = s;
            controller.add(s);
          }
        }),
      );
    }
    final sub = _statusCtrl.stream.listen(
      controller.add,
      onError: controller.addError,
      onDone: controller.close,
    );
    controller.onCancel = sub.cancel;
  });

  /// Status atual do adapter vigente.
  Future<PrinterStatus> get status => _adapter.queryStatus();

  /// `true` quando o adapter atual está apto a transmitir.
  Future<bool> get isReady async =>
      (await status).state == PrinterAdapterState.ready;

  /// Reconstrói o adapter a partir da config persistida do empreendimento
  /// da sessão ativa (ou `default`). Idempotente.
  Future<void> rebindFromStore({String? placeId}) async {
    final raw = configBox.get('activeSessionPlaceId');
    final effectivePlace = placeId ?? (raw is String ? raw : null);
    await applyConfig(
      PrinterConfigStore.read(configBox, placeId: effectivePlace),
    );
  }

  /// Aplica um vínculo — `null` devolve o tablet a `unpaired` (fallback
  /// gracioso: emissão segue, jobs ficam reimprimíveis).
  Future<void> applyConfig(PrinterConfig? config) async {
    final previous = _adapter;
    _adapterSub?.cancel();
    if (config == null || !config.isAddressable) {
      _adapter = NoPrinterAdapter(
        transport: config?.transport ?? PrinterTransport.lan,
      );
    } else {
      _adapter = _buildAdapter(config);
    }
    _listenAdapter();
    notifyListeners();
    unawaited(_adapter.connect());
    if (previous is EscPosPrinterAdapter) {
      unawaited(previous.dispose());
    }
  }

  void _listenAdapter() {
    final adapter = _adapter;
    _adapterSub = adapter.statusStream.listen((s) {
      if (!identical(_adapter, adapter)) return; // evento de vínculo antigo
      _lastStatus = s;
      if (!_statusCtrl.isClosed) _statusCtrl.add(s);
      notifyListeners();
    });
  }

  PrinterAdapter _buildAdapter(PrinterConfig config) {
    final endpoint = config.endpoint;
    final caps = config.capabilities;
    switch (config.transport) {
      case PrinterTransport.lan:
        return EscPosPrinterAdapter(
          channel: LanChannel(endpoint, socketFactory: _lanSocketFactory),
          capabilities: caps,
        );
      case PrinterTransport.usb:
        return EscPosPrinterAdapter(
          channel: UsbChannel(endpoint, link: _usbLink),
          capabilities: caps,
        );
      case PrinterTransport.bluetooth:
        return EscPosPrinterAdapter(
          channel: BluetoothChannel(endpoint, link: _bluetoothLink),
          capabilities: caps,
        );
    }
  }

  /// Descoberta por transporte (spec §3):
  /// - `lan`: sonda TCP no host informado — devolve o endpoint se abrir;
  /// - `usb`: enumeração de dispositivos do SO;
  /// - `bluetooth`: pareados (Android) ou próximos (iOS) do SO.
  Future<List<PrinterCandidate>> discover({
    required PrinterTransport transport,
    String? host,
    int? port,
  }) async {
    switch (transport) {
      case PrinterTransport.lan:
        if (host == null || host.trim().isEmpty) return const [];
        final p = port ?? 9100;
        try {
          final socket = await _lanSocketFactory(
            host.trim(),
            p,
            const Duration(seconds: 2),
          );
          destroyLanSocket(socket);
          return [
            PrinterCandidate(
              transport: transport,
              host: host.trim(),
              port: p,
              label: 'LAN ${host.trim()}:$p',
            ),
          ];
        } catch (_) {
          return const [];
        }
      case PrinterTransport.usb:
        final devices = await _usbLink.listDevices();
        return devices
            .map(
              (d) => PrinterCandidate(
                transport: transport,
                devicePath: d.devicePath,
                label: d.label,
              ),
            )
            .toList();
      case PrinterTransport.bluetooth:
        if (!await _bluetoothLink.isEnabled ||
            !await _bluetoothLink.isPermissionGranted) {
          return const [];
        }
        final paired = await _bluetoothLink.pairedDevices();
        return paired
            .map(
              (d) => PrinterCandidate(
                transport: transport,
                macAddress: d.macAddress,
                label: d.name.trim().isEmpty ? d.macAddress : d.name,
              ),
            )
            .toList();
    }
  }

  /// Abre o canal manualmente — ação "Conectar" do painel (spec §4).
  Future<void> connect() => _adapter.connect();

  /// Fecha o canal — ação "Desconectar" do painel.
  Future<void> disconnect() => _adapter.disconnect();

  @override
  Future<void> dispose() async {
    await _sessionSub?.cancel();
    await _adapterSub?.cancel();
    final a = _adapter;
    if (a is EscPosPrinterAdapter) {
      unawaited(a.dispose());
    }
    if (a is FakePrinterAdapter) {
      unawaited(a.dispose());
    }
    await _statusCtrl.close();
    super.dispose();
  }
}
