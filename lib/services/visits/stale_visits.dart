/// Grupos do fervedouro esquecidos abertos de um dia anterior.
///
/// Decisão do mantenedor (2026-12-11): avisar e oferecer encerramento
/// marcado como *estimado*. Visto no T835: G-001 "na água" há 27 h e G-002
/// na fila há 28 h, inflando a lotação e a fila do dia seguinte.
///
/// Puro, sem Hive. "Dia" é o dia de Brasília (`utils/brt.dart`).
library;

import '../../models/manual_adjustment_event.dart';
import '../../models/place_visit.dart';
import '../../models/visit.dart';
import '../../utils/brt.dart';

/// Instante que define o dia do grupo: entrada na água, ou chegada à fila.
DateTime _anchor(Visit v) => v.entryTime ?? v.arrivalTime;

/// O grupo continua aberto (fila/água) mas começou num dia BRT anterior.
bool isStaleVisit(Visit v, DateTime now) =>
    (v.status == 'fila' || v.status == 'agua') &&
    brtDayKey(_anchor(v)).compareTo(brtDayKey(now)) < 0;

/// Saída estimada de um grupo esquecido na água: entrada + ciclo de banho,
/// sem passar do último minuto do dia BRT da entrada (o grupo não pode
/// "sair" num dia em que não estava lá).
DateTime estimatedExit(Visit v, Duration cycle) {
  final start = _anchor(v);
  final dayEnd = brtDayStart(brtToday(start))
      .add(const Duration(days: 1, minutes: -1));
  final candidate = start.add(cycle);
  return candidate.isAfter(dayEnd) ? dayEnd : candidate;
}

// ── Contador (cachoeira/atrativos): mesma regra para `place_visits` ──────

DateTime _pvAnchor(PlaceVisit v) => v.entryTime ?? v.arrivalTime;

/// Grupo do contador aberto (chegou/no atrativo) desde um dia BRT anterior.
/// Com vários tablets por local (MULTI-01) os esquecidos de qualquer tablet
/// passam a aparecer em todos — visto no staging: grupos de 18/11 e 08/12
/// ainda "no local" da Cachoeira do Formiga.
bool isStalePlaceVisit(PlaceVisit v, DateTime now) =>
    (v.status == 'visiting' || v.status == 'queued') &&
    brtDayKey(_pvAnchor(v)).compareTo(brtDayKey(now)) < 0;

/// Permanência típica do local: mediana das visitas concluídas (≥ 5
/// amostras, entre 5 min e 12 h); senão [fallback].
///
/// [estimatedIds] são as visitas encerradas como *estimado*: a saída delas
/// foi calculada com esta mesma mediana, então contá-las faria a métrica
/// confirmar a si mesma a cada encerramento. Ficam fora da amostra.
Duration typicalStay(
  Iterable<PlaceVisit> history, {
  Duration fallback = const Duration(hours: 2),
  Set<String> estimatedIds = const {},
}) {
  final mins = <int>[
    for (final v in history)
      if (v.status == 'exited' &&
          v.exitTime != null &&
          !estimatedIds.contains(v.id))
        v.exitTime!.difference(_pvAnchor(v)).inMinutes,
  ].where((m) => m >= 5 && m <= 720).toList()..sort();
  if (mins.length < 5) return fallback;
  return Duration(minutes: mins[mins.length ~/ 2]);
}

/// Ids das visitas encerradas como estimado (ajuste `saida_nao_registrada`
/// com `targetVisitId`), para excluir das médias de permanência.
Set<String> estimatedExitVisitIds(Iterable<ManualAdjustmentEvent> events) => {
  for (final e in events)
    if (e.reasonCategory == ManualAdjustmentReasonCategory.missedExit &&
        (e.targetVisitId ?? '').isNotEmpty)
      e.targetVisitId!,
};

/// Saída estimada: início + permanência típica, até 23:59 BRT do mesmo dia.
DateTime estimatedPlaceExit(PlaceVisit v, Duration stay) {
  final start = _pvAnchor(v);
  final dayEnd = brtDayStart(brtToday(start))
      .add(const Duration(days: 1, minutes: -1));
  final candidate = start.add(stay);
  return candidate.isAfter(dayEnd) ? dayEnd : candidate;
}
