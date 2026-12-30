import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/db/app_database.dart';
import 'package:jalapao_monitor/db/outbox_store.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/providers/place_provider.dart';
import 'package:jalapao_monitor/providers/visit_provider.dart';
import 'package:jalapao_monitor/services/sync_service.dart';

class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

Place _place(String id, {int? bathCycleMinutes}) => Place(
  id: id,
  name: 'Fervedouro $id',
  type: 'fervedouro',
  latitude: -10.4,
  longitude: -46.6,
  capacityTotal: 10,
  ownerName: 'Teste',
  contactPhone: '',
  status: 'active',
  bathCycleMinutes: bathCycleMinutes,
);

/// #372 — inicialização do ciclo do turno a partir de
/// `place.bathCycleMinutes ?? 20` (ADR 0004), offline.
void main() {
  late Directory tempDir;
  late Box<Visit> visitsBox;
  late Box<Place> placesBox;
  late Box configBox;
  late OutboxStore outbox;
  late VisitProvider provider;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('bath_cycle_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(0)) Hive.registerAdapter(VisitAdapter());
    Hive.registerAdapter(PlaceAdapter(), override: true);
    visitsBox = await Hive.openBox<Visit>('visits_bath');
    placesBox = await Hive.openBox<Place>('places_bath');
    configBox = await Hive.openBox('config_bath');
    await configBox.putAll({
      'atrativo': 'Fervedouro Teste',
      'tabletId': 'TAB-BATH',
      'poolCapacity': 10,
      'photoBufferMinutes': 7,
      'sessionDate': '2026-12-19T08:00:00.000',
      'isConfigured': true,
    });
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    provider = VisitProvider(
      visitsBox,
      configBox,
      outbox: outbox,
      placesBox: placesBox,
      connectivityProbe: _OfflineProbe(),
    );
  });

  tearDown(() async {
    provider.dispose();
    await outbox.close();
    await Hive.close();
    if (await tempDir.exists()) await tempDir.delete(recursive: true);
  });

  test('inicializa do ciclo configurado e não toca o buffer local', () async {
    await provider.initializeBathCycleForPlace(
      _place('plc_a', bathCycleMinutes: 15),
    );
    expect(provider.bathTimeMinutes, 15);
    expect(provider.photoBufferMinutes, 7);
    expect(provider.effectiveCycleMinutes, 22);
  });

  test('sem ciclo configurado (null) inicializa no fallback 20', () async {
    await provider.initializeBathCycleForPlace(_place('plc_a'));
    expect(provider.bathTimeMinutes, 20);
    expect(provider.photoBufferMinutes, 7);
  });

  test('inicialização clampa na faixa configurada 10–120', () async {
    await provider.initializeBathCycleForPlace(
      _place('plc_a', bathCycleMinutes: 5),
    );
    expect(provider.bathTimeMinutes, 10);

    await provider.initializeBathCycleForPlace(
      _place('plc_b', bathCycleMinutes: 200),
    );
    expect(provider.bathTimeMinutes, 120);
  });

  test('mesma sessão preserva o ajuste rápido do operador', () async {
    final place = _place('plc_a', bathCycleMinutes: 15);
    await provider.initializeBathCycleForPlace(place);
    await provider.saveBathCycle(bathTimeMinutes: 30, photoBufferMinutes: 3);

    // Reabrir o dashboard no mesmo turno não volta ao valor configurado.
    await provider.initializeBathCycleForPlace(place);
    expect(provider.bathTimeMinutes, 30);
    expect(provider.photoBufferMinutes, 3);
  });

  test('novo turno reinicializa do valor configurado', () async {
    final place = _place('plc_a', bathCycleMinutes: 15);
    await provider.initializeBathCycleForPlace(place);
    await provider.saveBathCycle(bathTimeMinutes: 30, photoBufferMinutes: 3);

    await configBox.put('sessionDate', '2026-12-20T08:00:00.000');
    await provider.initializeBathCycleForPlace(place);
    expect(provider.bathTimeMinutes, 15);
    // Buffer de fotos continua o ajuste local do tablet.
    expect(provider.photoBufferMinutes, 3);
  });

  test('trocar de local reinicializa do ciclo daquele local', () async {
    await provider.initializeBathCycleForPlace(
      _place('plc_a', bathCycleMinutes: 15),
    );
    await provider.saveBathCycle(bathTimeMinutes: 30, photoBufferMinutes: 3);
    await provider.initializeBathCycleForPlace(_place('plc_b'));
    expect(provider.bathTimeMinutes, 20);
  });

  test(
    'sem ajuste local, getter lê o ciclo do local ativo (offline)',
    () async {
      await placesBox.put('plc_a', _place('plc_a', bathCycleMinutes: 25));
      await configBox.put('activeSessionPlaceId', 'plc_a');
      expect(provider.bathTimeMinutes, 25);

      await placesBox.put('plc_b', _place('plc_b'));
      await configBox.put('activeSessionPlaceId', 'plc_b');
      expect(provider.bathTimeMinutes, 20);

      await configBox.delete('activeSessionPlaceId');
      expect(provider.bathTimeMinutes, 20);
    },
  );

  test('ajuste local existente vence o ciclo configurado no getter', () async {
    await placesBox.put('plc_a', _place('plc_a', bathCycleMinutes: 25));
    await configBox.put('activeSessionPlaceId', 'plc_a');
    await configBox.put('bathTimeMinutes', 12);
    expect(provider.bathTimeMinutes, 12);
  });

  group('sync-down — ciclo configurado chega ao tablet já salvo', () {
    test('configurar/alterar/limpar no servidor marca mudança remota', () {
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place('plc_a'),
          _place('plc_a', bathCycleMinutes: 15),
        ),
        isTrue,
      );
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place('plc_a', bathCycleMinutes: 15),
          _place('plc_a', bathCycleMinutes: 30),
        ),
        isTrue,
      );
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place('plc_a', bathCycleMinutes: 15),
          _place('plc_a'),
        ),
        isTrue,
      );
      expect(
        PlaceProvider.remoteFieldsChanged(
          _place('plc_a', bathCycleMinutes: 15),
          _place('plc_a', bathCycleMinutes: 15),
        ),
        isFalse,
      );
    });
  });
}
