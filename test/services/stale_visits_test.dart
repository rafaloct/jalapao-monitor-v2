import 'package:flutter_test/flutter_test.dart';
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
      estimatedExit(v('agua', entry, entry: entry), const Duration(minutes: 25)),
      DateTime.utc(2026, 12, 10, 18, 25),
    );
  });

  test('saída estimada não passa de 23:59 BRT do dia da entrada', () {
    final entry = DateTime.utc(2026, 12, 11, 2, 50); // 23:50 BRT do dia 10
    expect(
      estimatedExit(v('agua', entry, entry: entry), const Duration(minutes: 25)),
      DateTime.utc(2026, 12, 11, 2, 59), // 23:59 BRT do dia 10
    );
  });
}
