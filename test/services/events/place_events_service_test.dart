/// EVT-1 — programação do atrativo: cache offline, filtro do dia civil
/// (America/Sao_Paulo) e cache otimista da criação.
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:jalapao_monitor/models/place_event.dart';
import 'package:jalapao_monitor/services/events/place_events_service.dart';
import 'package:pocketbase/pocketbase.dart';

void main() {
  late Directory tempDir;
  late Box<String> cacheBox;

  setUpAll(() async {
    tempDir = await Directory.systemTemp.createTemp('evt_test');
    Hive.init(tempDir.path);
  });

  setUp(() async {
    cacheBox = await Hive.openBox<String>('place_events_cache_test');
  });

  tearDown(() async {
    await cacheBox.clear();
    await cacheBox.close();
  });

  PlaceEvent buildEvent({
    String eventId = 'ev_1',
    String kind = 'refeicao',
    String? eventDate,
    bool active = true,
  }) => PlaceEvent(
    eventId: eventId,
    placeId: 'pousada_x',
    title: 'Churrasco',
    kind: kind,
    eventDate: eventDate ?? PlaceEvent.todayKey(),
    timeLabel: '12h–14h',
    active: active,
  );

  test('offline: eventos caem no cache da ultima sincronia', () async {
    final svc = PlaceEventsService(
      pb: PocketBase('http://localhost:1'), // unreachable
      cache: cacheBox,
    );
    await cacheBox.put(
      'pousada_x',
      '[{"event_id":"ev_1","place_id":"pousada_x","title":"Churrasco",'
          '"kind":"refeicao","event_date":"${PlaceEvent.todayKey()}",'
          '"time_label":"12h","notes":"","active":true}]',
    );
    final result = await svc.loadEvents('pousada_x');
    expect(result.offline, isTrue);
    expect(result.events, hasLength(1));
    expect(result.events.single.title, 'Churrasco');
  });

  test('loadToday filtra pelo dia civil — evento de ontem nao aparece', () async {
    final svc = PlaceEventsService(
      pb: PocketBase('http://localhost:1'),
      cache: cacheBox,
    );
    final yesterday = DateTime.now().toUtc().subtract(
      const Duration(days: 1, hours: 3),
    );
    final yKey =
        '${yesterday.year.toString().padLeft(4, '0')}-'
        '${yesterday.month.toString().padLeft(2, '0')}-'
        '${yesterday.day.toString().padLeft(2, '0')}';
    final hoje = buildEvent(eventId: 'ev_hoje');
    await cacheBox.put(
      'pousada_x',
      '[{"event_id":"ev_hoje","place_id":"pousada_x","title":"Churrasco","kind":"refeicao","event_date":"${hoje.eventDate}","time_label":"","notes":"","active":true},'
          '{"event_id":"ev_ontem","place_id":"pousada_x","title":"Almoco de ontem","kind":"refeicao","event_date":"$yKey","time_label":"","notes":"","active":true}]',
    );
    final result = await svc.loadToday('pousada_x');
    expect(result.events, hasLength(1));
    expect(result.events.single.eventId, 'ev_hoje');
  });

  test('evento inativo nao vira tag mesmo no dia', () {
    final e = buildEvent(active: false);
    expect(e.isToday, isFalse);
    expect(buildEvent().isToday, isTrue);
  });

  test('todayKey e o dia civil de America/Sao_Paulo (UTC-3)', () {
    // 2026-12-10 01:30 UTC ainda e 09/12 no atrativo (22:30 do dia anterior).
    final utc = DateTime.utc(2026, 12, 10, 1, 30);
    expect(PlaceEvent.todayKey(utc), '2026-12-09');
    // 2026-12-10 03:30 UTC ja virou 10/12 em Sao Paulo.
    final utc2 = DateTime.utc(2026, 12, 10, 3, 30);
    expect(PlaceEvent.todayKey(utc2), '2026-12-10');
  });
}
