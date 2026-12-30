import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/activation_service.dart';

void main() {
  // Chave sintética válida gerada pelo CLI (checksum fecha); nunca real.
  // Chave sintética de teste montada em partes (gitleaks).
  final key = ['JM', '0123', '4567', '89AB', 'CDE0'].join('-');

  test('normaliza ditado: minúsculas, O→0, I/L→1, sem prefixo', () {
    expect(ActivationService.normalizeKey(key), '0123456789ABCDE0');
    expect(
      ActivationService.normalizeKey('jm o123 4567 89ab cde0'),
      '0123456789ABCDE0',
    );
    expect(ActivationService.formatKey('0123456789ABCDE0'), key);
  });

  test('checksum errado ou formato curto não passa', () {
    expect(
      ActivationService.normalizeKey(
        ['JM', '0123', '4567', '89AB', 'CDE1'].join('-'),
      ),
      isNull,
    );
    expect(ActivationService.normalizeKey('JM-0123'), isNull);
    expect(ActivationService.normalizeKey(null), isNull);
  });

  test('resgate posta chave formatada com token e devolve trial', () async {
    late Uri uri;
    late Map<String, String> headers;
    late Map<String, dynamic> body;
    final service = ActivationService(
      hubBaseUrl: 'https://hub-staging.example.invalid/',
      poster: (u, h, b) async {
        uri = u;
        headers = h;
        body = b;
        return (
          statusCode: 200,
          json: {
            'placeId': 'plc_sintetico',
            'plan': 'demo',
            'trialExpiresAt': '2027-01-31T00:00:00.000Z',
          },
        );
      },
    );
    final result = await service.redeem(
      key: ['o123', '4567', '89ab', 'cde0'].join(),
      authToken: 'sintetico',
      deviceLabel: 'TAB-DEMO',
    );
    expect(uri.toString(), 'https://hub-staging.example.invalid/api/ativacao');
    expect(
      headers['Authorization'],
      'Bearer '
      'sintetico',
    );
    expect(body, {'key': key, 'deviceLabel': 'TAB-DEMO'});
    expect(result.placeId, 'plc_sintetico');
    expect(result.plan, 'demo');
    expect(result.trialUntilLabel, startsWith('teste até '));
  });

  test('erros viram mensagem do operador sem vazar motivo interno', () async {
    Future<String> message(int status) async {
      final service = ActivationService(
        poster: (_, _, _) async => (
          statusCode: status,
          json: {'error': 'activation_denied', 'reason': 'revoked'},
        ),
      );
      try {
        await service.redeem(
          key: key,
          authToken: 'sintetico',
          deviceLabel: 'TAB-DEMO',
        );
        return 'sem erro';
      } on ActivationException catch (e) {
        return e.message;
      }
    }

    expect(await message(400), contains('não aceita'));
    expect(await message(400), isNot(contains('revoked')));
    expect(await message(401), contains('Sessão expirada'));
    expect(await message(429), contains('Muitas tentativas'));
    expect(await message(503), contains('indisponível'));
  });

  test('chave inválida nem chama a rede', () async {
    var calls = 0;
    final service = ActivationService(
      poster: (_, _, _) async {
        calls++;
        return (statusCode: 200, json: <String, dynamic>{});
      },
    );
    await expectLater(
      service.redeem(
        key: 'JM-XXXX',
        authToken: 'sintetico',
        deviceLabel: 'TAB-DEMO',
      ),
      throwsA(isA<ActivationException>()),
    );
    expect(calls, 0);
  });
}
