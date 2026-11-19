// Verificação app↔PocketBase PRODUÇÃO (J-8, ciclo LOOP).
//
// Espelha os caminhos de LEITURA do app contra o PocketBase de produção real:
//   - health (GET /api/health)
//   - sync-down de places ativos (mesma query de
//     PlaceProvider.syncDownActivePlaces + Place.fromJson do app)
//   - contagem read-only de place_visits/visits/reservations — documenta se
//     a base prod está vazia ou já tem dados reais de campo
//   - auth gate: credencial inválida → 400 (caminho do AuthService.login)
//
// Diferente do harness de staging (tooling/staging/app_staging_verify.dart),
// este NÃO escreve em place_visits/places/visits/reservations: a base prod
// contém dados reais de campo. O único write possível é a conta de teste
// sem papel atrás da flag explícita --with-auth-user (auth gate completo,
// mesmo padrão do J-3: cria e2e-loop-j8@example.invalid via createRule
// pública, role sempre vazio, removível pelo painel admin).
//
// Uso:
//   dart run tooling/production/app_prod_verify.dart \
//     [--pb https://pb-jalapao.ipexdesenvolvimento.cloud] [--with-auth-user]
import 'dart:io';

import 'package:pocketbase/pocketbase.dart';
import 'package:jalapao_monitor/models/place.dart';

const _defaultPb = 'https://pb-jalapao.ipexdesenvolvimento.cloud';
const _testEmail = 'e2e-loop-j8@example.invalid';
const _testPass = 'e2e-j8-sem-papel-2026';
const _gestorRoles = {'gestor', 'coordenador', 'admin'};

int _pass = 0, _fail = 0;
void ok(String name, [String? detail]) {
  _pass++;
  stdout.writeln('  PASS  $name${detail != null ? ' — $detail' : ''}');
}

void bad(String name, Object e) {
  _fail++;
  stdout.writeln('  FAIL  $name — $e');
}

Future<int> _count(PocketBase pb, String collection) async {
  final res = await pb.collection(collection).getList(perPage: 1);
  return res.totalItems;
}

Future<void> main(List<String> args) async {
  final pbUrl = args.contains('--pb')
      ? args[args.indexOf('--pb') + 1]
      : _defaultPb;
  final withAuthUser = args.contains('--with-auth-user');
  stdout.writeln(
    '== app↔PB PROD verify ==\nPB_URL=$pbUrl\n'
    'auth-user sintetico: ${withAuthUser ? "SIM (1 write em users)" : "NAO (somente leitura)"}\n',
  );
  final pb = PocketBase(pbUrl);

  // 1) Health
  try {
    final h = await pb.health.check();
    ok('GET /api/health', '${h.code} ${h.message}');
  } catch (e) {
    bad('GET /api/health', e);
    exit(2);
  }

  // 2) Sync-down de places ativos — mesma query de
  //    PlaceProvider.syncDownActivePlaces + Place.fromJson do app
  List<Place> active = [];
  try {
    final recs = await pb
        .collection('places')
        .getFullList(filter: 'status = "active"', sort: 'name');
    active = recs.map((r) => Place.fromJson({'id': r.id, ...r.data})).toList();
    ok(
      'sync-down places status=active → Place.fromJson',
      '${active.length} places: ${active.map((p) => p.name).join(" | ")}',
    );
  } catch (e) {
    bad('sync-down places ativos', e);
  }

  // 3) Parse de TODOS os places (inclui approved/pending, approved_at
  //    vazio, photo_ids null) — prova compat do modelo
  try {
    final recs = await pb.collection('places').getFullList();
    var parsed = 0;
    for (final r in recs) {
      Place.fromJson({'id': r.id, ...r.data});
      parsed++;
    }
    ok('Place.fromJson em TODOS os places', '$parsed/${recs.length}');
  } catch (e) {
    bad('Place.fromJson todos os places', e);
  }

  // 4) Inventário read-only — documenta se a base prod está vazia.
  //    place_visits/visits = dados reais de campo; reservations = reservas.
  for (final c in ['place_visits', 'visits', 'reservations']) {
    try {
      final n = await _count(pb, c);
      ok('inventário $c (read-only)', 'totalItems=$n');
    } catch (e) {
      bad('inventário $c', e);
    }
  }

  // 5) Auth gate — caminho do AuthService.login contra prod
  //    a) credencial inválida → 400 → "Credenciais inválidas"
  try {
    await pb
        .collection('users')
        .authWithPassword('nao-existe@example.invalid', 'senha-errada');
    bad('login credencial inválida', 'autenticou indevidamente');
  } on ClientException catch (e) {
    if (e.statusCode == 400) {
      ok('login inválido → 400 → msg "Credenciais inválidas"');
    } else {
      bad('login credencial inválida', 'statusCode=${e.statusCode}');
    }
  }

  //    b) conta de teste sem papel: auth OK → gate de papel nega.
  //       Somente com --with-auth-user: cria 1 usuário sintético marcado
  //       via createRule pública (único write do harness em prod).
  if (withAuthUser) {
    try {
      try {
        await pb.collection('users').authWithPassword(_testEmail, _testPass);
      } on ClientException {
        await pb
            .collection('users')
            .create(
              body: {
                'email': _testEmail,
                'password': _testPass,
                'passwordConfirm': _testPass,
                'name': 'E2E LOOP J8 (sem papel - deletar)',
              },
            );
        await pb.collection('users').authWithPassword(_testEmail, _testPass);
      }
      final role = pb.authStore.record?.data['role'] as String?;
      if (_gestorRoles.contains(role)) {
        bad('gate de papel', 'conta de teste recebeu papel $role');
      } else {
        ok(
          'auth OK + gate de papel NEGA (role=${role ?? "vazio"})',
          'app mostraria "Conta sem permissão de gestor"',
        );
      }
      pb.authStore.clear();
    } catch (e) {
      bad('auth conta sem papel', e);
    }
  } else {
    stdout.writeln(
      '  SKIPPED  auth+gate conta sem papel — rodar com --with-auth-user\n'
      '           (cria 1 usuário sintético removível em users; sem a flag\n'
      '           o harness é 100% read-only)',
    );
  }

  //    c) login gestor real — exige credencial fora de banda
  stdout.writeln(
    '  BLOCKED  login gestor bem-sucedido — sem credencial de conta\n'
    '           gestor/coordenador/admin no ambiente (pedir ao mantenedor)',
  );

  stdout.writeln('\n== resultado: $_pass PASS, $_fail FAIL ==');
  exit(_fail == 0 ? 0 : 1);
}
