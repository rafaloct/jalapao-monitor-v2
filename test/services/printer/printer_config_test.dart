import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/services/printer/fake_printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_adapter.dart';
import 'package:jalapao_monitor/services/printer/printer_config.dart';
import 'package:jalapao_monitor/services/printer/printer_manager.dart';

void main() {
  late Directory tempDir;
  late Box configBox;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('jalapao_prncfg_');
    Hive.init(tempDir.path);
    configBox = await Hive.openBox('config_prncfg_test');
  });

  tearDown(() async {
    await configBox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  group('PrinterConfig — serialização e vínculo', () {
    test('toJson/fromJson roundtrip preserva endereço e capacidades', () {
      const c = PrinterConfig(
        printerRef: 'prn_a1',
        transport: PrinterTransport.bluetooth,
        macAddress: 'AA:BB:CC:DD:EE:FF',
        label: 'IMP-58',
        paperWidthMm: 58,
        supportsQr: false,
        hasCutter: true,
        canQueryStatus: false,
      );
      final back = PrinterConfig.fromJson(c.toJson())!;
      expect(back.printerRef, 'prn_a1');
      expect(back.transport, PrinterTransport.bluetooth);
      expect(back.macAddress, 'AA:BB:CC:DD:EE:FF');
      expect(back.paperWidthMm, 58);
      expect(back.supportsQr, isFalse);
      expect(back.isAddressable, isTrue);
      expect(back.endpoint.macAddress, 'AA:BB:CC:DD:EE:FF');
      expect(back.endpoint.host, isNull); // só o campo do transporte
    });

    test('fromJson tolera lixo/ausência → null (fallback unpaired)', () {
      expect(PrinterConfig.fromJson(const {}), isNull);
      expect(
        PrinterConfig.fromJson(const {'printerRef': 'x', 'transport': 'zzz'}),
        isNull,
      );
      expect(PrinterConfigStore.read(configBox), isNull);
    });

    test('isAddressable exige o endereço do transporte escolhido', () {
      const noHost = PrinterConfig(
        printerRef: 'p',
        transport: PrinterTransport.lan,
      );
      expect(noHost.isAddressable, isFalse);
      const noMac = PrinterConfig(
        printerRef: 'p',
        transport: PrinterTransport.bluetooth,
      );
      expect(noMac.isAddressable, isFalse);
      const ok = PrinterConfig(
        printerRef: 'p',
        transport: PrinterTransport.lan,
        host: '10.0.0.9',
      );
      expect(ok.isAddressable, isTrue);
    });

    test(
      'store lê/grava/limpa por placeId (escopo por empreendimento)',
      () async {
        const c = PrinterConfig(
          printerRef: 'prn_e1',
          transport: PrinterTransport.lan,
          host: '192.168.1.60',
          port: 9100,
        );
        await PrinterConfigStore.write(configBox, c, placeId: 'placeA');
        // Outro empreendimento não vê o vínculo.
        expect(PrinterConfigStore.read(configBox, placeId: 'placeB'), isNull);
        final read = PrinterConfigStore.read(configBox, placeId: 'placeA')!;
        expect(read.host, '192.168.1.60');
        await PrinterConfigStore.clear(configBox, placeId: 'placeA');
        expect(PrinterConfigStore.read(configBox, placeId: 'placeA'), isNull);
      },
    );
  });

  group('PrinterManager — vínculo e fallback', () {
    test('sem config → NoPrinterAdapter (unpaired), printerRef nulo', () async {
      final m = PrinterManager(configBox: configBox);
      addTearDown(() async => m.dispose());
      await Future<void>.delayed(Duration.zero); // deixa o rebind assíncrono
      expect(m.adapter, isA<NoPrinterAdapter>());
      expect(m.printerRef, isNull);
      expect(await m.isReady, isFalse);
    });

    test(
      'config persistida → adapter do transporte certo e printerRef',
      () async {
        const c = PrinterConfig(
          printerRef: 'prn_lan1',
          transport: PrinterTransport.lan,
          host: '127.0.0.1',
          port: 1, // nada escuta — connect falha graciosamente
        );
        await PrinterConfigStore.write(configBox, c);
        final m = PrinterManager(configBox: configBox);
        addTearDown(() async => m.dispose());
        await m.rebindFromStore();
        expect(m.adapter.endpoint.printerRef, 'prn_lan1');
        expect(m.adapter.endpoint.transport, PrinterTransport.lan);
        expect(m.printerRef, 'prn_lan1');
        // Connect falhou (porta fechada) mas o adapter existe — sem crash.
        final s = await m.status;
        expect(
          s.state,
          isIn([
            PrinterAdapterState.disconnected,
            PrinterAdapterState.connecting,
          ]),
        );
      },
    );

    test('applyConfig(null) devolve a unpaired', () async {
      final m = PrinterManager(configBox: configBox);
      addTearDown(() async => m.dispose());
      await m.applyConfig(
        const PrinterConfig(
          printerRef: 'prn_usb1',
          transport: PrinterTransport.usb,
          devicePath: '/dev/x',
        ),
      );
      expect(m.adapter.endpoint.transport, PrinterTransport.usb);
      await m.applyConfig(null);
      expect(m.adapter, isA<NoPrinterAdapter>());
      expect(m.printerRef, isNull);
    });
  });
}
