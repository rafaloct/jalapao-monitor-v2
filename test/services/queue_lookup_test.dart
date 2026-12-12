import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/queue/queue_lookup.dart';

Visit _v(String id, String code) => Visit(
  id: id,
  groupId: id,
  atrativo: 'Fervedouro Teste',
  tabletId: 'TAB-01',
  paxQty: 4,
  status: 'fila',
  arrivalTime: DateTime.utc(2026, 12, 12, 13),
  capacityLimit: 10,
  groupName: code,
);

void main() {
  final queue = [_v('a', 'G-001'), _v('b', 'G-012'), _v('c', 'G-2003')];

  test('acha pelo número falado, com ou sem G- e zeros', () {
    for (final typed in ['12', '012', 'G-012', 'g12', ' 12 ']) {
      expect(matchQueueByNumber(queue, typed).map((v) => v.id), [
        'b',
      ], reason: typed);
    }
  });

  test('número do segundo tablet do local (G-2003)', () {
    expect(matchQueueByNumber(queue, '2003').single.id, 'c');
  });

  test('não confunde 1 com 12 nem com 2003', () {
    expect(matchQueueByNumber(queue, '1').single.id, 'a');
    expect(matchQueueByNumber(queue, '3'), isEmpty);
  });

  test('entrada vazia ou sem dígitos não acha nada', () {
    expect(matchQueueByNumber(queue, ''), isEmpty);
    expect(matchQueueByNumber(queue, 'G-'), isEmpty);
  });
}
