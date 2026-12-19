import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:drift/drift.dart' show Variable;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/models/place_offer.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/sync_service.dart';
import 'package:jalapao_monitor/services/sync_sink.dart';

class FakeProbe implements ConnectivityProbe {
  bool online = true;
  final _ctl = StreamController<bool>.broadcast();

  @override
  Future<bool> isOnline() async => online;

  @override
  Stream<bool> get onReconnected => _ctl.stream;

  void reconnect() => _ctl.add(true);

  Future<void> close() => _ctl.close();
}

class FakeSink implements SyncSink {
  final applied = <OutboxOp>[];

  /// `traceparent` W3C capturado por envio (SEC-01) — verifica a propagação
  /// do contexto por tentativa.
  final traceparents = <String?>[];

  /// `server_received_at` a devolver por apply — o dreno grava a diferença
  /// contra `op.createdAt` em `freshness_ms`.
  DateTime? serverTime;

  /// Quando definido, `apply` aguarda este completer — usado para manter um
  /// dreno "em voo" e exercitar o mutex single-flight.
  Completer<void>? gate;

  /// Erros por entityId — lançados a cada apply daquela entidade.
  /// A chave `'*'` falha em qualquer op (transporte morto).
  final failures = <String, Object Function()>{};

  @override
  Future<DateTime?> apply(OutboxOp op) async {
    await gate?.future;
    final fail = failures[op.entityId] ?? failures['*'];
    if (fail != null) throw fail();
    applied.add(op);
    traceparents.add(op.traceparentHeader);
    return serverTime;
  }
}

class FakeScheduler {
  final calls = <({Duration delay, void Function() action})>[];

  SyncScheduler get scheduler => (delay, action) {
    calls.add((delay: delay, action: action));
    return () {};
  };

  Duration get lastDelay => calls.last.delay;
}

