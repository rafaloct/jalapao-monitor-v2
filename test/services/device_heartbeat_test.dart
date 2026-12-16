import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/services/device_heartbeat.dart';
import 'package:jalapao_monitor/services/sync_service.dart';
import 'package:jalapao_monitor/services/sync_sink.dart';
import 'package:pocketbase/pocketbase.dart';

class _Probe implements ConnectivityProbe {
  bool online = true;
  final _ctl = StreamController<bool>.broadcast();
  @override
  Future<bool> isOnline() async => online;
  @override
  Stream<bool> get onReconnected => _ctl.stream;
  Future<void> close() => _ctl.close();
}

class _Sink implements SyncSink {
  Object Function()? fail;
  @override
  Future<DateTime?> apply(OutboxOp op) async {
    final f = fail;
    if (f != null) throw f();
    return null;
  }
}

class _Sent {
  final String id;
  final Map<String, dynamic> body;
  _Sent(this.id, this.body);
}

DeviceStatusReport _report({
  String tabletId = 'TAB-01',
  int pending = 0,
  String account = 'nenhuma',
  SyncErrorKind kind = SyncErrorKind.nenhum,
  String placeId = '',
  DateTime? at,
}) => DeviceStatusReport(
  tabletId: tabletId,
  accountKind: account,
  pendingCount: pending,
  lastErrorKind: kind,
  placeId: placeId,
  reportedAt: at ?? DateTime.utc(2026, 12, 15, 12),
);

