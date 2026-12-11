import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// Regressão de campo (T835, 2026-12-11): ao trocar o tablet do Fervedouro
/// do Ceiça para o Fervedouro dos Buritis, os grupos abertos no Ceiça
/// apareciam na fila/água dos Buritis e ocupavam 4 das 10 vagas.
void main() {
  late Directory tempDir;
  late Box<Visit> visitsBox;
  late Box configBox;
  late OutboxStore outbox;
  late VisitProvider provider;

  Visit visit(String id, String status, String atrativo, {int pax = 4}) =>
      Visit(
        id: id,
        paxQty: pax,
        status: status,
        arrivalTime: DateTime.now().subtract(const Duration(hours: 1)),
        entryTime: status == 'agua' ? DateTime.now() : null,
        atrativo: atrativo,
      );

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('scope_test_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
    visitsBox = await Hive.openBox<Visit>('visits_scope');
    configBox = await Hive.openBox('config_scope');
    await configBox.putAll({
      'atrativo': 'Fervedouro dos Buritis',
      'tabletId': 'TAB-01',
      'poolCapacity': 10,
      'bathTimeMinutes': 20,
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
    'grupos de outro fervedouro não entram na fila, água nem lotação',
    () async {
      await visitsBox.put('c1', visit('c1', 'agua', 'Fervedouro do Ceiça'));
      await visitsBox.put(
        'c2',
        visit('c2', 'fila', 'Fervedouro do Ceiça', pax: 10),
      );

      expect(provider.waterVisits, isEmpty);
      expect(provider.queueVisits, isEmpty);
      expect(provider.currentOccupancy, 0);
    },
  );

  test('grupos do fervedouro atual continuam contando', () async {
    await visitsBox.put(
      'b1',
      visit('b1', 'agua', 'Fervedouro dos Buritis', pax: 3),
    );
    await visitsBox.put('c1', visit('c1', 'agua', 'Fervedouro do Ceiça'));

    expect(provider.waterVisits.map((v) => v.id), ['b1']);
    expect(provider.currentOccupancy, 3);
  });

  test('visita legada sem atrativo não some da tela', () async {
    await visitsBox.put('old', visit('old', 'agua', '', pax: 2));
    expect(provider.currentOccupancy, 2);
  });
}
