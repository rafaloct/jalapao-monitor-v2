// Verificação app↔PocketBase staging (J-3, ciclo LOOP).
//
// Espelha os caminhos de dados do app contra o PocketBase de staging real:
//   - sync-down de places ativos (PlaceProvider.syncDownActivePlaces)
//   - check-in/checkout via place_visits com a serialização do app
//     (SyncService._syncPlaceVisits: update→404→create)
//   - auth de gestor: authWithPassword + gate de papel do AuthService.login
//
// Uso:
//   dart run tooling/staging/app_staging_verify.dart \
//     [--pb https://pb-jalapao-staging.ipexdesenvolvimento.cloud]
//
// Não toca produção. Cria 1 usuário de teste sem papel (createRule pública,
// role sempre vazio) e 1 place_visit marcado E2E-LOOP-J3 — ambos removíveis
// pelo painel admin.
import 'dart:io';
import 'package:pocketbase/pocketbase.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_visit.dart';

const _defaultPb = 'https://pb-jalapao-staging.ipexdesenvolvimento.cloud';
const _testEmail = 'e2e-loop-j3@example.invalid';
const _testPass = 'e2e-j3-sem-papel-2026';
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

String _id15() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  final r = DateTime.now().microsecondsSinceEpoch;
  return List.generate(
    15,
    (i) => chars[(r ~/ (i + 1) + i * 7) % chars.length],
  ).join();
}

Future<void> main(List<String> args) async {
  final pbUrl = args.contains('--pb')
      ? args[args.indexOf('--pb') + 1]
      : _defaultPb;
  stdout.writeln('== app↔PB staging verify ==\nPB_URL=$pbUrl\n');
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
    active = recs
        .map((r) => Place.fromJson({'id': r.id, ...r.data}))
        .toList();
    ok(
      'sync-down places status=active → Place.fromJson',
      '${active.length} places: ${active.map((p) => p.name).join(" | ")}',
    );
  } catch (e) {
    bad('sync-down places ativos', e);
  }

  // 3) Parse de TODOS os places migrados (inclui status=approved,
  //    approved_at vazio, photo_ids null) — prova compat do modelo
  try {
    final recs = await pb.collection('places').getFullList();
    var parsed = 0;
    for (final r in recs) {
      Place.fromJson({'id': r.id, ...r.data});
      parsed++;
    }
    ok('Place.fromJson em TODOS os places migrados', '$parsed/${recs.length}');
  } catch (e) {
    bad('Place.fromJson todos os places', e);
  }

  // 4) Check-in: PlaceVisit serializada pelo app → create no staging
  //    (mesma escrita que SyncService._syncPlaceVisits faz no upload)
  PlaceVisit? visit;
  String? visitId;
  if (active.isNotEmpty) {
    try {
      visitId = _id15();
      visit = PlaceVisit(
        id: visitId,
        placeId: active.first.id,
        paxQty: 1,
        arrivalTime: DateTime.now().toUtc(),
        status: 'visiting',
        tabletId: 'devin-loop-j3',
        groupName: 'E2E-LOOP-J3',
        notes: 'check-in sintetico de verificacao (J-3) — removível',
      );
      final rec = await pb
          .collection('place_visits')
          .create(body: visit.toJson());
      ok('check-in place_visits.create(toJson do app)', 'id=${rec.id}');
      // 5) Round-trip: reler e parsear com PlaceVisit.fromJson
      final back = await pb.collection('place_visits').getOne(rec.id);
      final parsed = PlaceVisit.fromJson({'id': back.id, ...back.data});
      ok(
        'round-trip PlaceVisit.fromJson',
        'status=${parsed.status} pax=${parsed.paxQty} place=${parsed.placeId}',
      );
    } catch (e) {
      bad('check-in/round-trip place_visits', e);
    }
  }

  // 6) Simulação sync offline→online: registro marcado isSynced=false,
  //    upsert (update→404→create) igual ao ciclo do timer de 30s
  if (visitId != null && visit != null) {
    try {
      final exited = visit.copyWith(
        status: 'exited',
        exitTime: DateTime.now().toUtc(),
        isSynced: false,
      );
      try {
        await pb
            .collection('place_visits')
            .update(exited.id, body: exited.toJson());
      } on ClientException catch (e) {
        if (e.statusCode != 404) rethrow;
        await pb.collection('place_visits').create(body: exited.toJson());
      }
      final back = await pb.collection('place_visits').getOne(visitId);
      ok(
        'sync offline→online (update pós-fila)',
        'status final=${back.data['status']} exit_time=${back.data['exit_time']}',
      );
    } catch (e) {
      bad('sync offline→online', e);
    }
  }

  // 7) Auth: caminho completo do AuthService.login contra staging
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

  //    b) conta de teste sem papel: auth OK → gate de papel nega
  try {
    try {
      await pb
          .collection('users')
          .authWithPassword(_testEmail, _testPass);
    } on ClientException {
      // conta ainda não existe → self-register (createRule pública,
      // role sempre vazio por @request.body.role:isset = false)
      await pb
          .collection('users')
          .create(
            body: {
              'email': _testEmail,
              'password': _testPass,
              'passwordConfirm': _testPass,
              'name': 'E2E LOOP J3 (sem papel - deletar)',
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

  //    c) login gestor real — exige credencial fora de banda
  stdout.writeln(
    '  BLOCKED  login gestor bem-sucedido — sem credencial de conta\n'
    '           gestor/coordenador/admin no ambiente (pedir ao mantenedor)',
  );

  stdout.writeln('\n== resultado: $_pass PASS, $_fail FAIL ==');
  exit(_fail == 0 ? 0 : 1);
}
