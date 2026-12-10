/// Serviço de programação do atrativo (EVT-1) — lê `place_events` do PB,
/// cacheia em Hive por place (mesmo padrão offline-first do cardápio) e
/// expõe as tags do dia para o painel operacional.
///
/// Offline: o painel renderiza os eventos da última sincronia — programação
/// do dia não muda por falta de sinal. Criação/edição é operação do gestor
/// e exige rede por natureza (escreve no servidor).
library;

import 'dart:convert';

import 'package:hive/hive.dart';
import 'package:pocketbase/pocketbase.dart';

import '../../models/place_event.dart';

class PlaceEventsService {
  static const String cacheBox = 'place_events_cache';

  final PocketBase pb;
  final Box<String>? _cache;

  PlaceEventsService({required this.pb, Box<String>? cache}) : _cache = cache;

  static Future<PlaceEventsService> open({required PocketBase pb}) async {
    Box<String>? cache;
    try {
      cache = await Hive.openBox<String>(cacheBox);
    } catch (_) {
      cache = null;
    }
    return PlaceEventsService(pb: pb, cache: cache);
  }

  /// Eventos ATIVOS do place — online lê do PB e renova o cache; offline
  /// cai no cache da última sincronia. Retorna `(eventos, offline)`.
  Future<({List<PlaceEvent> events, bool offline})> loadEvents(
    String placeId,
  ) async {
    try {
      final result = await pb
          .collection('place_events')
          .getList(
            page: 1,
            perPage: 100,
            filter: 'place_id = "$placeId" && active = true',
            sort: 'event_date,time_label',
          );
      final events = result.items
          .map((r) => PlaceEvent.fromJson(r.data))
          .toList();
      await _cache?.put(
        placeId,
        jsonEncode(events.map((e) => e.toJson()).toList()),
      );
      return (events: events, offline: false);
    } catch (_) {
      final cached = _cachedEvents(placeId);
      return (events: cached, offline: true);
    }
  }

  /// Somente as tags de HOJE — o que o painel renderiza.
  Future<({List<PlaceEvent> events, bool offline})> loadToday(
    String placeId,
  ) async {
    final result = await loadEvents(placeId);
    final today = result.events.where((e) => e.isToday).toList();
    return (events: today, offline: result.offline);
  }

  List<PlaceEvent> _cachedEvents(String placeId) {
    final raw = _cache?.get(placeId);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw) as List;
      return list
          .map((e) => PlaceEvent.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  /// Cria evento (gestor, online). `eventDate` no formato YYYY-MM-DD —
  /// default hoje (dia civil do atrativo).
  Future<PlaceEvent> createEvent({
    required String placeId,
    required String title,
    required String kind,
    String? eventDate,
    String timeLabel = '',
    String notes = '',
  }) async {
    final eventId =
        'ev_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}';
    final date = eventDate ?? PlaceEvent.todayKey();
    final body = {
      'event_id': eventId,
      'place_id': placeId,
      'title': title,
      'kind': kind,
      'event_date': date,
      'time_label': timeLabel,
      'notes': notes,
      'active': true,
      'created_at': DateTime.now().toUtc().toIso8601String(),
    };
    await pb.collection('place_events').create(body: body);
    final event = PlaceEvent(
      eventId: eventId,
      placeId: placeId,
      title: title,
      kind: kind,
      eventDate: date,
      timeLabel: timeLabel,
      notes: notes,
    );
    // cache otimista: o painel mostra a tag antes do próximo reload.
    final current = _cachedEvents(placeId);
    await _cache?.put(
      placeId,
      jsonEncode([...current, event].map((e) => e.toJson()).toList()),
    );
    return event;
  }

  /// Desativa (o painel para de exibir). Best-effort de cache: a próxima
  /// carga online converge.
  Future<void> deactivate(String placeId, String eventId) async {
    final result = await pb
        .collection('place_events')
        .getList(page: 1, perPage: 1, filter: 'event_id = "$eventId"');
    if (result.items.isNotEmpty) {
      await pb
          .collection('place_events')
          .update(result.items.first.id, body: {'active': false});
    }
    final remaining = _cachedEvents(placeId)
        .where((e) => e.eventId != eventId)
        .toList();
    await _cache?.put(
      placeId,
      jsonEncode(remaining.map((e) => e.toJson()).toList()),
    );
  }
}
