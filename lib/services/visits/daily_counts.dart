/// Contagens do dia civil de um atrativo (contador cachoeira/atrativos).
///
/// O dia é o dia local do tablet (BRT nos tablets de campo), como o restante
/// das telas de operação. Puro — sem Hive — para ser testável.
library;

import '../../models/place_visit.dart';

DateTime _dayStart(DateTime now) => DateTime(now.year, now.month, now.day);

bool _arrivedToday(PlaceVisit v, DateTime now) {
  final start = _dayStart(now);
  return !v.arrivalTime.isBefore(start) &&
      v.arrivalTime.isBefore(start.add(const Duration(days: 1)));
}

/// Grupos que saíram e chegaram hoje — o histórico do dia na tela.
List<PlaceVisit> exitedToday(Iterable<PlaceVisit> visits, DateTime now) =>
    visits
        .where((v) => v.status == 'exited' && _arrivedToday(v, now))
        .toList();

/// Visitantes do dia (presentes + saídos que chegaram hoje). É o número
/// comparado à cota diária: antes somava as saídas de todos os dias e a
/// cota parecia estourada depois de alguns dias de uso do tablet.
int paxToday(Iterable<PlaceVisit> visits, DateTime now) => visits
    .where(
      (v) =>
          (v.status == 'visiting' || v.status == 'exited') &&
          _arrivedToday(v, now),
    )
    .fold<int>(0, (s, v) => s + v.paxQty);
