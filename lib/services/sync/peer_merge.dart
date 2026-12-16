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
