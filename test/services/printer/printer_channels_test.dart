import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/printer/printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_channel.dart';
import 'package:jalapao_monitor/services/printer/transports/bluetooth_printer_channel.dart';
import 'package:jalapao_monitor/services/printer/transports/lan_printer_channel.dart';
import 'package:jalapao_monitor/services/printer/transports/usb_printer_channel.dart';

/// Link USB fake — enumera um dispositivo e grava escritas.
class FakeUsbLink implements UsbSerialLink {
  FakeUsbLink({this.deviceAvailable = true});

  bool deviceAvailable;
  final List<Uint8List> written = [];

  @override
  Future<List<UsbDeviceDescriptor>> listDevices() async => deviceAvailable
      ? const [
          UsbDeviceDescriptor(
            devicePath: '/dev/bus/usb/001/002',
            productName: 'ThermalPrinter',
          ),
        ]
      : const [];

  @override
  Future<UsbSerialHandle?> open(String devicePath) async =>
      deviceAvailable ? _FakeUsbHandle(written) : null;
}

class _FakeUsbHandle implements UsbSerialHandle {
  _FakeUsbHandle(this.written);

  final List<Uint8List> written;
  bool closed = false;

  @override
  Future<void> write(Uint8List bytes) async {
    if (closed) throw StateError('porta fechada');
    written.add(bytes);
  }

  @override
  Stream<Uint8List>? get input => null;

  @override
  Future<void> close() async {
    closed = true;
  }
}

/// Link Bluetooth fake — pareado e conectável sob controle do teste.
class FakeBluetoothLink implements BluetoothLink {
  bool enabled = true;
  bool granted = true;
  bool connectSucceeds = true;
  bool writeSucceeds = true;
  final List<Uint8List> written = [];

  @override
  Future<bool> get isPermissionGranted async => granted;

  @override
  Future<bool> get isEnabled async => enabled;

  @override
  Future<List<BluetoothDeviceDescriptor>> pairedDevices() async => const [
    BluetoothDeviceDescriptor(name: 'IMP-58', macAddress: 'AA:BB:CC:DD:EE:FF'),
  ];

  @override
  Future<bool> connect(String macAddress) async => connectSucceeds;

  @override
  Future<bool> write(Uint8List bytes) async {
    if (!writeSucceeds) return false;
    written.add(bytes);
    return true;
  }

  @override
  Future<bool> disconnect() async => true;
}

void main() {
  group('UsbChannel', () {
    const ep = PrinterEndpoint(
      printerRef: 'prn_usb1',
      transport: PrinterTransport.usb,
      devicePath: '/dev/bus/usb/001/002',
    );

    test('open/write/close sobre link fake', () async {
      final link = FakeUsbLink();
      final ch = UsbChannel(ep, link: link);
      await ch.open();
      expect(ch.isOpen, isTrue);
      await ch.write(Uint8List.fromList([0x01, 0x02]));
      expect(link.written.single, [0x01, 0x02]);
      await ch.close();
      expect(ch.isOpen, isFalse);
    });

    test('dispositivo não enumerado → printerOffline observável', () async {
      final ch = UsbChannel(ep, link: FakeUsbLink(deviceAvailable: false));
      await expectLater(
        ch.open(),
        throwsA(
          isA<PrinterChannelException>().having(
            (e) => e.errorKind,
            'errorKind',
            PrinterErrorKind.printerOffline,
          ),
        ),
      );
    });

    test('endpoint sem devicePath → adapterError', () async {
      const bad = PrinterEndpoint(
        printerRef: 'prn_x',
        transport: PrinterTransport.usb,
      );
      final ch = UsbChannel(bad, link: FakeUsbLink());
      await expectLater(
        ch.open(),
        throwsA(
          isA<PrinterChannelException>().having(
            (e) => e.errorKind,
            'errorKind',
            PrinterErrorKind.adapterError,
          ),
        ),
      );
    });
  });

  group('BluetoothChannel', () {
    const ep = PrinterEndpoint(
      printerRef: 'prn_bt1',
      transport: PrinterTransport.bluetooth,
      macAddress: 'AA:BB:CC:DD:EE:FF',
    );

    test('open/write/close sobre link fake', () async {
      final link = FakeBluetoothLink();
      final ch = BluetoothChannel(ep, link: link);
      await ch.open();
      expect(ch.isOpen, isTrue);
      await ch.write(Uint8List.fromList([0x0A]));
      expect(link.written.single, [0x0A]);
      await ch.close();
    });

    test('BT desligado → printerOffline', () async {
      final ch = BluetoothChannel(
        ep,
        link: FakeBluetoothLink()..enabled = false,
      );
      await expectLater(
        ch.open(),
        throwsA(
          isA<PrinterChannelException>().having(
            (e) => e.errorKind,
            'errorKind',
            PrinterErrorKind.printerOffline,
          ),
        ),
      );
    });

    test('sem permissão → printerOffline', () async {
      final ch = BluetoothChannel(
        ep,
        link: FakeBluetoothLink()..granted = false,
      );
      await expectLater(
        ch.open(),
        throwsA(
          isA<PrinterChannelException>().having(
            (e) => e.errorKind,
            'errorKind',
            PrinterErrorKind.printerOffline,
          ),
        ),
      );
    });

    test('write falho derruba isOpen e reporta printerOffline', () async {
      final link = FakeBluetoothLink();
      final ch = BluetoothChannel(ep, link: link);
      await ch.open();
      link.writeSucceeds = false;
      await expectLater(
        ch.write(Uint8List.fromList([0x01])),
        throwsA(
          isA<PrinterChannelException>().having(
            (e) => e.errorKind,
            'errorKind',
            PrinterErrorKind.printerOffline,
          ),
        ),
      );
      expect(ch.isOpen, isFalse);
    });
  });

  group('LanChannel — loopback real (dart:io)', () {
    test('frame ESC/POS chega íntegro ao socket 9100', () async {
      final server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(server.close);
      final received = <int>[];
      server.listen((socket) {
        socket.listen(received.addAll);
      });

      final ep = PrinterEndpoint(
        printerRef: 'prn_lan1',
        transport: PrinterTransport.lan,
        host: '127.0.0.1',
        port: server.port,
      );
      final ch = LanChannel(ep);
      addTearDown(ch.close);
      await ch.open();
      expect(ch.isOpen, isTrue);

      final frame = Uint8List.fromList([0x1B, 0x40, 0x41, 0x42, 0x0A]);
      await ch.write(frame);
      await Future<void>.delayed(const Duration(milliseconds: 100));
      expect(received, frame);
    });

    test(
      'host sem resposta → printerOffline/timeout, nunca lança cru',
      () async {
        // Porta certamente fechada no loopback.
        const ep = PrinterEndpoint(
          printerRef: 'prn_lan2',
          transport: PrinterTransport.lan,
          host: '127.0.0.1',
          port: 1,
        );
        final ch = LanChannel(
          ep,
          connectTimeout: const Duration(milliseconds: 500),
        );
        await expectLater(
          ch.open(),
          throwsA(
            isA<PrinterChannelException>().having(
              (e) => e.errorKind,
              'errorKind',
              isIn([PrinterErrorKind.printerOffline, PrinterErrorKind.timeout]),
            ),
          ),
        );
      },
    );
  });
}
