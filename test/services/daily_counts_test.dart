import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/services/visits/daily_counts.dart';

void main() {
  final now = DateTime(2026, 12, 11, 14, 0);

  PlaceVisit v(String id, String status, DateTime arrival, int pax) =>
      PlaceVisit(
        id: id,
        placeId: 'p',
        paxQty: pax,
        arrivalTime: arrival,
        status: status,
      );

  final visits = [
    v('ontem_saiu', 'exited', DateTime(2026, 12, 10, 10), 50),
    v('semana_passada', 'exited', DateTime(2026, 12, 4, 10), 200),
    v('hoje_saiu', 'exited', DateTime(2026, 12, 11, 9), 4),
    v('hoje_presente', 'visiting', DateTime(2026, 12, 11, 13), 3),
    v('hoje_cancelado', 'cancelled', DateTime(2026, 12, 11, 11), 9),
  ];

  test('cota do dia ignora saídas de outros dias e cancelados', () {
    expect(paxToday(visits, now), 7);
  });

  test('histórico do dia mostra só as saídas de hoje', () {
    expect(exitedToday(visits, now).map((e) => e.id), ['hoje_saiu']);
  });

  test('virada da meia-noite: 23:59 conta, 00:00 do dia seguinte não', () {
    final borda = [
      v('a', 'exited', DateTime(2026, 12, 11, 23, 59), 1),
      v('b', 'exited', DateTime(2026, 12, 12, 0, 0), 1),
    ];
    expect(paxToday(borda, now), 1);
  });
}
