// F3 — cobranças do dia do atrativo (leitura). Lógica pura: sem rede, sem Hive.
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/payments/charges_today.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

PayOrder _order(
  String ref, {
  DateTime? at,
  String status = 'paid',
  String module = 'ticket',
}) => PayOrder(
  orderRef: ref,
  placeId: 'p1',
  module: module,
  method: 'external',
  product: 'Entrada adulto',
  description: '',
  amountCents: 1000,
  feeCents: 0,
  status: status,
  createdAt: at,
);

void main() {
  group('parseOrderCreatedAt', () {
    test('ISO sem offset é tratado como UTC, não como horário local', () {
      final t = parseOrderCreatedAt('2026-12-11T02:30:00');
      expect(t, DateTime.utc(2026, 12, 11, 2, 30));
      expect(t!.isUtc, isTrue);
    });

    test('ISO com Z ou offset é respeitado', () {
      expect(
        parseOrderCreatedAt('2026-12-11T02:30:00Z'),
        DateTime.utc(2026, 12, 11, 2, 30),
      );
      expect(
        parseOrderCreatedAt('2026-12-11T00:30:00-02:00'),
        DateTime.utc(2026, 12, 11, 2, 30),
      );
    });

    test('ausente ou inválido vira null', () {
      expect(parseOrderCreatedAt(null), isNull);
      expect(parseOrderCreatedAt(''), isNull);
      expect(parseOrderCreatedAt('não é data'), isNull);
    });
  });

  group('brtDayKeyOf', () {
    test('23:59 BRT do dia anterior (02:59 UTC) ainda é o dia anterior', () {
      expect(brtDayKeyOf(DateTime.utc(2026, 12, 11, 2, 59)), '2026-12-10');
    });

    test('meia-noite BRT (03:00 UTC) já é o novo dia', () {
      expect(brtDayKeyOf(DateTime.utc(2026, 12, 11, 3, 0)), '2026-12-11');
    });
  });

  group('chargesOfBrtDay', () {
    test(
      'filtra pelo dia civil BRT, respeita a fronteira e ordena do mais novo',
      () {
        final orders = [
          _order('antes', at: DateTime.utc(2026, 12, 11, 2, 59)), // dia 10 BRT
          _order('primeiro', at: DateTime.utc(2026, 12, 11, 13, 0)),
          _order('ultimo', at: DateTime.utc(2026, 12, 11, 3, 0)),
          _order('sem_data'), // createdAt null: fora do dia
          _order('outro_dia', at: DateTime.utc(2026, 12, 12, 10, 0)),
        ];
        final day = chargesOfBrtDay(orders, '2026-12-11');
        expect(day.map((o) => o.orderRef).toList(), ['primeiro', 'ultimo']);
      },
    );

    test('lista vazia quando não há cobranças no dia', () {
      expect(chargesOfBrtDay([_order('x')], '2026-12-11'), isEmpty);
    });
  });

  group('rótulos e permissão de ticket', () {
    test('status conhecidos têm rótulo em português', () {
      expect(chargeStatusLabel('paid'), 'Pago');
      expect(chargeStatusLabel('external_confirmed'), 'Confirmado (externo)');
      expect(chargeStatusLabel('awaiting'), 'Aguardando PIX');
      expect(chargeStatusLabel('refunded'), 'Estornado');
      expect(chargeStatusLabel('algo_novo'), 'algo_novo');
    });

    test('só cobrança de ingresso paga oferece reexibir ticket', () {
      expect(canShowTicket(_order('a')), isTrue);
      expect(canShowTicket(_order('b', status: 'awaiting')), isFalse);
      expect(canShowTicket(_order('c', module: 'menu')), isFalse);
      expect(canShowTicket(_order('d', status: 'external_confirmed')), isTrue);
    });
  });
}
