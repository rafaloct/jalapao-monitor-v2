import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/monitor_backend.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

/// Testes do SyncService sobre o backend injetável (MonitorBackend).
///
/// O round-trip HTTP do adapter TREK é coberto em monitor_backend_test.dart;
/// aqui um stub registra os upserts para verificar a semântica do sync:
/// isSynced só vira true depois da confirmação remota, e a fila Hive não é
/// tocada em falha.

const _connectivityChannel = MethodChannel(
  'dev.fluttercommunity.plus/connectivity',
);

class _StubBackend implements MonitorBackend {
  final List<String> upserts = [];
  bool fail = false;

  @override
  Future<void> upsert(
    String collection,
    String id,
    Map<String, dynamic> body,
  ) async {
    if (fail) throw const HttpException('servidor indisponível');
    upserts.add('$collection/$id');
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaces({String? status}) async => [];
}

Visit _unsyncedVisit(String id) => Visit(
  id: id,
  paxQty: 3,
  status: 'fila',
  arrivalTime: DateTime.utc(2026, 3, 1, 14, 30),
  atrativo: 'Fervedouro do Ceiça',
  tabletId: 'tablet-01',
  groupId: 'grp1',
  capacityLimit: 10,
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory hiveDir;
  late Box<Visit> visitsBox;
  late _StubBackend backend;
  final errors = <String>[];

  setUpAll(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          _connectivityChannel,
          (call) async => call.method == 'check' ? <String>['wifi'] : null,
        );
    hiveDir = await Directory.systemTemp.createTemp('sync_service_test');
    Hive.init(hiveDir.path);
    Hive.registerAdapter(VisitAdapter());
  });

  tearDownAll(() async {
    await Hive.close();
    await hiveDir.delete(recursive: true);
  });

  setUp(() async {
    visitsBox = await Hive.openBox<Visit>('visits_test');
    backend = _StubBackend();
    errors.clear();
  });

  tearDown(() async {
    await visitsBox.deleteFromDisk();
  });

  SyncService buildService() =>
      SyncService(visitsBox: visitsBox, backend: backend, onError: errors.add);

  test('visit pendente vai para o backend e marca isSynced', () async {
    await visitsBox.put('v1', _unsyncedVisit('v1'));

    await buildService().syncAll();

    expect(backend.upserts, ['visits/v1']);
    expect(visitsBox.get('v1')!.isSynced, isTrue);
    expect(errors, isEmpty);
  });

  test('visit já sincronizada não é reenviada', () async {
    await visitsBox.put('v2', _unsyncedVisit('v2')..isSynced = true);

    await buildService().syncAll();

    expect(backend.upserts, isEmpty);
  });

  test('falha remota mantém isSynced=false e aciona onError', () async {
    await visitsBox.put('v3', _unsyncedVisit('v3'));
    backend.fail = true;

    await buildService().syncAll();

    expect(visitsBox.get('v3')!.isSynced, isFalse);
    expect(errors, isNotEmpty);
  });

  test('múltiplas linhas pendentes são enviadas em sequência', () async {
    await visitsBox.put('a1', _unsyncedVisit('a1'));
    await visitsBox.put('a2', _unsyncedVisit('a2'));

    await buildService().syncAll();

    expect(backend.upserts.toSet(), {'visits/a1', 'visits/a2'});
  });
}
