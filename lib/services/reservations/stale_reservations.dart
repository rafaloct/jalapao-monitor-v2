/// Check-ins de reserva sem check-out: quando avisar e que saída estimar.
///
/// Antes valia uma régua só (mais de 4 h no local) para todos os tipos com
/// tela de reservas. Numa pousada, passar a noite é o normal: o aviso
/// aparecia para hóspedes presentes e "Encerrar (estimado)" fechava todos
/// com saída no instante do clique.
///
/// Puro, sem Hive. "Dia" é o dia de Brasília (`utils/brt.dart`).
library;

import '../../models/reservation.dart';
import '../../utils/brt.dart';

/// Hora BRT do check-out previsto de hospedagem.
const int lodgingCheckoutHourBrt = 12;

/// Tolerância depois do check-out previsto antes de avisar.
const Duration lodgingGrace = Duration(hours: 3);

/// Tipos de lazer diurno (sem diária): a visita termina no mesmo dia.
const Set<String> dayUseTypes = {'fazenda', 'chacaras'};

DateTime _start(Reservation r) => r.arrivalTime ?? r.scheduledTime;

/// Hospedagem: pousada, ou qualquer reserva com diárias registradas.
bool isLodgingReservation(String placeType, Reservation r) =>
    placeType == 'pousada' || (r.nights ?? 0) > 0;

DateTime _endOfBrtDay(DateTime instant) {
  final day = brtToday(instant);
  return brtDayStart(day).add(const Duration(days: 1, minutes: -1));
}

/// Saída prevista do grupo.
/// - hospedagem: 12:00 BRT do dia da chegada + noites (1 se não informado);
/// - lazer diurno (fazenda, chácara): 23:59 BRT do dia da chegada;
/// - demais (restaurante): chegada + [shortStay].
DateTime expectedReservationExit(
  String placeType,
  Reservation r, {
  Duration shortStay = const Duration(hours: 4),
}) {
  final start = _start(r);
  if (isLodgingReservation(placeType, r)) {
    final nights = (r.nights ?? 0) > 0 ? r.nights! : 1;
    final day = brtToday(start);
    return brtDayStart(DateTime(day.year, day.month, day.day + nights))
        .add(const Duration(hours: lodgingCheckoutHourBrt));
  }
  if (dayUseTypes.contains(placeType)) return _endOfBrtDay(start);
  return start.add(shortStay);
}

/// O grupo está no local e já passou da saída prevista (hospedagem com
/// [lodgingGrace] de tolerância).
bool isStaleReservation(
  String placeType,
  Reservation r,
  DateTime now, {
  Duration shortStay = const Duration(hours: 4),
}) {
  if (r.status != 'no_local') return false;
  var limit = expectedReservationExit(placeType, r, shortStay: shortStay);
  if (isLodgingReservation(placeType, r)) limit = limit.add(lodgingGrace);
  return now.isAfter(limit);
}

/// Permanência típica: mediana das reservas concluídas pelo fiscal (≥ 5
/// amostras, entre 5 min e 12 h); senão [fallback]. Encerramentos
/// estimados ficam fora, senão a métrica confirmaria a si mesma.
Duration typicalReservationStay(
  Iterable<Reservation> history, {
  Duration fallback = const Duration(minutes: 90),
}) {
  final mins = <int>[
    for (final r in history)
      if (r.status == 'concluida' && !r.isEstimated && r.exitTime != null)
        r.exitTime!.difference(_start(r)).inMinutes,
  ].where((m) => m >= 5 && m <= 720).toList()..sort();
  if (mins.length < 5) return fallback;
  return Duration(minutes: mins[mins.length ~/ 2]);
}

/// Saída a gravar num encerramento estimado: nunca o instante do clique.
/// - hospedagem: o check-out previsto;
/// - lazer diurno: chegada + [typical], até 23:59 BRT do dia da chegada;
/// - demais: chegada + [typical].
/// Sempre entre a chegada e [now].
DateTime estimatedReservationExit(
  String placeType,
  Reservation r,
  DateTime now, {
  required Duration typical,
}) {
  final start = _start(r);
  DateTime exit;
  if (isLodgingReservation(placeType, r)) {
    exit = expectedReservationExit(placeType, r);
  } else {
    exit = start.add(typical);
    if (dayUseTypes.contains(placeType)) {
      final dayEnd = _endOfBrtDay(start);
      if (exit.isAfter(dayEnd)) exit = dayEnd;
    }
  }
  if (exit.isAfter(now)) exit = now;
  if (exit.isBefore(start)) exit = start;
  return exit;
}
