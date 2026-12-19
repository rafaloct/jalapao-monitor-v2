import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Guard da #46 (risco R4): o app de produção não pode voltar a aceitar
/// tráfego cleartext. O PR #48 removeu a exceção do IP antigo do manifesto
/// principal; restam apenas as exceções de desenvolvimento dos flavors
/// `staging` (emulador, 10.0.2.2) e `e2e` (loopback via `adb reverse`).
/// Este teste trava esse estado: qualquer exceção nova, domínio a mais ou
/// `PB_URL` http nos examples de ambiente quebra o CI antes de virar APK.
void main() {
  List<String> cleartextDomains(String path) {
    final xml = File(path).readAsStringSync();
    return RegExp(r'<domain[^>]*>([^<]+)</domain>')
        .allMatches(xml)
        .map((m) => m.group(1)!.trim())
        .toList();
  }

  test('manifesto principal sem cleartext nem networkSecurityConfig', () {
    final manifest = File(
      'android/app/src/main/AndroidManifest.xml',
    ).readAsStringSync();
    expect(manifest, isNot(contains('usesCleartextTraffic')));
    expect(manifest, isNot(contains('networkSecurityConfig')));
    expect(
      File('android/app/src/main/res/xml/network_security_config.xml')
          .existsSync(),
      isFalse,
      reason: 'produção não tem exceção cleartext (#46, PR #48)',
    );
    expect(
      Directory('android/app/src/production').existsSync(),
      isFalse,
      reason: 'flavor production usa só o manifesto principal',
    );
  });

  test('exceções cleartext só em staging (emulador) e e2e (loopback)', () {
    expect(
      cleartextDomains(
        'android/app/src/staging/res/xml/network_security_config.xml',
      ),
      ['10.0.2.2'],
    );
    expect(
      cleartextDomains(
        'android/app/src/e2e/res/xml/network_security_config.xml',
      ),
      ['127.0.0.1', 'localhost'],
    );
    // Nenhum outro network_security_config no projeto.
    final configs = Directory('android')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('network_security_config.xml'))
        .map((f) => f.path.replaceAll(r'\', '/'))
        .toSet();
    expect(configs, {
      'android/app/src/staging/res/xml/network_security_config.xml',
      'android/app/src/e2e/res/xml/network_security_config.xml',
    });
  });

  test('env examples apontam PB_URL HTTPS no mapa canônico', () {
    final expected = {
      'env/staging.example.json':
          'https://pb-jalapao-staging.ipexdesenvolvimento.cloud',
      'env/production.example.json':
          'https://pb-jalapao.ipexdesenvolvimento.cloud',
    };
    for (final entry in expected.entries) {
      final json =
          jsonDecode(File(entry.key).readAsStringSync())
              as Map<String, dynamic>;
      expect(json['PB_URL'], entry.value, reason: entry.key);
    }
  });
}
