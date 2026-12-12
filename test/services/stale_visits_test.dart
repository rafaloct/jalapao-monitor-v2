import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/models/place_visit.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/visits/stale_visits.dart';

/// Instantes UTC explícitos; BRT = UTC-3.
void main() {
  final now = DateTime.utc(2026, 12, 11, 13); // 10:00 BRT

  Visit v(String status, DateTime arrival, {DateTime? entry}) => Visit(
    id: status,
    paxQty: 4,
    status: status,
    arrivalTime: arrival,
    entryTime: entry,
  );

  test('grupo de ontem na água ou fila é antigo; de hoje não', () {
    final ontem = DateTime.utc(2026, 12, 10, 18); // 15:00 BRT de ontem
    expect(isStaleVisit(v('agua', ontem, entry: ontem), now), isTrue);
    expect(isStaleVisit(v('fila', ontem), now), isTrue);
    expect(isStaleVisit(v('concluido', ontem), now), isFalse);
    final hoje = DateTime.utc(2026, 12, 11, 12); // 09:00 BRT
    expect(isStaleVisit(v('agua', hoje, entry: hoje), now), isFalse);
  });

  test('23:30 BRT de ontem já é dia anterior; 00:10 BRT de hoje não', () {
    expect(
      isStaleVisit(v('fila', DateTime.utc(2026, 12, 11, 2, 30)), now),
      isTrue,
    );
    expect(
      isStaleVisit(v('fila', DateTime.utc(2026, 12, 11, 3, 10)), now),
      isFalse,
    );
  });

  test('saída estimada = entrada + ciclo', () {
    final entry = DateTime.utc(2026, 12, 10, 18);
    expect(
      estimatedExit(
        v('agua', entry, entry: entry),
        const Duration(minutes: 25),
      ),
      DateTime.utc(2026, 12, 10, 18, 25),
    );
  });

  test('saída estimada não passa de 23:59 BRT do dia da entrada', () {
    final entry = DateTime.utc(2026, 12, 11, 2, 50); // 23:50 BRT do dia 10
    expect(
      estimatedExit(
        v('agua', entry, entry: entry),
        const Duration(minutes: 25),
      ),
      DateTime.utc(2026, 12, 11, 2, 59), // 23:59 BRT do dia 10
    );
  });

  group('contador (place_visits)', () {
    PlaceVisit pv(String status, DateTime arrival, {DateTime? exit}) =>
        PlaceVisit(
          id: '$status$arrival',
          placeId: 'p',
          paxQty: 2,
          arrivalTime: arrival,
          exitTime: exit,
          status: status,
        );

    test('aberto de dia anterior é antigo; saído não', () {
      final ontem = DateTime.utc(2026, 12, 10, 18);
      expect(isStalePlaceVisit(pv('visiting', ontem), now), isTrue);
      expect(isStalePlaceVisit(pv('queued', ontem), now), isTrue);
      expect(isStalePlaceVisit(pv('exited', ontem), now), isFalse);
      expect(isStalePlaceVisit(pv('visiting', now), now), isFalse);
    });

    test('permanência típica = mediana; poucas amostras usam 2 h', () {
      final base = DateTime.utc(2026, 12, 1, 13);
      List<PlaceVisit> hist(List<int> mins) => [
        for (final m in mins)
          pv('exited', base, exit: base.add(Duration(minutes: m))),
      ];
      expect(typicalStay(hist([30, 60, 90])), const Duration(hours: 2));
      expect(
        typicalStay(hist([30, 40, 50, 60, 70, 900, 2])),
        const Duration(minutes: 50),
        reason: '900 e 2 min são descartados; mediana de 30..70',
      );
    });

    test('encerramentos estimados não realimentam a mediana', () {
      // 5 visitas reais de 30 min e 6 grupos esquecidos encerrados como
      // estimado com o fallback de 2 h. Contar os estimados faria a mediana
      // virar 2 h, o próprio valor usado para estimá-los.
      final base = DateTime.utc(2026, 12, 1, 13);
      PlaceVisit done(String id, int m) => PlaceVisit(
        id: id,
        placeId: 'p',
        paxQty: 2,
        arrivalTime: base,
        exitTime: base.add(Duration(minutes: m)),
        status: 'exited',
      );
      final history = [
        for (var i = 0; i < 5; i++) done('real$i', 30),
        for (var i = 0; i < 6; i++) done('est$i', 120),
      ];
      final events = [
        for (var i = 0; i < 6; i++)
          ManualAdjustmentEvent.create(
            adjustmentType: ManualAdjustmentType.occupancyRecount,
            placeName: 'Cachoeira',
            targetVisitId: 'est$i',
            previousValue: 2,
            newValue: 0,
            reasonCategory: ManualAdjustmentReasonCategory.missedExit,
            reason: 'Encerramento estimado',
            actorId: 'op',
            actorRole: 'operador',
            deviceId: 'tab',
          ),
        ManualAdjustmentEvent.create(
          adjustmentType: ManualAdjustmentType.occupancyRecount,
          placeName: 'Cachoeira',
          targetVisitId: 'real0',
          previousValue: 3,
          newValue: 2,
          reasonCategory: ManualAdjustmentReasonCategory.physicalRecount,
          reason: 'Recontagem física',
          actorId: 'op',
          actorRole: 'operador',
          deviceId: 'tab',
        ),
      ];
      final ids = estimatedExitVisitIds(events);
      expect(ids, {for (var i = 0; i < 6; i++) 'est$i'});
      expect(typicalStay(history), const Duration(hours: 2));
      expect(
        typicalStay(history, estimatedIds: ids),
        const Duration(minutes: 30),
      );
    });

    test('saída estimada respeita 23:59 BRT do dia', () {
      final late = DateTime.utc(2026, 12, 11, 1); // 22:00 BRT do dia 10
      expect(
        estimatedPlaceExit(pv('visiting', late), const Duration(hours: 2)),
        DateTime.utc(2026, 12, 11, 2, 59),
      );
    });
  });
}
