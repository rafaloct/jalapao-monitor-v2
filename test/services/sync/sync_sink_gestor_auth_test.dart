import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/services/sync_sink.dart';
import 'package:pocketbase/pocketbase.dart';

// #323 campo 20603: cadastro de local (Painel do Gestor) + galeria
// drenavam com a sessão do posto (operador) e o PocketBase recusava
// (create places 400, gallery 404). Ops de place/galeria devem usar o
// cliente do gestor logado; as demais seguem na sessão do posto.
void main() {
  late HttpServer server;
  late List<String?> authorizations;
  late PocketBase posto;
  late PocketBase gestor;

  String fakeJwt(String sub) {
    String b64(Object o) =>
        base64Url.encode(utf8.encode(jsonEncode(o))).replaceAll('=', '');
    return '${b64({'alg': 'HS256', 'typ': 'JWT'})}.'
        '${b64({'id': sub, 'type': 'auth', 'exp': 4102444800})}.assinatura';
  }

  setUp(() async {
    authorizations = [];
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((request) async {
      authorizations.add(request.headers.value('authorization'));
      await request.drain<void>();
      request.response
        ..statusCode = 200
        ..headers.contentType = ContentType.json
        ..write(
          jsonEncode({
            'id': 'abc123abc123abc',
            'collectionId': 'pbc_teste',
            'collectionName': 'places',
            'created': '2026-12-19 12:00:00.000Z',
            'updated': '2026-12-19 12:00:00.000Z',
          }),
        );
      await request.response.close();
    });
    final base = 'http://127.0.0.1:${server.port}';
    posto = PocketBase(base)..authStore.save(fakeJwt('posto2'), null);
    gestor = PocketBase(base)..authStore.save(fakeJwt('gestora'), null);
  });

  tearDown(() => server.close(force: true));

  OutboxOp op(String entityType) => OutboxOp(
    seq: 1,
    opId: 'op-323',
    entityType: entityType,
    entityId: 'abc123abc123abc',
    operation: OutboxStore.opCreate,
    payloadJson: jsonEncode({'id': 'abc123abc123abc', 'name': 'TESTE'}),
    priority: 0,
    attempts: 0,
    createdAt: DateTime.utc(2026, 12, 19),
  );

  test('op de place usa auth do gestor, não a do posto', () async {
    final sink = PocketBaseSyncSink(posto, gestorClient: () => gestor);
    await sink.apply(op(OutboxStore.entityPlace));
    expect(authorizations.single, gestor.authStore.token);
  });

  test('op comum segue na auth do posto', () async {
    final sink = PocketBaseSyncSink(posto, gestorClient: () => gestor);
    await sink.apply(op(OutboxStore.entityVisit));
    expect(authorizations.single, posto.authStore.token);
  });

  test(
    'sem gestor logado, place cai na sessão do posto (falha visível)',
    () async {
      final sink = PocketBaseSyncSink(posto, gestorClient: () => null);
      await sink.apply(op(OutboxStore.entityPlace));
      expect(authorizations.single, posto.authStore.token);
    },
  );
}
