import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/reservation.dart';
import 'package:jalapao_monitor/services/reservations/stale_reservations.dart';

/// Instante a partir de um horário BRT (UTC-3).
DateTime brt(int y, int m, int d, int h, [int min = 0]) =>
    DateTime.utc(y, m, d, h + 3, min);

Reservation res({
  required DateTime arrival,
  String status = 'no_local',
  int? nights,
  DateTime? exit,
  bool estimated = false,
  String id = 'r1',
}) => Reservation(
  id: id,
  placeId: 'p',
  paxQty: 4,
  guestName: 'G-001',
  scheduledTime: arrival,
  arrivalTime: arrival,
  exitTime: exit,
  status: status,
  nights: nights,
  isEstimated: estimated,
  tableLabel: 'Mesa 4',
  channel: 'walk_in',
  originCity: 'Palmas',
);

void main() {
  group('pousada: passar a noite é o normal', () {
    final chegada = brt(2026, 12, 12, 16);

    test(
      'hóspede da noite não vira alerta às 23h nem às 8h do dia seguinte',
      () {
        final r = res(arrival: chegada);
        expect(
          isStaleReservation('pousada', r, brt(2026, 12, 12, 23)),
          isFalse,
        );
        expect(isStaleReservation('pousada', r, brt(2026, 12, 13, 8)), isFalse);
        expect(
          isStaleReservation('pousada', r, brt(2026, 12, 13, 14)),
          isFalse,
        );
      },
    );

    test('alerta só depois do check-out previsto (12h) mais a tolerância', () {
      final r = res(arrival: chegada);
      expect(expectedReservationExit('pousada', r), brt(2026, 12, 13, 12));
      expect(
        isStaleReservation('pousada', r, brt(2026, 12, 13, 15, 1)),
        isTrue,
      );
    });

    test('três diárias: check-out previsto no terceiro dia', () {
      final r = res(arrival: chegada, nights: 3);
      expect(expectedReservationExit('pousada', r), brt(2026, 12, 15, 12));
      expect(isStaleReservation('pousada', r, brt(2026, 12, 14, 20)), isFalse);
    });

    test('encerramento estimado grava o check-out previsto, não o clique', () {
      final r = res(arrival: chegada);
      final exit = estimatedReservationExit(
        'pousada',
        r,
        brt(2026, 12, 14, 9),
        typical: const Duration(minutes: 90),
      );
      expect(exit, brt(2026, 12, 13, 12));
    });

    test('chegada de madrugada (BRT) conta o dia de Brasília, não o UTC', () {
      // 23:30 BRT de 12/12 = 02:30 UTC de 13/12.
      final r = res(arrival: brt(2026, 12, 12, 23, 30));
      expect(expectedReservationExit('pousada', r), brt(2026, 12, 13, 12));
    });
  });

  group('restaurante e lazer diurno', () {
    test('restaurante continua com 4 h', () {
      final r = res(arrival: brt(2026, 12, 12, 12));
      expect(
        isStaleReservation('restaurante', r, brt(2026, 12, 12, 15, 59)),
        isFalse,
      );
      expect(
        isStaleReservation('restaurante', r, brt(2026, 12, 12, 16, 1)),
        isTrue,
      );
    });

    test('restaurante: saída estimada = chegada + permanência típica', () {
      final r = res(arrival: brt(2026, 12, 12, 12));
      final exit = estimatedReservationExit(
        'restaurante',
        r,
        brt(2026, 12, 12, 19),
        typical: const Duration(minutes: 75),
      );
      expect(exit, brt(2026, 12, 12, 13, 15));
    });

    test(
      'fazenda sem diária: vale até o fim do dia; saída nunca no dia seguinte',
      () {
        final r = res(arrival: brt(2026, 12, 12, 21));
        expect(
          isStaleReservation('fazenda', r, brt(2026, 12, 12, 23, 30)),
          isFalse,
        );
        expect(isStaleReservation('fazenda', r, brt(2026, 12, 13, 8)), isTrue);
        final exit = estimatedReservationExit(
          'fazenda',
          r,
          brt(2026, 12, 13, 8),
          typical: const Duration(hours: 5),
        );
        expect(exit, brt(2026, 12, 12, 23, 59));
      },
    );

    test('fazenda com diária é tratada como hospedagem', () {
      final r = res(arrival: brt(2026, 12, 12, 15), nights: 1);
      expect(isStaleReservation('fazenda', r, brt(2026, 12, 13, 8)), isFalse);
    });

    test('só grupos no local entram no alerta', () {
      final r = res(arrival: brt(2026, 12, 10, 12), status: 'concluida');
      expect(
        isStaleReservation('restaurante', r, brt(2026, 12, 12, 12)),
        isFalse,
      );
    });
  });

  test('permanência típica ignora encerramentos estimados', () {
    final base = brt(2026, 12, 12, 12);
    final history = [
      for (var i = 0; i < 5; i++)
        res(
          id: 'c$i',
          arrival: base,
          status: 'concluida',
          exit: base.add(const Duration(minutes: 60)),
        ),
      for (var i = 0; i < 6; i++)
        res(
          id: 'e$i',
          arrival: base,
          status: 'concluida',
          exit: base.add(const Duration(hours: 4)),
          estimated: true,
        ),
    ];
    expect(typicalReservationStay(history), const Duration(minutes: 60));
    expect(
      typicalReservationStay(history.take(3)),
      const Duration(minutes: 90),
    );
  });

  test('desfazer check-out: copyWith apaga só a saída', () {
    final r = res(
      arrival: brt(2026, 12, 12, 12),
      status: 'concluida',
      exit: brt(2026, 12, 12, 13),
    )..dailyRateCents = 15000;
    final restored = r.copyWith(status: 'no_local', clearExitTime: true);
    expect(restored.exitTime, isNull);
    expect(restored.tableLabel, 'Mesa 4');
    expect(restored.channel, 'walk_in');
    expect(restored.originCity, 'Palmas');
    expect(restored.dailyRateCents, 15000);
  });
}
