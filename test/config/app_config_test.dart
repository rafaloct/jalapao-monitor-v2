import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/config/app_config.dart';

// Contrato de PB_URL (issue #39): vem de --dart-define ou
// --dart-define-from-file=env/<ambiente>.local.json; sem define, cai no
// loopback de desenvolvimento — nunca num backend real.
//
// Verificação do caminho `--dart-define-from-file`:
//   flutter test test/config/app_config_test.dart \
//     --dart-define-from-file=env/staging.local.json \
//     --dart-define=EXPECTED_PB_URL=https://pb-jalapao-staging.ipexdesenvolvimento.cloud
// (--dart-define tem precedência sobre o arquivo para chaves iguais, então
// EXPECTED_PB_URL pode ser injetado sem alterar o PB_URL do arquivo.)
const _expected = String.fromEnvironment(
  'EXPECTED_PB_URL',
  defaultValue: 'http://localhost:8090',
);

void main() {
  group('AppConfig', () {
    test('pbUrl reflete o dart-define PB_URL (default: loopback)', () {
      expect(AppConfig.pbUrl, _expected);
    });
  });
}
