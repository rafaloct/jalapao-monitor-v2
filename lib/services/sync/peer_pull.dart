/// Baixa do servidor os grupos do local ativo — de todos os tablets — e
/// funde no Hive local com as regras de `peer_merge.dart` (MULTI-01).
///
/// Inclui os registros deste próprio tablet: um colega pode ter liberado
/// um grupo criado aqui. Janela: grupos abertos de qualquer dia + o que
/// mudou nos últimos 2 dias (para propagar saídas e remoções recentes).
library;

import 'package:hive/hive.dart';

import '../../models/place_visit.dart';
import '../../models/reservation.dart';
import '../../models/visit.dart';
import '../../utils/brt.dart';
import 'peer_merge.dart';

/// `(collection, filter, params)` → registros como mapas (com `id`).
typedef RemoteFetch = Future<List<Map<String, dynamic>>> Function(
  String collection,
  String filter,
  Map<String, dynamic> params,
);

class PeerPullResult {
  final int inserted;
  final int replaced;
  final int deleted;

  const PeerPullResult(this.inserted, this.replaced, this.deleted);

  bool get changed => inserted + replaced + deleted > 0;
}

class PeerPuller {
  final RemoteFetch fetch;
  final Box<Visit>? visitsBox;
  final Box<PlaceVisit>? placeVisitsBox;
  final Box<Reservation>? reservationsBox;

  PeerPuller({
    required this.fetch,
    this.visitsBox,
    this.placeVisitsBox,
    this.reservationsBox,
  });

  /// Início da janela de mudanças recentes, no formato de data do PB.
  static String sinceParam(DateTime now) {
    final start = brtDayStart(brtToday(now))
        .subtract(const Duration(days: 2))
        .toUtc();
    String two(int v) => v.toString().padLeft(2, '0');
    return '${start.year}-${two(start.month)}-${two(start.day)} '
        '${two(start.hour)}:${two(start.minute)}:00.000Z';
  }

  /// Fervedouro legado: `visits` identifica o local pelo nome (`atrativo`).
  Future<PeerPullResult> pullVisits(String atrativo, {DateTime? now}) async {
    final box = visitsBox;
    if (box == null || atrativo.trim().isEmpty) {
      return const PeerPullResult(0, 0, 0);
    }
    final rows = await fetch(
      'visits',
      'atrativo = {:a} && (status = "fila" || status = "agua" || '
          'arrival_time >= {:since})',
      {'a': atrativo, 'since': sinceParam(now ?? DateTime.now())},
    );
    var ins = 0, rep = 0, del = 0;
    for (final row in rows) {
      final remote = visitFromRemote(row);
      final local = box.get(remote.id);
      switch (decideVisit(local, remote)) {
        case PeerAction.insert:
          await box.put(remote.id, remote);
          ins++;
        case PeerAction.replace:
          await box.put(remote.id, remote);
          rep++;
        case PeerAction.delete:
          await box.delete(remote.id);
          del++;
        case PeerAction.keep:
          break;
      }
    }
    return PeerPullResult(ins, rep, del);
  }

  /// Contador (cachoeira/atrativos): `place_visits` por `place_id`.
  Future<PeerPullResult> pullPlaceVisits(
    String placeId, {
    DateTime? now,
  }) async {
    final box = placeVisitsBox;
    if (box == null || placeId.isEmpty) return const PeerPullResult(0, 0, 0);
    final rows = await fetch(
      'place_visits',
      'place_id = {:p} && (status = "visiting" || status = "queued" || '
          'arrival_time >= {:since})',
      {'p': placeId, 'since': sinceParam(now ?? DateTime.now())},
    );
    var ins = 0, rep = 0;
    for (final row in rows) {
      final remote = placeVisitFromRemote(row);
      final local = box.get(remote.id);
      switch (decidePlaceVisit(local, remote)) {
        case PeerAction.insert:
          await box.put(remote.id, remote);
          ins++;
        case PeerAction.replace:
          await box.put(remote.id, remote);
          rep++;
        case PeerAction.delete:
        case PeerAction.keep:
          break;
      }
    }
    return PeerPullResult(ins, rep, 0);
  }

  /// Reservas do local ativo, de todos os tablets. Janela: `no_local`
  /// de qualquer dia (hospedagem longa) + o que está agendado/chegou/
  /// saiu desde [sinceParam] — cobre reserva futura, check-in/out e
  /// cancelamento recentes do colega, sem baixar no-show antigo para
  /// sempre. Sem isto o segundo tablet só via as próprias reservas:
  /// o sync de `reservations` era só push.
  Future<PeerPullResult> pullReservations(
    String placeId, {
    DateTime? now,
  }) async {
    final box = reservationsBox;
    if (box == null || placeId.isEmpty) return const PeerPullResult(0, 0, 0);
    final rows = await fetch(
      'reservations',
      'place_id = {:p} && (status = "no_local" || '
          'scheduled_time >= {:since} || arrival_time >= {:since} || '
          'exit_time >= {:since})',
      {'p': placeId, 'since': sinceParam(now ?? DateTime.now())},
    );
    var ins = 0, rep = 0;
    for (final row in rows) {
      final remote = reservationFromRemote(row);
      final local = box.get(remote.id);
      switch (decideReservation(local, remote)) {
        case PeerAction.insert:
          await box.put(remote.id, remote);
          ins++;
        case PeerAction.replace:
          await box.put(remote.id, remote);
          rep++;
        case PeerAction.delete:
        case PeerAction.keep:
          break;
      }
    }
    return PeerPullResult(ins, rep, 0);
  }
}
