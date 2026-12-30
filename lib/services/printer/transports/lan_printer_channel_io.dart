/// Transporte LAN — socket TCP direto (perfil ESC/POS de referência: porta
/// 9100, `docs/contracts/printer-adapter.md` §3).
///
/// Implementação real em `dart:io`: a maioria das impressoras térmicas de
/// rede expõe o conector RAW 9100, agnóstico de marca. A leitura de status usa
/// o comando ESC/POS `DLE DC4 4` (real-time paper status) quando
/// `canQueryStatus=true`.
library;

import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import '../printer_adapter.dart';
import '../printer_channel.dart';

/// Fábrica de socket — injetável para testes (loopback/fake) e para isolar o
/// canal de `dart:io` em plataformas sem rede direta.
typedef LanSocketFactory = Future<Object> Function(
  String host,
  int port,
  Duration timeout,
);

/// Resultado da sonda `DLE DC4 4` — byte de status de papel do ESC/POS.
class LanChannel implements PrinterChannel {
  /// Comando ESC/POS `DLE DC4 n=4` — transmite o status de papel em tempo
  /// real (1 byte): bits 2–3 = papel presente/ausente, bits 5–6 = near-end.
  static const List<int> _dleDc4PaperStatus = [0x10, 0x04, 0x04];

  @override
  final PrinterEndpoint endpoint;

  /// Timeout de abertura do socket.
  final Duration connectTimeout;

  /// Timeout da sonda de status.
  final Duration probeTimeout;

  final LanSocketFactory _socketFactory;

  Socket? _socket;
  StreamSubscription<Uint8List>? _sub;
  final List<int> _rx = <int>[];
  Completer<int>? _probeWaiter;

  /// Canal LAN sobre `endpoint.host`:`endpoint.port` (default 9100).
  LanChannel(
    this.endpoint, {
    LanSocketFactory? socketFactory,
    this.connectTimeout = const Duration(seconds: 4),
    this.probeTimeout = const Duration(seconds: 2),
  }) : _socketFactory = socketFactory ?? _defaultSocketFactory;

  static Future<Object> _defaultSocketFactory(
    String host,
    int port,
    Duration timeout,
  ) => Socket.connect(host, port, timeout: timeout);

  @override
  bool get isOpen => _socket != null;

  String get _address => '${endpoint.host ?? '?'}:${endpoint.port ?? 9100}';

  @override
  Future<void> open() async {
    if (isOpen) return;
    final host = endpoint.host;
    if (host == null || host.trim().isEmpty) {
      throw const PrinterChannelException(
        PrinterErrorKind.adapterError,
        'endpoint LAN sem host configurado',
      );
    }
    final port = endpoint.port ?? 9100;
    try {
      _socket =
          await _socketFactory(host.trim(), port, connectTimeout) as Socket;
    } on TimeoutException {
      throw PrinterChannelException(
        PrinterErrorKind.timeout,
        'conexão LAN $_address sem resposta',
      );
    } on SocketException catch (e) {
      throw PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'LAN $_address inalcançável: ${e.message}',
      );
    } catch (e) {
      throw PrinterChannelException(
        PrinterErrorKind.adapterError,
        'falha ao abrir LAN $_address: $e',
      );
    }
    _sub = _socket!.listen(
      (data) {
        final waiter = _probeWaiter;
        if (waiter != null && !waiter.isCompleted && data.isNotEmpty) {
          waiter.complete(data.first);
        } else {
          _rx.addAll(data);
        }
      },
      onDone: () => _socket = null,
      onError: (_) {},
      cancelOnError: true,
    );
  }

  @override
  Future<void> write(Uint8List bytes) async {
    final socket = _socket;
    if (socket == null) {
      throw const PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'canal LAN fechado',
      );
    }
    try {
      socket.add(bytes);
      await socket.flush();
    } on TimeoutException {
      throw const PrinterChannelException(
        PrinterErrorKind.timeout,
        'transmissão LAN excedeu o tempo',
      );
    } catch (e) {
      throw PrinterChannelException(
        PrinterErrorKind.printerOffline,
        'falha de escrita LAN: $e',
      );
    }
  }

  @override
  Future<PrinterChannelStatus?> probe() async {
    final socket = _socket;
    if (socket == null) return null;
    _rx.clear();
    _probeWaiter = Completer<int>();
    try {
      socket.add(Uint8List.fromList(_dleDc4PaperStatus));
      await socket.flush();
      final status = await _probeWaiter!.future.timeout(probeTimeout);
      // ASB de papel (ESC/POS): bits 2–3 ligados = fim de papel; bits 5–6
      // ligados = papel acabando. Mapeamento genérico do perfil — a UX nunca
      // inventa diagnóstico além do byte observado (spec §5, regra 3).
      return PrinterChannelStatus(
        paperOut: status & 0x0C == 0x0C,
        paperNearEnd: status & 0x60 == 0x60,
        detail: 'asb=0x${status.toRadixString(16).padLeft(2, '0')}',
      );
    } on TimeoutException {
      return null; // dispositivo não respondeu — sem leitura real
    } catch (_) {
      return null;
    } finally {
      _probeWaiter = null;
    }
  }

  @override
  Future<void> close() async {
    _probeWaiter = null;
    await _sub?.cancel();
    _sub = null;
    final socket = _socket;
    _socket = null;
    if (socket != null) {
      try {
        socket.destroy();
      } catch (_) {}
    }
  }
}
