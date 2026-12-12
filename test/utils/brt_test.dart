import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/utils/brt.dart';

/// Os instantes aqui são UTC explícitos: o resultado não pode depender do
/// fuso da máquina que roda o teste (nem do tablet).
void main() {
  test('02:59 UTC ainda é o dia anterior em Brasília; 03:00 UTC vira', () {
    expect(brtDayKey(DateTime.utc(2026, 12, 12, 2, 59)), '2026-12-11');
    expect(brtDayKey(DateTime.utc(2026, 12, 12, 3, 0)), '2026-12-12');
  });

  test('janela do dia civil é [03:00 UTC, 03:00 UTC do dia seguinte)', () {
    final day = DateTime(2026, 12, 11);
    expect(brtDayStart(day), DateTime.utc(2026, 12, 11, 3));
    expect(inBrtDay(DateTime.utc(2026, 12, 11, 2, 59), day), isFalse);
    expect(inBrtDay(DateTime.utc(2026, 12, 11, 3), day), isTrue);
    expect(inBrtDay(DateTime.utc(2026, 12, 12, 2, 59), day), isTrue);
    expect(inBrtDay(DateTime.utc(2026, 12, 12, 3), day), isFalse);
    expect(inBrtDay(null, day), isFalse);
  });

  test('hoje BRT e carimbo de recibo', () {
    final now = DateTime.utc(2026, 12, 11, 17, 5); // 14:05 BRT
    expect(civilDayKey(brtToday(now)), '2026-12-11');
    expect(isBrtToday(DateTime(2026, 12, 11), now), isTrue);
    expect(brtStamp(now), '2026-12-11 14:05');
  });

  test('virada de ano', () {
    expect(brtDayKey(DateTime.utc(2027, 1, 1, 2)), '2026-12-31');
  });
}
