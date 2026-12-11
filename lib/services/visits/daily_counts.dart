/// Contagens do dia civil de um atrativo (contador cachoeira/atrativos).
///
/// "Hoje" é o dia de Brasília (`utils/brt.dart`), independente do fuso do
/// aparelho. Puro — sem Hive — para ser testável.
library;

import '../../models/place_visit.dart';
import '../../utils/brt.dart';

bool _arrivedToday(PlaceVisit v, DateTime now) =>
    inBrtDay(v.arrivalTime, brtToday(now));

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
