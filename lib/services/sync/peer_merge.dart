/// Fusão de registros vindos de outros tablets do mesmo local (MULTI-01).
///
/// Decisão do mantenedor (2026-12-11): mais de um tablet/operador por local.
/// Cada tablet continua offline-first e dono do que cria; a cada ciclo ele
/// baixa do servidor os grupos do local ativo e funde aqui. Regras:
/// - status nunca regride (fila→agua→concluido; queued→visiting→exited);
/// - mudança local ainda não enviada não é sobrescrita por um remoto do
///   mesmo estágio (o envio dela vai chegar ao servidor);
/// - `removido` remoto apaga o grupo local.
///
/// Puro, sem Hive nem rede.
library;

import '../../models/tourist_origin.dart';
import '../../models/place_visit.dart';
import '../../models/reservation.dart';
import '../../models/visit.dart';

/// O que fazer com um registro remoto diante do local de mesmo id.
enum PeerAction { insert, replace, delete, keep }

int visitRank(String status) => switch (status) {
  'fila' => 0,
  'agua' => 1,
  'concluido' => 2,
  'removido' => 3,
  _ => -1,
};

int placeVisitRank(String status) => switch (status) {
  'queued' => 0,
  'visiting' => 1,
  'exited' => 2,
  'cancelled' => 3,
  _ => -1,
};

/// reserva → no_local → concluida; cancelada é terminal a partir de
/// qualquer estágio aberto (mesmo peso de concluida: ver
/// [decideReservation] para o empate entre terminais).
int reservationRank(String status) => switch (status) {
  'reserva' => 0,
  'no_local' => 1,
  'concluida' => 2,
  'cancelada' => 2,
  _ => -1,
};

PeerAction _decide({
  required bool hasLocal,
  required bool localSynced,
  required int localRank,
  required int remoteRank,
  required bool remoteRemoved,
  required bool differs,
  bool remoteCorrection = false,
}) {
  if (!hasLocal) return remoteRemoved ? PeerAction.keep : PeerAction.insert;
  if (remoteRemoved) return PeerAction.delete;
  if (remoteRank > localRank) return PeerAction.replace;
  // Nunca regride — salvo correção explícita (ex.: saída desfeita), que
  // vem marcada em `notes` e só vale sobre cópia já sincronizada.
  if (remoteRank < localRank) {
    return remoteCorrection && localSynced
        ? PeerAction.replace
        : PeerAction.keep;
  }
  // Mesmo estágio: servidor vence só se o local já foi enviado.
  return localSynced && differs ? PeerAction.replace : PeerAction.keep;
}

/// Marca de correção humana que autoriza regredir o status nos colegas.
const correctionMark = '[CORRECAO]';

bool isCorrection(String? notes) => (notes ?? '').contains(correctionMark);

/// Último carimbo de correção em [notes] (da marca até o próximo ` | `).
String? lastCorrectionStamp(String? notes) {
  final n = notes ?? '';
  final i = n.lastIndexOf(correctionMark);
  if (i < 0) return null;
  final end = n.indexOf(' | ', i);
  return end < 0 ? n.substring(i) : n.substring(i, end);
}

/// O colega traz uma correção que este tablet ainda não viu.
bool isNewCorrection(String? remoteNotes, String? localNotes) {
  final stamp = lastCorrectionStamp(remoteNotes);
  return stamp != null && !(localNotes ?? '').contains(stamp);
}

PeerAction decideVisit(Visit? local, Visit remote) => _decide(
  hasLocal: local != null,
  localSynced: local?.isSynced ?? true,
  localRank: local == null ? -1 : visitRank(local.status),
  remoteRank: visitRank(remote.status),
  remoteRemoved: remote.status == 'removido',
  differs:
      local != null &&
      (local.paxQty != remote.paxQty ||
          !_same(local.entryTime, remote.entryTime) ||
          !_same(local.exitTime, remote.exitTime)),
);

PeerAction decidePlaceVisit(PlaceVisit? local, PlaceVisit remote) => _decide(
  hasLocal: local != null,
  localSynced: local?.isSynced ?? true,
  localRank: local == null ? -1 : placeVisitRank(local.status),
  remoteRank: placeVisitRank(remote.status),
  remoteRemoved: false,
  remoteCorrection: isNewCorrection(remote.notes, local?.notes),
  differs:
      local != null &&
      (local.paxQty != remote.paxQty ||
          !_same(local.entryTime, remote.entryTime) ||
          !_same(local.exitTime, remote.exitTime)),
);

/// Fusão de reservas entre tablets do mesmo local. Sem isto a reserva
/// criada/check-in/cancelada num tablet nunca aparecia no outro: o
/// sync de reservations era só push (outbox/`_syncReservations`).
PeerAction decideReservation(Reservation? local, Reservation remote) {
  // Terminais divergentes (concluida × cancelada): o primeiro desfecho
  // visto neste tablet fica — sobrescrever apagaria saída/cancelamento
  // já registrado; a divergência é para resolução humana, não do merge.
  if (local != null &&
      reservationRank(local.status) == 2 &&
      reservationRank(remote.status) == 2 &&
      local.status != remote.status) {
    return PeerAction.keep;
  }
  return _decide(
    hasLocal: local != null,
    localSynced: local?.isSynced ?? true,
    localRank: local == null ? -1 : reservationRank(local.status),
    remoteRank: reservationRank(remote.status),
    remoteRemoved: false,
    // Check-out desfeito no colega (concluida → no_local) só regride
    // aqui com a marca de correção, igual a `place_visits`.
    remoteCorrection: isNewCorrection(remote.notes, local?.notes),
    differs: local != null && _reservationDiffers(local, remote),
  );
}

