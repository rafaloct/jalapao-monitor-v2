import 'dart:convert';
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';
import 'package:jalapao_monitor/utils/brt.dart';

class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// Decisão 2026-12-11: grupos esquecidos abertos de um dia anterior são
/// avisados e encerrados como *estimado*, com ajuste auditável.
void main() {
  late Directory tempDir;
  late Box<Visit> visitsBox;
  late Box configBox;
  late OutboxStore outbox;
  late VisitProvider provider;

  const here = 'Fervedouro dos Buritis';
  // Meio-dia BRT de anteontem: entrada + ciclo não cruza a meia-noite.
  final twoDaysAgo = brtDayStart(brtToday())
      .subtract(const Duration(days: 2))
      .add(const Duration(hours: 12));

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('stale_test_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
    visitsBox = await Hive.openBox<Visit>('visits_stale');
    configBox = await Hive.openBox('config_stale');
    await configBox.putAll({
      'atrativo': here,
      'tabletId': 'TAB-01',
      'poolCapacity': 10,
      'bathTimeMinutes': 20,
      'photoBufferMinutes': 5,
      'isConfigured': true,
    });
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    provider = VisitProvider(
      visitsBox,
      configBox,
      outbox: outbox,
      connectivityProbe: _OfflineProbe(),
    );
  });

  tearDown(() async {
    provider.dispose();
    await outbox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test(
    'só grupos abertos de dias anteriores deste local são antigos',
    () async {
      await visitsBox.putAll({
        'agua_old': Visit(
          id: 'agua_old',
          paxQty: 4,
          status: 'agua',
          arrivalTime: twoDaysAgo,
          entryTime: twoDaysAgo,
          atrativo: here,
        ),
        'fila_old': Visit(
          id: 'fila_old',
          paxQty: 10,
          status: 'fila',
          arrivalTime: twoDaysAgo,
          atrativo: here,
        ),
        'agua_now': Visit(
          id: 'agua_now',
          paxQty: 2,
          status: 'agua',
          arrivalTime: DateTime.now(),
          entryTime: DateTime.now(),
          atrativo: here,
        ),
        'outro': Visit(
          id: 'outro',
          paxQty: 3,
          status: 'agua',
          arrivalTime: twoDaysAgo,
          entryTime: twoDaysAgo,
          atrativo: 'Fervedouro do Ceiça',
        ),
      });
      expect(provider.staleVisits.map((v) => v.id).toSet(), {
        'agua_old',
        'fila_old',
      });
    },
  );

  test(
    'encerramento estimado libera lotação e fila e deixa auditoria',
    () async {
      await visitsBox.putAll({
        'agua_old': Visit(
          id: 'agua_old',
          paxQty: 4,
          status: 'agua',
          arrivalTime: twoDaysAgo,
          entryTime: twoDaysAgo,
          atrativo: here,
        ),
        'fila_old': Visit(
          id: 'fila_old',
          paxQty: 10,
          status: 'fila',
          arrivalTime: twoDaysAgo,
          atrativo: here,
        ),
        'agua_now': Visit(
          id: 'agua_now',
          paxQty: 2,
          status: 'agua',
          arrivalTime: DateTime.now(),
          entryTime: DateTime.now(),
          atrativo: here,
        ),
      });
      expect(provider.currentOccupancy, 6);

      final closed = await provider.closeStaleVisitsAudited(actorId: 'op');

      expect(closed, 2);
      expect(provider.staleVisits, isEmpty);
      expect(provider.currentOccupancy, 2);
      expect(provider.queueVisits, isEmpty);

      final water = visitsBox.get('agua_old')!;
      expect(water.status, 'concluido');
      // entrada + 25 min de ciclo (20 banho + 5 foto)
      expect(water.exitTime, twoDaysAgo.add(const Duration(minutes: 25)));
      expect(visitsBox.get('fila_old'), isNull);

      final events = ManualAdjustmentStore.readAll(configBox);
      expect(events, hasLength(2));
      expect(events.map((e) => e.reasonCategory).toSet(), {
        ManualAdjustmentReasonCategory.missedExit,
      });
      expect(events.map((e) => e.adjustmentType).toSet(), {
        ManualAdjustmentType.occupancyRecount,
        ManualAdjustmentType.queueRemoval,
      });
      expect(
        events.every((e) => e.reason.startsWith('Encerramento estimado')),
        isTrue,
      );
    },
  );

  test('sem grupos antigos não faz nada', () async {
    expect(await provider.closeStaleVisitsAudited(actorId: 'op'), 0);
    expect(ManualAdjustmentStore.readAll(configBox), isEmpty);
  });

  test(
    'remoção da fila avisa servidor e colegas com status removido',
    () async {
      final v = Visit(
        id: 'q1',
        paxQty: 3,
        status: 'fila',
        arrivalTime: DateTime.now(),
        atrativo: here,
        isSynced: true,
      );
      await visitsBox.put('q1', v);

      await provider.removeFromQueueAudited(
        v,
        reasonCategory: 'outro',
        reason: 'desistiu',
        actorId: 'op',
      );

      expect(visitsBox.get('q1'), isNull);
      final ops = await outbox.pendingBatch(limit: 50);
      final visitOps = ops
          .where(
            (o) =>
                o.entityType == OutboxStore.entityVisit && o.entityId == 'q1',
          )
          .toList();
      expect(visitOps, hasLength(1));
      final payload = jsonDecode(visitOps.single.payloadJson) as Map;
      expect(payload['status'], 'removido');
      expect(payload['exit_time'], isNotNull);
    },
  );

  test('Registros: excluir grupo na água tira da lotação e audita', () async {
    final v = Visit(
      id: 'w1',
      paxQty: 5,
      status: 'agua',
      arrivalTime: DateTime.now(),
      entryTime: DateTime.now(),
      atrativo: here,
      isSynced: true,
    );
    await visitsBox.put('w1', v);
    expect(provider.currentOccupancy, 5);

    await provider.deleteVisitAudited(
      v,
      reasonCategory: ManualAdjustmentReasonCategory.duplicateEntry,
      reason: 'lançado duas vezes',
      actorId: 'op',
    );

    expect(provider.currentOccupancy, 0);
    final ev = ManualAdjustmentStore.readAll(configBox).single;
    expect(ev.adjustmentType, ManualAdjustmentType.occupancyRecount);
    expect(ev.newValue, 0);
    final ops = await outbox.pendingBatch(limit: 50);
    final payload = jsonDecode(
      ops
          .where((o) => o.entityType == OutboxStore.entityVisit)
          .single
          .payloadJson,
    ) as Map;
    expect(payload['status'], 'removido');
  });

  test('Registros: corrigir pessoas audita N→M', () async {
    final v = Visit(
      id: 'c1',
      paxQty: 4,
      status: 'concluido',
      arrivalTime: DateTime.now(),
      atrativo: here,
      isSynced: true,
    );
    await visitsBox.put('c1', v);
    await provider.correctPaxAudited(v, 6, reason: 'recontei', actorId: 'op');
    expect(visitsBox.get('c1')!.paxQty, 6);
    final ev = ManualAdjustmentStore.readAll(configBox).single;
    expect((ev.previousValue, ev.newValue), (4, 6));
    expect(provider.visitsOnDay(brtToday()).map((e) => e.id), contains('c1'));
  });
}