void main() {
  late Directory hiveDir;
  late Box<Visit> visitsBox;
  late Box configBox;
  late OutboxStore outbox;
  late FakeProbe probe;
  late FakeSink sink;
  late FakeScheduler scheduler;

  SyncService buildService() => SyncService(
    visitsBox: visitsBox,
    configBox: configBox,
    outbox: outbox,
    sink: sink,
    probe: probe,
    jitter: Random(7),
    scheduler: scheduler.scheduler,
    onError: (_) {},
  );

  Visit unsyncedVisit(String id) => Visit(
    id: id,
    paxQty: 4,
    status: 'fila',
    arrivalTime: DateTime.utc(2026, 3, 25, 14),
    atrativo: 'Fervedouro Teste',
    tabletId: 'tab1',
    groupId: 'g$id',
  );

  setUp(() async {
    hiveDir = await Directory.systemTemp.createTemp('sync_test_hive');
    Hive.init(hiveDir.path);
    if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
    visitsBox = await Hive.openBox<Visit>('visits_test');
    configBox = await Hive.openBox('config_test');
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    probe = FakeProbe();
    sink = FakeSink();
    scheduler = FakeScheduler();
  });

  tearDown(() async {
    await visitsBox.close();
    await configBox.close();
    await outbox.close();
    await probe.close();
    await Hive.close();
    await hiveDir.delete(recursive: true);
  });

  group('estado visível único entre instâncias (#374)', () {
    test('sync confirmado numa instância aparece na outra', () async {
      SyncService.resetStatusReportState();
      final home = buildService();
      final contas = buildService();
      expect(contas.stats.lastSyncAt, isNull);

      await home.syncAll();

      expect(home.stats.lastSyncAt, isNotNull);
      expect(contas.stats.lastSyncAt, home.stats.lastSyncAt);
      expect(contas.stats.pendingCount, home.stats.pendingCount);
      expect(contas.stats.isRunning, isFalse);
    });
  });

  group('dreno da outbox', () {
    test('oferta pendente usa place_offers e recebe ACK local', () async {
      final offer = PlaceOffer.structured(
        placeId: 'placefervedor01',
        template: PlaceOfferTemplates.all.first,
        deviceId: 'TAB-01',
        validFrom: DateTime.now().toUtc(),
        validTo: DateTime.now().toUtc().add(const Duration(hours: 1)),
      );
      final store = PlaceOfferStore(configBox);
      await store.put(offer);
      final svc = buildService();

      await svc.syncAll();

      expect(sink.applied.single.collection, 'place_offers');
      expect(sink.applied.single.operation, OutboxStore.opUpsert);
      expect(store.pending(), isEmpty);
    });

    test('varredura de reconciliação migra registros Hive !isSynced e marca após ACK', () async {
      await visitsBox.put('v1', unsyncedVisit('v1'));
      final svc = buildService();

      await svc.syncAll();

      expect(sink.applied.single.entityId, 'v1');
      expect(sink.applied.single.collection, 'visits');
      expect(visitsBox.get('v1')!.isSynced, isTrue);
      expect(await outbox.pendingCount(), 0);
      expect(svc.stats.totalSent, 1);
      expect(svc.stats.consecutiveFailures, 0);
    });

    test(
      'sem duplicidade em flush concorrente (mutex single-flight)',
      () async {
        await visitsBox.put('v1', unsyncedVisit('v1'));
        final svc = buildService();
        sink.gate = Completer<void>();

        // Três chamadas coalesce no mesmo ciclo em voo.
        final f1 = svc.syncAll();
        final f2 = svc.syncAll();
        final f3 = svc.syncAll();
        await Future<void>.delayed(const Duration(milliseconds: 10));
        sink.gate!.complete();
        await Future.wait([f1, f2, f3]);

        final sentForV1 = sink.applied
            .where((o) => o.entityId == 'v1')
            .toList();
        expect(sentForV1.length, 1);
      },
    );

    test(
      'edição durante envio não é confirmada pelo ACK do payload antigo',
      () async {
        final svc = buildService();
        await svc.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {
            'id': 'v1',
            'version': 1,
          }),
        );
        sink.gate = Completer<void>();

        final syncFuture = svc.syncAll();
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await svc.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {
            'id': 'v1',
            'version': 2,
          }),
        );
        sink.gate!.complete();
        await syncFuture;

        expect(sink.applied, hasLength(2));
        expect(sink.applied[0].payload['version'], 1);
        expect(sink.applied[1].payload['version'], 2);
        expect(await outbox.pendingCount(), 0);
      },
    );

    test(
      'freshness usa o timestamp do evento, não o enqueue da outbox',
      () async {
        final svc = buildService();
        sink.serverTime = DateTime.utc(2026, 3, 25, 15);
        await svc.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v1', {
            'id': 'v1',
            'arrival_time': '2026-03-25T14:00:00.000Z',
          }),
        );

        await svc.syncAll();

        final row = await outbox.database
            .customSelect(
              'SELECT freshness_ms FROM outbox WHERE entity_id = ?',
              variables: [Variable('v1')],
            )
            .getSingle();
        expect(row.read<int>('freshness_ms'), 3600000);
      },
    );

    test('ordenação causal: ops chegam ao sink em ordem de seq', () async {
      final svc = buildService();
      await svc.recordMutations([
        SyncMutation.upsert(OutboxStore.entityVisit, 'a', {'id': 'a'}),
        SyncMutation.upsert(OutboxStore.entityVisit, 'b', {'id': 'b'}),
        SyncMutation.upsert(OutboxStore.entityVisit, 'c', {'id': 'c'}),
      ]);

      await svc.syncAll();

      expect(sink.applied.map((o) => o.entityId), ['a', 'b', 'c']);
      final seqs = sink.applied.map((o) => o.seq).toList();
      expect(seqs, orderedEquals(seqs.toList()..sort()));
    });

    test(
      'falha de uma op não derruba o lote: markFailed + contador visível',
      () async {
        final svc = buildService();
        await svc.recordMutations([
          SyncMutation.upsert(OutboxStore.entityVisit, 'ok', {'id': 'ok'}),
          SyncMutation.upsert(OutboxStore.entityVisit, 'bad', {'id': 'bad'}),
        ]);
        sink.failures['bad'] = () => StateError('400 inválido');

        await svc.syncAll();

        expect(sink.applied.single.entityId, 'ok');
        final stats = svc.stats;
        expect(stats.totalFailures, 1);
        expect(stats.consecutiveFailures, 1);
        expect(stats.totalSent, 1);
        // A op falha continua pendente para retry no próximo ciclo.
        final pending = await outbox.pendingBatch();
        expect(pending.single.entityId, 'bad');
        expect(pending.single.attempts, 1);
      },
    );

    test(
      'evento de auditoria (manual_adjustment) é drenado e marcado no Hive',
      () async {
        final event = ManualAdjustmentEvent(
          id: 'evt000000000001',
          idempotencyKey: 'evt000000000001',
          adjustmentType: ManualAdjustmentType.capacityOverride,
          placeName: 'Fervedouro Teste',
          previousValue: 10,
          newValue: 12,
          reasonCategory: ManualAdjustmentReasonCategory.physicalRecount,
          reason: 'Recontagem física presencial',
          actorId: 'fiscal1',
          actorRole: 'fiscal',
          deviceId: 'tab1',
          occurredAt: DateTime.utc(2026, 3, 25, 14),
        );
        await ManualAdjustmentStore.append(configBox, event);
        final svc = buildService();

        await svc.syncAll();

        expect(
          sink.applied.single.entityType,
          OutboxStore.entityManualAdjustment,
        );
        expect(sink.applied.single.operation, OutboxStore.opCreate);
        expect(ManualAdjustmentStore.readPending(configBox), isEmpty);
      },
    );

    test('envelope SEC-01: traceparent W3C propagado e freshness persistida no ACK', () async {
      final svc = buildService();
      sink.serverTime = DateTime.utc(2026, 11, 26, 15, 0, 3);
      await svc.recordMutation(
        SyncMutation.upsert(OutboxStore.entityVisit, 'v-env', {'id': 'v-env'}),
      );

      await svc.syncAll();

      // Cada envio carrega um traceparent válido com o trace_id da op.
      final tp = sink.traceparents.single!;
      expect(tp, matches(RegExp(r'^00-[0-9a-f]{32}-[0-9a-f]{16}-01$')));
      expect(tp.substring(3, 35), sink.applied.single.traceId);

      // freshness = server_received_at - occurred_at gravado na linha e
      // exposto no último stat do ciclo.
      final row = await outbox.database
          .customSelect(
            'SELECT freshness_ms FROM outbox WHERE seq = ?',
            variables: [Variable(sink.applied.single.seq)],
          )
          .getSingle();
      final expected = sink.serverTime!
          .difference(sink.applied.single.createdAt)
          .inMilliseconds;
      expect(row.read<int>('freshness_ms'), expected);
      expect(
        svc.stats.lastFreshness,
        sink.serverTime!.difference(sink.applied.single.createdAt),
      );
    });
  });

  group('backoff exponencial com Full Jitter', () {
    test(
      'erro de transporte aborta o lote e agenda dentro do teto streak',
      () async {
        final svc = buildService()..startPeriodicSync();
        sink.failures['*'] = () => const SyncUnavailableException('offline');
        await visitsBox.put('v1', unsyncedVisit('v1'));

        // Jitter inicial de reconexão/start: [0, 15s].
        expect(
          scheduler.lastDelay,
          lessThanOrEqualTo(const Duration(seconds: 15)),
        );

        await svc.syncAll(); // streak 1 → bound = min(180s, 2s*2^1) = 4s
        expect(
          scheduler.lastDelay,
          lessThanOrEqualTo(const Duration(seconds: 4)),
        );

        await svc.syncAll(); // streak 2 → bound = 8s
        expect(
          scheduler.lastDelay,
          lessThanOrEqualTo(const Duration(seconds: 8)),
        );

        expect(svc.stats.consecutiveFailures, greaterThanOrEqualTo(2));
      },
    );

    test(
      'sucesso reseta streak e varredura idle vai ao teto de 180s',
      () async {
        final svc = buildService()..startPeriodicSync();
        await svc.syncAll(); // ciclo limpo

        expect(svc.stats.consecutiveFailures, 0);
        expect(
          scheduler.lastDelay,
          equals(SyncService.backoffCap),
        ); // 180s idle
      },
    );

    test('reconexão agenda com jitter de 0–15s', () async {
      buildService().startPeriodicSync();
      final before = scheduler.calls.length;

      probe.reconnect();
      await Future<void>.delayed(const Duration(milliseconds: 1));

      expect(scheduler.calls.length, greaterThan(before));
      expect(
        scheduler.lastDelay,
        lessThanOrEqualTo(SyncService.reconnectJitterMax),
      );
    });

    test('offline não conta como falha mas ativa backoff', () async {
      probe.online = false;
      final svc = buildService()..startPeriodicSync();

      await svc.syncAll();

      expect(sink.applied, isEmpty);
      expect(svc.stats.consecutiveFailures, 0);
      // outcome offline → streak 1 → bound 4s
      expect(
        scheduler.lastDelay,
        lessThanOrEqualTo(const Duration(seconds: 4)),
      );
    });

    test(
      'kick() após recordMutation agenda dreno rápido (≤ base 2s)',
      () async {
        final svc = buildService()..startPeriodicSync();
        final callsBefore = scheduler.calls.length;

        await svc.recordMutation(
          SyncMutation.upsert(OutboxStore.entityVisit, 'v9', {'id': 'v9'}),
        );

        expect(scheduler.calls.length, greaterThan(callsBefore));
        expect(scheduler.lastDelay, lessThanOrEqualTo(SyncService.backoffBase));
        expect(svc.stats.pendingCount, 1);
      },
    );
  });
}