bool _reservationDiffers(Reservation a, Reservation b) =>
    a.placeId != b.placeId ||
    a.paxQty != b.paxQty ||
    a.guestName != b.guestName ||
    a.contactPhone != b.contactPhone ||
    !_same(a.scheduledTime, b.scheduledTime) ||
    !_same(a.arrivalTime, b.arrivalTime) ||
    !_same(a.exitTime, b.exitTime) ||
    a.notes != b.notes ||
    a.tabletId != b.tabletId ||
    a.isEstimated != b.isEstimated ||
    a.originCity != b.originCity ||
    a.tableLabel != b.tableLabel ||
    a.channel != b.channel ||
    a.dailyRateCents != b.dailyRateCents ||
    a.nights != b.nights ||
    a.paymentRefDiaria != b.paymentRefDiaria ||
    a.paymentMethodDiaria != b.paymentMethodDiaria ||
    !_same(a.diariaPaidAt, b.diariaPaidAt) ||
    a.originsJson != b.originsJson;

/// Mesmo instante (DateTime `==` também compara o fuso: local ≠ UTC).
bool _same(DateTime? a, DateTime? b) =>
    a == null ? b == null : b != null && a.isAtSameMomentAs(b);

DateTime? _ts(Object? v) {
  if (v is! String || v.isEmpty) return null;
  return DateTime.tryParse(v);
}

/// Registro `visits` do PocketBase → [Visit] já marcado como sincronizado.
Visit visitFromRemote(Map<String, dynamic> j) => Visit(
  id: j['id'] as String,
  paxQty: (j['pax_qty'] as num?)?.toInt() ?? 0,
  status: j['status'] as String? ?? 'fila',
  arrivalTime: _ts(j['arrival_time']) ?? DateTime.now(),
  entryTime: _ts(j['entry_time']),
  exitTime: _ts(j['exit_time']),
  isSynced: true,
  atrativo: j['atrativo'] as String? ?? '',
  tabletId: j['tablet_id'] as String? ?? '',
  groupId: j['group_id'] as String? ?? '',
  capacityLimit: (j['capacity_limit'] as num?)?.toInt() ?? 0,
  groupName: (j['group_name'] as String?)?.isEmpty ?? true
      ? null
      : j['group_name'] as String,
  originCity: (j['origin_city'] as String?)?.isEmpty ?? true
      ? null
      : j['origin_city'] as String,
  originsJson: TouristOrigins.encode(TouristOrigins.decode(j['origins'])),
  placeId: (j['place_id'] as String?)?.isEmpty ?? true
      ? null
      : j['place_id'] as String,
);

/// Registro `place_visits` do PocketBase → [PlaceVisit] sincronizado.
PlaceVisit placeVisitFromRemote(Map<String, dynamic> j) =>
    PlaceVisit.fromJson(j).copyWith(isSynced: true);

String? _opt(Object? v) => v is String && v.trim().isNotEmpty ? v : null;

int? _posInt(Object? v) {
  final n = (v as num?)?.toInt();
  return n == null || n <= 0 ? null : n;
}

/// Registro `reservations` do PocketBase → [Reservation] sincronizada
/// (não reentra na outbox). Campos opcionais vazios do PB viram `null`,
/// como o app os grava localmente.
Reservation reservationFromRemote(Map<String, dynamic> j) => Reservation(
  id: j['id'] as String,
  placeId: j['place_id'] as String? ?? '',
  paxQty: (j['pax_qty'] as num?)?.toInt() ?? 0,
  guestName: j['guest_name'] as String? ?? '',
  contactPhone: _opt(j['contact_phone']),
  scheduledTime:
      _ts(j['scheduled_time']) ?? _ts(j['arrival_time']) ?? DateTime.now(),
  arrivalTime: _ts(j['arrival_time']),
  exitTime: _ts(j['exit_time']),
  status: j['status'] as String? ?? 'reserva',
  notes: _opt(j['notes']),
  tabletId: _opt(j['tablet_id']),
  isSynced: true,
  isEstimated: j['is_estimated'] == true,
  originCity: _opt(j['origin_city']),
  tableLabel: _opt(j['table_label']),
  channel: _opt(j['channel']),
  // PB devolve 0 para número não gravado; diária/noites 0 = ausente.
  dailyRateCents: _posInt(j['daily_rate_cents']),
  nights: _posInt(j['nights']),
  paymentRefDiaria: _opt(j['payment_ref_diaria']),
  paymentMethodDiaria: _opt(j['payment_method_diaria']),
  diariaPaidAt: _ts(j['diaria_paid_at']),
  originsJson: TouristOrigins.encode(TouristOrigins.decode(j['origins'])),
);
