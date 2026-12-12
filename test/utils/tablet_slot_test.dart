import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/ephemeral_group_code.dart';
import 'package:jalapao_monitor/utils/tablet_slot.dart';

/// MULTI-01: dois tablets no mesmo local não podem entregar o mesmo G-###
/// nem o mesmo número de recibo. Um tablet só mantém o formato histórico.
void main() {
  test('número do tablet vem do final do id', () {
    expect(tabletSlot('TAB-01'), 1);
    expect(tabletSlot('TAB-02'), 2);
    expect(tabletSlot('F3EMU'), 0);
    expect(tabletSlot(null), 0);
    expect(groupCodeOffset('TAB-01'), 0);
    expect(groupCodeOffset('TAB-03'), 3000);
    expect(groupCodeOffset('TAB-12'), 0, reason: 'fora de 2..9: sem desvio');
    expect(receiptSeriesTag('TAB-01'), '');
    expect(receiptSeriesTag('TAB-02'), '2');
  });

  group('G-### por tablet', () {
    late Directory dir;
    late Box config;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('slot');
      Hive.init(dir.path);
      config = await Hive.openBox('cfg_slot');
    });

    tearDown(() async {
      await Hive.close();
      await dir.delete(recursive: true);
    });

    final now = DateTime.utc(2026, 12, 11, 15);

    test('tablet 1 mantém G-001', () async {
      await config.put('tabletId', 'TAB-01');
      expect(EphemeralGroupCode.peekNext(config, now: now), 'G-001');
      expect(await EphemeralGroupCode.generateNext(config, now: now), 'G-001');
      expect(await EphemeralGroupCode.generateNext(config, now: now), 'G-002');
    });

    test('tablet 2 numera G-2001 e o código continua válido', () async {
      await config.put('tabletId', 'TAB-02');
      final code = await EphemeralGroupCode.generateNext(config, now: now);
      expect(code, 'G-2001');
      expect(EphemeralGroupCode.isValid(code), isTrue);
      expect(EphemeralGroupCode.peekNext(config, now: now), 'G-2002');
    });
  });
}
