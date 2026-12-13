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

class _OfflineProbe implements ConnectivityProbe {
  @override
  Future<bool> isOnline() async => false;

  @override
  Stream<bool> get onReconnected => const Stream<bool>.empty();
}

/// Reservas de hospedagem: hóspede da noite não é "esquecido", e desfazer
/// check-out não pode perder mesa, origem, canal nem diária.
void main() {
  late Directory tempDir;
  late Box<Place> placesBox;
  late Box<Reservation> reservationsBox;
  late OutboxStore outbox;
  late PlaceProvider provider;

  Place place(String id, String type) => Place(
    id: id,
    name: 'Local $id',
    type: type,
    latitude: -10.4,
    longitude: -46.6,
    capacityTotal: 20,
    ownerName: 'Teste',
    contactPhone: '',
    status: 'active',
  );

  Reservation seed(
    String id,
    String placeId,
    DateTime arrival, {
    int? nights = 1,
  }) {
    final r = Reservation(
      id: id,
      placeId: placeId,
      paxQty: 3,
      guestName: 'G-0$id',
      scheduledTime: arrival,
      arrivalTime: arrival,
      status: 'no_local',
      tableLabel: 'Quarto 2',
      originCity: 'Palmas',
      channel: 'online',
      dailyRateCents: 18000,
      nights: nights,
    );
    reservationsBox.put(id, r);
    return r;
  }

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('res_stale_hive');
    Hive.init(tempDir.path);
    if (!Hive.isAdapterRegistered(1)) Hive.registerAdapter(PlaceAdapter());
    if (!Hive.isAdapterRegistered(2)) Hive.registerAdapter(PlaceVisitAdapter());
    if (!Hive.isAdapterRegistered(3)) {
      Hive.registerAdapter(ReservationAdapter());
    }
    placesBox = await Hive.openBox<Place>('places_rs');
    final pv = await Hive.openBox<PlaceVisit>('pvisits_rs');
    reservationsBox = await Hive.openBox<Reservation>('res_rs');
    final configBox = await Hive.openBox('config_rs');
    await configBox.putAll({'tabletId': 'TAB-RS', 'isConfigured': true});
    await placesBox.put('pousada', place('pousada', 'pousada'));
    await placesBox.put('rest', place('rest', 'restaurante'));
    outbox = OutboxStore.onExecutor(
      NativeDatabase.memory(setup: AppDatabase.applyPragmas),
    );
    provider = PlaceProvider(
      placesBox,
      pv,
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

  test('hóspede que chegou há 6 h não aparece como esquecido', () {
    seed('1', 'pousada', DateTime.now().subtract(const Duration(hours: 6)));
    expect(provider.staleCheckIns('pousada'), isEmpty);
  });

  test('restaurante há 6 h continua no alerta', () {
    seed(
      '2',
      'rest',
      DateTime.now().subtract(const Duration(hours: 6)),
      nights: null,
    );
    expect(provider.staleCheckIns('rest').map((r) => r.id), ['2']);
  });

  test('encerrar estimado grava o check-out previsto, não o clique', () async {
    final arrival = DateTime.now().subtract(const Duration(days: 3));
    seed('3', 'pousada', arrival);
    expect(await provider.closeStaleCheckInsEstimated('pousada'), 1);
    final r = reservationsBox.get('3')!;
    expect(r.status, 'concluida');
    expect(r.isEstimated, isTrue);
    expect(
      r.exitTime!.isBefore(DateTime.now().subtract(const Duration(days: 1))),
      isTrue,
      reason: 'saída no check-out do dia seguinte à chegada',
    );
  });

  test('desfazer check-out preserva mesa, origem, canal e diária', () async {
    seed('4', 'pousada', DateTime.now().subtract(const Duration(hours: 1)));
    await provider.checkOut('4');
    await provider.undoCheckOut('4');
    final r = reservationsBox.get('4')!;
    expect(r.status, 'no_local');
    expect(r.exitTime, isNull);
    expect(r.tableLabel, 'Quarto 2');
    expect(r.originCity, 'Palmas');
    expect(r.channel, 'online');
    expect(r.dailyRateCents, 18000);
    expect(r.nights, 1);
  });
}
