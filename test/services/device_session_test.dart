import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/device_session.dart';
import 'package:pocketbase/pocketbase.dart';

String _jwt(DateTime exp) {
  String part(Map<String, dynamic> m) =>
      base64Url.encode(utf8.encode(jsonEncode(m))).replaceAll('=', '');
  return '${part({'alg': 'HS256'})}.'
      '${part({'exp': exp.millisecondsSinceEpoch ~/ 1000, 'type': 'auth'})}.sig';
}

void main() {
  final now = DateTime.utc(2026, 12, 14, 12);

  test('sem conta vinculada: não vai à rede e não tem token', () async {
    var calls = 0;
    final s = DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async {
        calls++;
        return _jwt(now.add(const Duration(days: 7)));
      },
      now: () => now,
    );
    await s.restore();
    await s.ensureFresh();
    expect(s.isLinked, isFalse);
    expect(s.hasValidToken, isFalse);
    expect(calls, 0);
  });

  test('vincular guarda conta e token; restore recupera sem rede', () async {
    final vault = MemoryPostoVault();
    final s = DeviceSession(
      vault: vault,
      authenticate: (_, email, _) async =>
          _jwt(now.add(const Duration(days: 7))),
      now: () => now,
    );
    expect(await s.link(' Posto-01@Jalapao-Monitor.invalid ', 'x'), isNull);
    expect(s.email, 'posto-01@jalapao-monitor.invalid');
    expect(s.hasValidToken, isTrue);

    final again = DeviceSession(
      vault: vault,
      authenticate: (_, _, _) async => throw StateError('sem rede'),
      now: () => now,
    );
    await again.restore();
    expect(again.isLinked, isTrue);
    expect(again.hasValidToken, isTrue);
    expect(again.store.token, s.store.token);
  });

  test('renova só perto do vencimento', () async {
    var calls = 0;
    var clock = now;
    final s = DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async {
        calls++;
        return _jwt(clock.add(const Duration(days: 7)));
      },
      now: () => clock,
    );
    await s.link('posto-01@x.invalid', 'senha');
    expect(calls, 1);

    clock = now.add(const Duration(days: 3)); // faltam 4 dias
    await s.ensureFresh();
    expect(calls, 1);

    clock = now.add(const Duration(days: 6)); // falta 1 dia
    await s.ensureFresh();
    expect(calls, 2);
    expect(s.hasValidToken, isTrue);
  });

  test(
    'token vencido após dias sem sinal: renova com a senha guardada',
    () async {
      var clock = now;
      final s = DeviceSession(
        vault: MemoryPostoVault(),
        authenticate: (_, _, _) async =>
            _jwt(clock.add(const Duration(days: 7))),
        now: () => clock,
      );
      await s.link('posto-01@x.invalid', 'senha');
      clock = now.add(const Duration(days: 10));
      expect(s.hasValidToken, isFalse);
      await s.ensureFresh();
      expect(s.hasValidToken, isTrue);
    },
  );

  test(
    'sem sinal na renovação: mantém conta, sem erro para o operador',
    () async {
      var clock = now;
      var offline = false;
      final s = DeviceSession(
        vault: MemoryPostoVault(),
        authenticate: (_, _, _) async {
          if (offline) throw ClientException(statusCode: 0);
          return _jwt(clock.add(const Duration(days: 7)));
        },
        now: () => clock,
      );
      await s.link('posto-01@x.invalid', 'senha');
      offline = true;
      clock = now.add(const Duration(days: 6));
      await s.ensureFresh();
      expect(s.isLinked, isTrue);
      expect(s.lastError, isNull);
    },
  );

  test('senha trocada no servidor: avisa para entrar de novo', () async {
    var clock = now;
    var wrong = false;
    final s = DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async {
        if (wrong) throw ClientException(statusCode: 400);
        return _jwt(clock.add(const Duration(days: 7)));
      },
      now: () => clock,
    );
    await s.link('posto-01@x.invalid', 'senha');
    wrong = true;
    clock = now.add(const Duration(days: 6));
    await s.ensureFresh();
    expect(s.lastError, contains('senha'));
  });

  test('erros de vínculo viram mensagem para o operador', () async {
    Future<String?> tentar(Object erro) => DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async => throw erro,
      now: () => now,
    ).link('a@b.invalid', 'x');
    expect(
      await tentar(ClientException(statusCode: 400)),
      contains('incorretos'),
    );
    expect(await tentar(ClientException(statusCode: 0)), contains('conexão'));
    expect(
      await tentar(const PostoRoleException()),
      contains('não é de posto'),
    );
    expect(
      await DeviceSession(
        vault: MemoryPostoVault(),
        now: () => now,
      ).link('', ''),
      contains('Informe'),
    );
  });

  test('desvincular apaga a conta guardada', () async {
    final vault = MemoryPostoVault();
    final s = DeviceSession(
      vault: vault,
      authenticate: (_, _, _) async => _jwt(now.add(const Duration(days: 7))),
      now: () => now,
    );
    await s.link('posto-01@x.invalid', 'senha');
    await s.unlink();
    expect(s.isLinked, isFalse);
    expect(vault.data, isEmpty);
    expect(s.store.token, isEmpty);
  });
}
