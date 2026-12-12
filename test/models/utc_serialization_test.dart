import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/reservation.dart';

/// Regressão 12/12/2026: tablets em BRT gravavam `place_visits` com a hora
/// local rotulada como UTC (3 h atrasada no servidor). Todo instante enviado
/// ao PocketBase precisa sair em UTC, com `Z`.
void main() {
  // 11:55 em BRT (UTC-3) = 14:55Z — construído com offset explícito para o
  // teste valer em qualquer fuso da máquina.
  final instant = DateTime.utc(2026, 12, 12, 14, 55);
  final local = instant.toLocal();

  test('PlaceVisit.toJson grava chegada, entrada e saída em UTC', () {
    final json = PlaceVisit(
      id: 'abc123def456789',
      placeId: 'place001abc1234',
      paxQty: 4,
      arrivalTime: local,
      entryTime: local,
      exitTime: local,
      status: 'exited',
    ).toJson();
    for (final k in ['arrival_time', 'entry_time', 'exit_time']) {
      final s = json[k] as String;
      expect(s.endsWith('Z'), isTrue, reason: k);
      expect(DateTime.parse(s), instant, reason: k);
    }
  });

  test('Reservation.toJson grava horário agendado em UTC', () {
    final json = Reservation(
      id: 'res123def456789',
      placeId: 'place001abc1234',
      paxQty: 2,
      guestName: 'Teste',
      scheduledTime: local,
    ).toJson();
    final s = json['scheduled_time'] as String;
    expect(s.endsWith('Z'), isTrue);
    expect(DateTime.parse(s), instant);
  });
}