void main() {
  group('DeviceStatusReport', () {
    test('conta do posto vira rótulo; e-mail nunca sai do tablet', () {
      expect(DeviceStatusReport.accountOf(null), (kind: 'nenhuma', label: ''));
      expect(DeviceStatusReport.accountOf('Posto-03@exemplo.invalid'), (
        kind: 'posto',
        label: 'posto-03',
      ));
      expect(DeviceStatusReport.accountOf('gestora@exemplo.invalid'), (
        kind: 'gestao',
        label: '',
      ));

      final body = DeviceStatusReport(
        tabletId: 'TAB-01',
        accountKind: 'posto',
        postoLabel: 'posto-03',
        tokenValid: true,
        pendingCount: 2,
        oldestPendingAt: DateTime.utc(2026, 12, 15, 11, 30),
        lastSyncOkAt: DateTime.utc(2026, 12, 15, 11),
        lastErrorKind: SyncErrorKind.semRede,
        consecutiveFailures: 3,
        reportedAt: DateTime.utc(2026, 12, 15, 12),
      ).toBody();

      expect(body['tablet_id'], 'TAB-01');
      expect(body['account_kind'], 'posto');
      expect(body['posto_label'], 'posto-03');
      expect(body['token_valid'], isTrue);
      expect(body['pending_count'], 2);
      expect(body['oldest_pending_at'], '2026-12-15T11:30:00.000Z');
      expect(body['last_sync_ok_at'], '2026-12-15T11:00:00.000Z');
      expect(body['last_error_kind'], 'sem_rede');
      expect(body['consecutive_failures'], 3);
      expect(
        body.values.whereType<String>().any((v) => v.contains('@')),
        isFalse,
      );
    });

    test('datas ausentes vão vazias e contadores nunca negativos', () {
      final body = DeviceStatusReport(
        tabletId: 'TAB-01',
        accountKind: 'nenhuma',
        pendingCount: -4,
        consecutiveFailures: -1,
        reportedAt: _fixed,
      ).toBody();
      expect(body['oldest_pending_at'], '');
      expect(body['last_sync_ok_at'], '');
      expect(body['pending_count'], 0);
      expect(body['consecutive_failures'], 0);
      expect(body['last_error_kind'], 'nenhum');
    });

    test('textos longos são cortados no limite do servidor', () {
      final body = DeviceStatusReport(
        tabletId: 'x' * 100,
        accountKind: 'nenhuma',
        appVersion: 'v' * 60,
        reportedAt: _fixed,
      ).toBody();
      expect((body['tablet_id'] as String).length, 64);
      expect((body['app_version'] as String).length, 40);
    });

    test('place_id vai no payload quando preenchido (ENT-4)', () {
      final body = _report(placeId: 'plc_beija_flor').toBody();
      expect(body['place_id'], 'plc_beija_flor');
      expect(_report().toBody()['place_id'], '');
    });
  });

  group('SyncErrorKind.of', () {
    ClientException ce(int code) => ClientException(statusCode: code);

    test('classifica em categorias que a coordenação entende', () {
      expect(SyncErrorKind.of(ce(401)), SyncErrorKind.conta);
      expect(SyncErrorKind.of(ce(403)), SyncErrorKind.conta);
      expect(SyncErrorKind.of(ce(400)), SyncErrorKind.recusado);
      expect(SyncErrorKind.of(ce(404)), SyncErrorKind.recusado);
      expect(SyncErrorKind.of(ce(0)), SyncErrorKind.semRede);
      expect(
        SyncErrorKind.of(SyncUnavailableException(ce(503))),
        SyncErrorKind.servidor,
      );
      expect(
        SyncErrorKind.of(SyncUnavailableException(TimeoutException('t'))),
        SyncErrorKind.semRede,
      );
      expect(
        SyncErrorKind.of(const SocketException('x')),
        SyncErrorKind.semRede,
      );
      expect(SyncErrorKind.of(StateError('x')), SyncErrorKind.outro);
    });
  });

  group('DeviceHeartbeat.maybeSend', () {
    late DateTime now;
    late List<_Sent> sent;
    late Object? failWith;
    late DeviceHeartbeat hb;

    setUp(() {
      now = DateTime.utc(2026, 12, 15, 12);
      sent = [];
      failWith = null;
      hb = DeviceHeartbeat(
        now: () => now,
        sender: (id, body) async {
          final f = failWith;
          if (f != null) throw f;
          sent.add(_Sent(id, body));
        },
      );
    });

    test('envia na primeira vez e respeita o intervalo sem mudança', () async {
      expect(await hb.maybeSend('abc', _report()), isTrue);
      now = now.add(const Duration(minutes: 1));
      expect(await hb.maybeSend('abc', _report()), isFalse);
      now = now.add(DeviceHeartbeat.defaultInterval);
      expect(await hb.maybeSend('abc', _report()), isTrue);
      expect(sent.map((s) => s.id), ['abc', 'abc']);
    });

    test(
      'mudança relevante envia logo, mas não mais que 1x a cada 30 s',
      () async {
        await hb.maybeSend('abc', _report());
        now = now.add(const Duration(seconds: 10));
        expect(await hb.maybeSend('abc', _report(pending: 3)), isFalse);
        now = now.add(const Duration(seconds: 25));
        expect(await hb.maybeSend('abc', _report(pending: 3)), isTrue);
        // Só a quantidade mudou (continua > 0): espera o intervalo.
        now = now.add(const Duration(minutes: 1));
        expect(await hb.maybeSend('abc', _report(pending: 7)), isFalse);
        // Conta vinculada: envia.
        expect(
          await hb.maybeSend('abc', _report(pending: 7, account: 'posto')),
          isTrue,
        );
        // Troca de local no posto: muda signature e dispara novo envio.
        now = now.add(const Duration(seconds: 35));
        expect(
          await hb.maybeSend(
            'abc',
            _report(pending: 7, account: 'posto', placeId: 'plc_buritis'),
          ),
          isTrue,
        );
        expect(sent.last.body['place_id'], 'plc_buritis');
      },
    );

    test(
      'falha é silenciosa e tenta de novo depois do intervalo mínimo',
      () async {
        failWith = ClientException(statusCode: 0);
        expect(await hb.maybeSend('abc', _report()), isFalse);
        failWith = null;
        now = now.add(const Duration(seconds: 5));
        expect(await hb.maybeSend('abc', _report()), isFalse);
        now = now.add(const Duration(seconds: 30));
        expect(await hb.maybeSend('abc', _report()), isTrue);
      },
    );
  });

  group('id do registro', () {
    late Directory dir;
    late Box config;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('hb_test');
      Hive.init(dir.path);
      config = await Hive.openBox('config_hb');
    });

    tearDown(() async {
      await Hive.close();
      await dir.delete(recursive: true);
    });

    test('aleatório no formato do PocketBase, estável por tablet', () async {
      final a = await DeviceHeartbeat.recordIdFor(config, 'TAB-01', Random(1));
      expect(a, matches(RegExp(r'^[a-z0-9]{15}$')));
      expect(await DeviceHeartbeat.recordIdFor(config, 'TAB-01'), a);
      final b = await DeviceHeartbeat.recordIdFor(config, 'TAB-02', Random(2));
      expect(b, isNot(a));
      expect(await DeviceHeartbeat.recordIdFor(config, 'TAB-02'), b);
    });
  });

  group('integração com o ciclo de sync', () {
    late Directory dir;
    late Box config;
    late OutboxStore outbox;
    late _Probe probe;
    late _Sink sink;
    late List<_Sent> sent;

    SyncService build() => SyncService(
      configBox: config,
      outbox: outbox,
      sink: sink,
      probe: probe,
      jitter: Random(7),
      scheduler: (_, _) => () {},
      heartbeat: DeviceHeartbeat(
        sender: (id, body) async => sent.add(_Sent(id, body)),
      ),
      onError: (_) {},
    );

    setUp(() async {
      SyncService.resetStatusReportState();
      dir = await Directory.systemTemp.createTemp('hb_sync');
      Hive.init(dir.path);
      config = await Hive.openBox('config_hb_sync');
      outbox = OutboxStore.onExecutor(
        NativeDatabase.memory(setup: AppDatabase.applyPragmas),
      );
      probe = _Probe();
      sink = _Sink();
      sent = [];
    });

    tearDown(() async {
      await outbox.close();
      await probe.close();
      await Hive.close();
      await dir.delete(recursive: true);
    });

    test('sem tabletId configurado não envia nada', () async {
      final svc = build();
      await svc.syncAll();
      await svc.lastStatusReport;
      expect(sent, isEmpty);
    });

    test('ciclo limpo envia fila vazia e último sync', () async {
      await config.put('tabletId', 'TAB-01');
      final svc = build();
      await svc.syncAll();
      await svc.lastStatusReport;
      final body = sent.single.body;
      expect(body['tablet_id'], 'TAB-01');
      expect(body['pending_count'], 0);
      expect(body['oldest_pending_at'], '');
      expect(body['last_error_kind'], 'nenhum');
      expect(body['last_sync_ok_at'], isNot(''));
      expect(sent.single.id, config.get(DeviceHeartbeat.recordIdKey));
    });

    test('operação recusada aparece como pendência com erro', () async {
      await config.put('tabletId', 'TAB-01');
      sink.fail = () => ClientException(statusCode: 400);
      final svc = build();
      await svc.recordMutation(
        const SyncMutation.upsert('visit', 'v1', {'pax_qty': 2}),
      );
      await svc.syncAll();
      await svc.lastStatusReport;
      final body = sent.single.body;
      expect(body['pending_count'], 1);
      expect(body['oldest_pending_at'], isNot(''));
      expect(body['last_error_kind'], 'recusado');
      expect(body['consecutive_failures'], 1);
    });

    test('sem rede não tenta enviar', () async {
      await config.put('tabletId', 'TAB-01');
      probe.online = false;
      final svc = build();
      await svc.syncAll();
      await svc.lastStatusReport;
      expect(sent, isEmpty);
    });
  });

  group('OutboxStore.oldestPendingCreatedAt', () {
    test('null com fila vazia; a mais antiga ainda pendente', () async {
      final store = OutboxStore.onExecutor(
        NativeDatabase.memory(setup: AppDatabase.applyPragmas),
      );
      addTearDown(store.close);
      expect(await store.oldestPendingCreatedAt(), isNull);
      final before = DateTime.now().toUtc();
      await store.recordMutations(const [
        SyncMutation.upsert('visit', 'a', {'x': 1}),
        SyncMutation.upsert('visit', 'b', {'x': 2}),
      ]);
      final oldest = await store.oldestPendingCreatedAt();
      expect(oldest, isNotNull);
      expect(oldest!.isUtc, isTrue);
      expect(
        oldest.isAfter(before.subtract(const Duration(seconds: 1))),
        isTrue,
      );
    });
  });
}

final DateTime _fixed = DateTime.utc(2026, 12, 15, 12);
