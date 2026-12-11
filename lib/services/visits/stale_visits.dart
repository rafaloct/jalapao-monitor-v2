/// Grupos do fervedouro esquecidos abertos de um dia anterior.
///
/// Decisão do mantenedor (2026-12-11): avisar e oferecer encerramento
/// marcado como *estimado*. Visto no T835: G-001 "na água" há 27 h e G-002
/// na fila há 28 h, inflando a lotação e a fila do dia seguinte.
///
/// Puro, sem Hive. "Dia" é o dia de Brasília (`utils/brt.dart`).
library;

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
  final dayEnd =
      brtDayStart(brtToday(start)).add(const Duration(days: 1, minutes: -1));
  final candidate = start.add(cycle);
  return candidate.isAfter(dayEnd) ? dayEnd : candidate;
}
