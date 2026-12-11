import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/services/visits/daily_counts.dart';

void main() {
  final now = DateTime.utc(2026, 12, 11, 17, 0); // 14:00 BRT

  PlaceVisit v(String id, String status, DateTime arrival, int pax) =>
      PlaceVisit(
        id: id,
        placeId: 'p',
        paxQty: pax,
        arrivalTime: arrival,
        status: status,
      );

  final visits = [
    v('ontem_saiu', 'exited', DateTime.utc(2026, 12, 10, 13), 50),
    v('semana_passada', 'exited', DateTime.utc(2026, 12, 4, 13), 200),
    v('hoje_saiu', 'exited', DateTime.utc(2026, 12, 11, 12), 4),
    v('hoje_presente', 'visiting', DateTime.utc(2026, 12, 11, 16), 3),
    v('hoje_cancelado', 'cancelled', DateTime.utc(2026, 12, 11, 14), 9),
  ];

  test('cota do dia ignora saídas de outros dias e cancelados', () {
    expect(paxToday(visits, now), 7);
  });

  test('histórico do dia mostra só as saídas de hoje', () {
    expect(exitedToday(visits, now).map((e) => e.id), ['hoje_saiu']);
  });

  test('virada da meia-noite: 23:59 conta, 00:00 do dia seguinte não', () {
    final borda = [
      v('a', 'exited', DateTime.utc(2026, 12, 12, 2, 59), 1), // 23:59 BRT
      v('b', 'exited', DateTime.utc(2026, 12, 12, 3, 0), 1), // 00:00 BRT
    ];
    expect(paxToday(borda, now), 1);
  });
}
