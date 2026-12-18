import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

/// Probe offline — mutações ficam pendentes na outbox; o teste observa o
/// estado local e o payload que subiria no sync.
class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// GAP-2/GAP-3 do estudo operacional: correcao de registros em campo.
/// Erro de digitacao (cidade, pax) nao pode virar dado permanente errado,
/// e registro errado precisa sair das contagens sem perder a trilha de
/// auditoria da pesquisa.
void main() {
  late Directory tempDir;
  late Box<Place> placesBox;
  late Box<PlaceVisit> placeVisitsBox;
  late Box<Reservation> reservationsBox;
  late Box configBox;
  late OutboxStore outbox;
  late PlaceProvider provider;

  PlaceVisit seedVisit({
    String id = 'pv_1',
    int paxQty = 4,
    String status = 'visiting',
    String? originCity = 'Palmas',
    String? notes,
  }) {
    final v = PlaceVisit(
      id: id,
      placeId: 'place_1',
      paxQty: paxQty,
      arrivalTime: DateTime.now(),
      status: status,
      originCity: originCity,
      notes: notes,
    );
    placeVisitsBox.put(id, v);
    return v;
  }

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('corr_test_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
    if (!Hive.isAdapterRegistered(2)) Hive.registerAdapter(PlaceVisitAdapter());
    if (!Hive.isAdapterRegistered(3)) {
      Hive.registerAdapter(ReservationAdapter());
    }
    placesBox = await Hive.openBox<Place>('places_corr');
    placeVisitsBox = await Hive.openBox<PlaceVisit>('pvisits_corr');
    reservationsBox = await Hive.openBox<Reservation>('res_corr');
    configBox = await Hive.openBox('config_corr');
    await configBox.putAll({'tabletId': 'TAB-CORR', 'isConfigured': true});
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    provider = PlaceProvider(
      placesBox,
      placeVisitsBox,
      reservationsBox,
      configBox,
      outbox: outbox,
      connectivityProbe: _OfflineProbe(),
    );
  });

  tearDown(() async {
    provider.dispose();
    await outbox.close();
    await Hive.close();
    await tempDir.delete(recursive: true);
  });

  group('cancelVisit', () {
    test('marca cancelled com motivo auditado em notes', () async {
      seedVisit();
      await provider.cancelVisit('pv_1', 'registro duplicado');

      final v = placeVisitsBox.get('pv_1')!;
      expect(v.status, 'cancelled');
      expect(v.notes, contains('[CANCELADO] registro duplicado'));
    });

    test('preserva notes anteriores na trilha', () async {
      seedVisit(notes: 'grupo do guia João');
      await provider.cancelVisit('pv_1', 'desistiu');

      final v = placeVisitsBox.get('pv_1')!;
      expect(v.notes, contains('grupo do guia João'));
      expect(v.notes, contains('[CANCELADO] desistiu'));
    });

    test('sai da ocupacao e das contagens de hoje', () async {
      seedVisit();
      expect(provider.getCurrentOccupancy('place_1'), 4);
      expect(provider.totalPlaceVisitorsToday, 4);
      expect(provider.todayVisits, hasLength(1));

      await provider.cancelVisit('pv_1', 'erro');

      expect(provider.getCurrentOccupancy('place_1'), 0);
      expect(provider.totalPlaceVisitorsToday, 0);
      expect(provider.todayVisits, isEmpty);
    });

    test('enfileira upsert na outbox para o sync propagar', () async {
      seedVisit();
      await provider.cancelVisit('pv_1', 'erro');

      final pending = await outbox.pendingBatch();
      final mutation = pending.firstWhere(
        (m) => m.entityType == 'place_visit' && m.entityId == 'pv_1',
      );
      expect(mutation.payload['status'], 'cancelled');
    });

    test('#322 desfaz cancelamento dentro de 30 s com trilha', () async {
      seedVisit(notes: 'nota original');
      await provider.cancelVisit('pv_1', 'erro');
      expect(provider.canUndoCancel('pv_1'), isTrue);

      final ok = await provider.undoCancelVisit(
        'pv_1',
        actorId: 'operador:TAB-CORR',
      );

      expect(ok, isTrue);
      final v = placeVisitsBox.get('pv_1')!;
      expect(v.status, 'visiting');
      expect(v.notes, contains('nota original'));
      expect(v.notes, contains('cancelamento desfeito'));
      expect(provider.getCurrentOccupancy('place_1'), 4);
      // Segunda chamada: janela consumida, não desfaz de novo.
      expect(
        await provider.undoCancelVisit('pv_1', actorId: 'operador:TAB-CORR'),
        isFalse,
      );
    });

    test('visita inexistente e no-op silencioso', () async {
      await provider.cancelVisit('pv_inexistente', 'erro');
      expect(placeVisitsBox.get('pv_inexistente'), isNull);
    });
  });

  group('updateVisitDetails', () {
    test('corrige cidade de origem e pax sem tocar cronologia', () async {
      final original = seedVisit();
      final arrivalBefore = original.arrivalTime;

      await provider.updateVisitDetails(
        'pv_1',
        paxQty: 7,
        originCity: 'São Paulo',
      );

      final v = placeVisitsBox.get('pv_1')!;
      expect(v.paxQty, 7);
      expect(v.originCity, 'São Paulo');
      expect(v.arrivalTime, arrivalBefore);
      expect(v.status, 'visiting');
    });

    test('campos omitidos preservam o valor anterior', () async {
      seedVisit(paxQty: 3, originCity: 'Taquaruçu');
      await provider.updateVisitDetails('pv_1', originCity: 'Porto Nacional');

      final v = placeVisitsBox.get('pv_1')!;
      expect(v.paxQty, 3);
      expect(v.originCity, 'Porto Nacional');
    });

    test('correcao reflete na ocupacao imediatamente', () async {
      seedVisit(paxQty: 2);
      expect(provider.getCurrentOccupancy('place_1'), 2);

      await provider.updateVisitDetails('pv_1', paxQty: 10);
      expect(provider.getCurrentOccupancy('place_1'), 10);
    });

    test('enfileira upsert com os dados corrigidos', () async {
      seedVisit();
      await provider.updateVisitDetails(
        'pv_1',
        paxQty: 5,
        originCity: 'Mateiros',
      );

      final pending = await outbox.pendingBatch();
      final mutation = pending.firstWhere(
        (m) => m.entityType == 'place_visit' && m.entityId == 'pv_1',
      );
      expect(mutation.payload['pax_qty'], 5);
      expect(mutation.payload['origin_city'], 'Mateiros');
    });
  });
}
