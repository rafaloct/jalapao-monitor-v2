import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/widgets/sales_actions.dart';

Place _place({String? mode, String name = 'Fervedouro Teste'}) => Place(
  id: 'p1',
  name: name,
  type: 'fervedouro',
  latitude: -11,
  longitude: -47,
  capacityTotal: 10,
  ownerName: 'x',
  contactPhone: '',
  paymentsMode: mode,
);

void main() {
  group('ticketSaleBlock — venda em qualquer local (2026-12-14)', () {
    test('cobrança desligada (default D5) pede para ligar', () {
      expect(ticketSaleBlock(_place()), SalesBlock.paymentsOff);
      expect(ticketSaleBlock(_place(mode: 'off')), SalesBlock.paymentsOff);
    });

    test('external ou mp_link vendem direto', () {
      expect(ticketSaleBlock(_place(mode: 'external')), SalesBlock.none);
      expect(ticketSaleBlock(_place(mode: 'mp_link')), SalesBlock.none);
    });

    test('Naturatins bloqueia mesmo com cobrança ligada', () {
      expect(
        ticketSaleBlock(_place(mode: 'mp_link', name: 'Dunas do Jalapão')),
        SalesBlock.naturatins,
      );
    });
  });

  test('as três telas de operação oferecem venda de bilhete', () {
    for (final path in [
      'lib/screens/dashboard_screen.dart',
      'lib/screens/counter_screen.dart',
      'lib/screens/place_reservation_screen.dart',
    ]) {
      expect(
        File(path).readAsStringSync(),
        contains('SalesActionButtons('),
        reason: '$path perdeu o botão "Vender bilhete"',
      );
    }
  });
}
