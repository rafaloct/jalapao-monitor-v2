import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/place_bath_cycle_event.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

Place _place({
  String id = 'plc_bath_000001',
  String type = 'fervedouro',
  int? bathCycleMinutes,
}) => Place(
  id: id,
  name: 'Fervedouro Teste',
  type: type,
  latitude: -10.4,
  longitude: -46.6,
  capacityTotal: 10,
  ownerName: 'Teste',
  contactPhone: '',
  status: 'active',
  isSynced: true,
  bathCycleMinutes: bathCycleMinutes,
);

/// #372/#370 — alteração auditada do ciclo: PATCH parcial somente com
/// `bath_cycle_minutes` + evento append-only, offline na outbox.
void main() {
  late Directory tempDir;
  late Box<Place> placesBox;
  late Box<PlaceVisit> placeVisitsBox;
  late Box<Reservation> reservationsBox;
  late Box configBox;
  late OutboxStore outbox;
  late PlaceProvider provider;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('bath_update_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
    if (!Hive.isAdapterRegistered(2)) {
      Hive.registerAdapter(PlaceVisitAdapter());
    }
    if (!Hive.isAdapterRegistered(3)) {
      Hive.registerAdapter(ReservationAdapter());
    }
    placesBox = await Hive.openBox<Place>('places_bath_update');
    placeVisitsBox = await Hive.openBox<PlaceVisit>('pvisits_bath_update');
    reservationsBox = await Hive.openBox<Reservation>('res_bath_update');
    configBox = await Hive.openBox('config_bath_update');
    await configBox.putAll({'tabletId': 'TAB-BATH', 'isConfigured': true});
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
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('collections da outbox: patch em places, evento append-only', () {
    expect(
      OutboxStore.collectionFor(OutboxStore.entityPlaceBathCycle),
      'places',
    );
    expect(
      OutboxStore.collectionFor(OutboxStore.entityPlaceBathCycleEvent),
      'place_bath_cycle_events',
    );
  });

  test(
    'altera offline: Hive atualizado + PATCH parcial e evento na outbox',
    () async {
      await placesBox.put('plc_bath_000001', _place());

      final changed = await provider.updateBathCycleMinutes(
        placeId: 'plc_bath_000001',
        minutes: 15,
        actorId: 'gerente@exemplo.org',
        actorRole: 'gerente',
        reason: 'pico de fim de semana',
      );

      expect(changed, isTrue);
      expect(placesBox.get('plc_bath_000001')!.bathCycleMinutes, 15);

      final pending = await outbox.pendingBatch();
      expect(pending, hasLength(2));

      final patch = pending.singleWhere(
        (op) => op.entityType == OutboxStore.entityPlaceBathCycle,
      );
      expect(patch.operation, OutboxStore.opUpdate);
      expect(patch.collection, 'places');
      expect(patch.entityId, 'plc_bath_000001');
      // Somente o ciclo — nenhum outro campo junto (#370).
      expect(patch.payload, {'bath_cycle_minutes': 15});

      final event = pending.singleWhere(
        (op) => op.entityType == OutboxStore.entityPlaceBathCycleEvent,
      );
      expect(event.operation, OutboxStore.opCreate);
      expect(event.collection, 'place_bath_cycle_events');
      expect(event.payload['place_id'], 'plc_bath_000001');
      // Sem valor anterior configurado: previous_value omitido (não 0).
      expect(event.payload.containsKey('previous_value'), isFalse);
      expect(event.payload['new_value'], 15);
      expect(event.payload['actor_id'], 'gerente@exemplo.org');
      expect(event.payload['actor_role'], 'gerente');
      expect(event.payload['source'], PlaceBathCycleEvent.sourceApp);
      expect(event.payload['reason'], 'pico de fim de semana');
      expect(
        DateTime.tryParse(event.payload['occurred_at'] as String),
        isNotNull,
      );
    },
  );

  test('segunda alteração registra previous_value e clampa 10–120', () async {
    await placesBox.put('plc_bath_000001', _place(bathCycleMinutes: 15));
    await provider.updateBathCycleMinutes(
      placeId: 'plc_bath_000001',
      minutes: 200,
      actorId: 'coord@exemplo.org',
      actorRole: 'coordenador',
    );

    expect(placesBox.get('plc_bath_000001')!.bathCycleMinutes, 120);
    final pending = await outbox.pendingBatch();
    final patch = pending.singleWhere(
      (op) => op.entityType == OutboxStore.entityPlaceBathCycle,
    );
    expect(patch.payload, {'bath_cycle_minutes': 120});
    final event = pending.singleWhere(
      (op) => op.entityType == OutboxStore.entityPlaceBathCycleEvent,
    );
    expect(event.payload['previous_value'], 15);
    expect(event.payload['new_value'], 120);
    expect(event.payload.containsKey('reason'), isFalse);
  });

  test('sem mudança não enfileira patch nem evento', () async {
    await placesBox.put('plc_bath_000001', _place(bathCycleMinutes: 15));
    final changed = await provider.updateBathCycleMinutes(
      placeId: 'plc_bath_000001',
      minutes: 15,
      actorId: 'gerente@exemplo.org',
      actorRole: 'gerente',
    );
    expect(changed, isFalse);
    expect(await outbox.pendingBatch(), isEmpty);
  });

  test('recusa não-fervedouro, ator vazio e local inexistente', () async {
    await placesBox.put(
      'plc_bath_000002',
      _place(id: 'plc_bath_000002', type: 'pousada'),
    );
    await expectLater(
      provider.updateBathCycleMinutes(
        placeId: 'plc_bath_000002',
        minutes: 15,
        actorId: 'gerente@exemplo.org',
        actorRole: 'gerente',
      ),
      throwsArgumentError,
    );
    await placesBox.put('plc_bath_000001', _place());
    await expectLater(
      provider.updateBathCycleMinutes(
        placeId: 'plc_bath_000001',
        minutes: 15,
        actorId: ' ',
        actorRole: 'gerente',
      ),
      throwsArgumentError,
    );
    await expectLater(
      provider.updateBathCycleMinutes(
        placeId: 'plc_inexistente',
        minutes: 15,
        actorId: 'gerente@exemplo.org',
        actorRole: 'gerente',
      ),
      throwsArgumentError,
    );
    expect(await outbox.pendingBatch(), isEmpty);
  });

  test(
    'updatePlace/addPlace não mudam o ciclo fora do fluxo auditado',
    () async {
      await placesBox.put('plc_bath_000001', _place());
      await expectLater(
        provider.updatePlace(_place(bathCycleMinutes: 15)),
        throwsArgumentError,
      );
      await expectLater(
        provider.addPlace(_place(bathCycleMinutes: 15)),
        throwsArgumentError,
      );
      expect(placesBox.get('plc_bath_000001')!.bathCycleMinutes, isNull);
      expect(await outbox.pendingBatch(), isEmpty);
    },
  );

  test('evento serializa previous/new clampados e omite vazios', () {
    final event = PlaceBathCycleEvent(
      id: 'evt_bath_000001',
      placeId: 'plc_bath_000001',
      previousValue: 0,
      newValue: 5,
      actorId: 'gerente@exemplo.org',
      actorRole: 'gerente',
      reason: '  ',
      occurredAt: DateTime.utc(2026, 12, 19, 11),
    );
    final json = event.toJson();
    expect(json.containsKey('previous_value'), isFalse);
    expect(json['new_value'], 10);
    expect(json.containsKey('reason'), isFalse);
    expect(json['occurred_at'], '2026-12-19T11:00:00.000Z');
  });
}
