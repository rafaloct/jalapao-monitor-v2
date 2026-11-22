import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/ephemeral_group_code.dart';

void main() {
  group('EphemeralGroupCode (AUD-3 · LGPD art. 6º, III)', () {
    late Directory tempDir;
    late Box configBox;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('jalapao_ephemeral_');
      Hive.init(tempDir.path);
      configBox = await Hive.openBox('config_ephemeral_test');
    });

    tearDown(() async {
      await configBox.close();
      await Hive.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test('valida e normaliza códigos canônicos G-###', () {
      expect(EphemeralGroupCode.isValid('G-001'), isTrue);
      expect(EphemeralGroupCode.isValid('g-014'), isTrue);
      expect(EphemeralGroupCode.isValid('G-1000'), isTrue);
      expect(EphemeralGroupCode.normalize('  g-042 '), 'G-042');

      expect(EphemeralGroupCode.isValid('Família Veredas'), isFalse);
      expect(EphemeralGroupCode.isValid('Grupo Ipê'), isFalse);
      expect(EphemeralGroupCode.isValid('G-12'), isFalse);
      expect(EphemeralGroupCode.isValid(''), isFalse);
      expect(EphemeralGroupCode.isValid(null), isFalse);
    });

    test(
      'gera sequência diária G-001, G-002, ... e reinicia no dia seguinte',
      () async {
        final day1 = DateTime(2026, 11, 22, 9, 0);
        final day2 = DateTime(2026, 11, 23, 8, 30);

        expect(EphemeralGroupCode.peekNext(configBox, now: day1), 'G-001');
        expect(
          await EphemeralGroupCode.generateNext(configBox, now: day1),
          'G-001',
        );
        expect(EphemeralGroupCode.peekNext(configBox, now: day1), 'G-002');
        expect(
          await EphemeralGroupCode.generateNext(configBox, now: day1),
          'G-002',
        );
        expect(
          await EphemeralGroupCode.generateNext(configBox, now: day1),
          'G-003',
        );

        // Virada de dia reinicia em G-001
        expect(EphemeralGroupCode.peekNext(configBox, now: day2), 'G-001');
        expect(
          await EphemeralGroupCode.generateNext(configBox, now: day2),
          'G-001',
        );
      },
    );

    test('resolveOrGenerate descarta rótulo livre (PII) e preserva G-### válido', () async {
      final day = DateTime(2026, 11, 22, 10, 0);

      // Rótulo livre com sobrenome/família é rejeitado e substituído por G-001
      final fromPii = await EphemeralGroupCode.resolveOrGenerate(
        configBox,
        candidate: 'Família Veredas',
        now: day,
      );
      expect(fromPii, 'G-001');

      // Outro rótulo livre vira G-002
      final fromAnotherPii = await EphemeralGroupCode.resolveOrGenerate(
        configBox,
        candidate: 'João Silva',
        now: day,
      );
      expect(fromAnotherPii, 'G-002');

      // Código efêmero já válido (ex.: propagação Visit → PlaceVisit) é preservado sem gastar sequência
      final preserved = await EphemeralGroupCode.resolveOrGenerate(
        configBox,
        candidate: 'g-001',
        now: day,
      );
      expect(preserved, 'G-001');
      expect(EphemeralGroupCode.peekNext(configBox, now: day), 'G-003');
    });

    test('displayLabel mascara registros legados de forma determinística sem expor PII', () {
      expect(
        EphemeralGroupCode.displayLabel('G-014', fallbackId: 'abc'),
        'G-014',
      );

      final masked1 = EphemeralGroupCode.displayLabel(
        'Família Veredas',
        fallbackId: 'visit1234567890',
      );
      final masked2 = EphemeralGroupCode.displayLabel(
        'Casal Mangaba',
        fallbackId: 'visit1234567890',
      );
      expect(masked1, matches(RegExp(r'^G-L\d{3}$')));
      expect(masked1, masked2);
      expect(masked1.contains('Veredas'), isFalse);
    });
  });
}
