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

  group('PRIV-01 · HMAC-SHA256 + salt diário + agregação temporal', () {
    // Vetores de paridade — os MESMOS valores esperados estão no teste Node
    // `hub/tests/ephemeral-code.test.ts`. Mudar aqui exige mudar lá
    // (paridade Dart + Node é critério de aceite).
    const paritySalt = 'jalapao-test-salt-2026-11-26';
    const paritySeed = 'grp_ab12cd34ef56gh';
    const expectedHmacGolden =
        'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8';
    const expectedPublicId = 'P-62dac1c83f';

    late Directory tempDir;
    late Box configBox;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('jalapao_priv_');
      Hive.init(tempDir.path);
      configBox = await Hive.openBox('config_priv_test');
    });

    tearDown(() async {
      await configBox.close();
      await Hive.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test('hmacSha256Hex confere com vetor público conhecido', () {
      expect(
        EphemeralGroupCode.hmacSha256Hex(
          'key',
          'The quick brown fox jumps over the lazy dog',
        ),
        expectedHmacGolden,
      );
    });

    test(
      'publicGroupId gera P-xxxxxxxxxx com paridade Dart+Node (vetor fixo)',
      () {
        final id = EphemeralGroupCode.publicGroupId(
          paritySeed,
          salt: paritySalt,
        );
        expect(id, matches(RegExp(r'^P-[0-9a-f]{10}$')));
        expect(id, expectedPublicId);
        expect(id.contains(paritySeed), isFalse);
        expect(
          EphemeralGroupCode.publicGroupId('outro-seed', salt: paritySalt),
          isNot(id),
        );
      },
    );

    test('salt diário: estável dentro do dia e rotaciona na virada', () async {
      final day1 = DateTime(2026, 11, 25, 10, 0);
      final day2 = DateTime(2026, 11, 26, 8, 30);

      final s1a = await EphemeralGroupCode.dailyPublicSalt(
        configBox,
        now: day1,
      );
      final s1b = await EphemeralGroupCode.dailyPublicSalt(
        configBox,
        now: day1,
      );
      expect(s1a, s1b, reason: 'salt deve ser estável dentro do mesmo dia');
      expect(s1a, matches(RegExp(r'^[0-9a-f]{32}$')));

      final s2 = await EphemeralGroupCode.dailyPublicSalt(configBox, now: day2);
      expect(s2, isNot(s1a), reason: 'salt deve rotacionar a cada dia');

      // Mesma seed + salts diferentes → ids diferentes (sem vínculo entre dias)
      expect(
        EphemeralGroupCode.publicGroupId(paritySeed, salt: s1a),
        isNot(EphemeralGroupCode.publicGroupId(paritySeed, salt: s2)),
      );
    });

    test('publicRecordId resolve o salt do dia automaticamente', () async {
      final day = DateTime(2026, 11, 26, 12, 0);
      final salt = await EphemeralGroupCode.dailyPublicSalt(
        configBox,
        now: day,
      );
      final id = await EphemeralGroupCode.publicRecordId(
        configBox,
        'rec-xyz',
        now: day,
      );
      expect(id, EphemeralGroupCode.publicGroupId('rec-xyz', salt: salt));
      expect(id, matches(RegExp(r'^P-[0-9a-f]{10}$')));
    });

    test('isLowCapacityAttraction respeita o limite de baixa capacidade', () {
      expect(EphemeralGroupCode.publicLowCapacityMaxPax, 15);
      expect(EphemeralGroupCode.publicTimeBucketMin, 30);
      expect(EphemeralGroupCode.isLowCapacityAttraction(10), isTrue);
      expect(EphemeralGroupCode.isLowCapacityAttraction(15), isTrue);
      expect(EphemeralGroupCode.isLowCapacityAttraction(16), isFalse);
      expect(EphemeralGroupCode.isLowCapacityAttraction(100), isFalse);
      expect(EphemeralGroupCode.isLowCapacityAttraction(0), isFalse);
      expect(EphemeralGroupCode.isLowCapacityAttraction(null), isFalse);
    });

    test(
      'publicTimeBucket agrega em janelas de 30 min sem expor horário exato',
      () {
        expect(
          EphemeralGroupCode.publicTimeBucket(DateTime(2026, 11, 26, 14, 23)),
          '14:00–14:30',
        );
        expect(
          EphemeralGroupCode.publicTimeBucket(DateTime(2026, 11, 26, 14, 30)),
          '14:30–15:00',
        );
        expect(
          EphemeralGroupCode.publicTimeBucket(DateTime(2026, 11, 26, 15, 59)),
          '15:30–16:00',
        );
        expect(
          EphemeralGroupCode.publicTimeBucket(
            DateTime(2026, 11, 26, 14, 23),
            bucketMinutes: 60,
          ),
          '14:00–15:00',
        );
      },
    );
  });
}
