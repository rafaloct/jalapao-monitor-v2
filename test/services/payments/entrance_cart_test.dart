import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/ticket_product.dart';
import 'package:jalapao_monitor/services/payments/charges_today.dart';
import 'package:jalapao_monitor/services/payments/entrance_cart.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

const _inteira = TicketProduct(
  id: 'i',
  placeId: 'p1',
  name: 'Inteira adulto',
  priceCents: 5000,
);
const _meia = TicketProduct(
  id: 'm',
  placeId: 'p1',
  name: 'Meia estudante',
  priceCents: 2500,
  category: TicketCategory.meia,
);
const _isento = TicketProduct(
  id: 'x',
  placeId: 'p1',
  name: 'Criança',
  priceCents: 0,
  category: TicketCategory.isento,
  exemptionReason: 'até 6 anos',
);

void main() {
  group('EntranceCart — total por categoria', () {
    test('total = soma preco x quantidade; isento nao gera valor', () {
      final cart = EntranceCart(
        products: const [_inteira, _meia, _isento],
        paxLimit: 6,
      );
      cart
        ..increment(_inteira)
        ..increment(_inteira)
        ..increment(_meia)
        ..increment(_isento)
        ..increment(_isento);
      expect(cart.totalQty, 5);
      expect(cart.totalCents, 2 * 5000 + 2500);
      expect(cart.qtyByCategory, {'inteira': 2, 'meia': 1, 'isento': 2});
      expect(cart.needsOrder, isTrue);
      expect(
        cart.summary,
        '2x Inteira adulto + 1x Meia estudante + 2x Criança',
      );
      expect(cart.toOrderItems().last, {
        'product': 'Criança',
        'category': 'isento',
        'unit_cents': 0,
        'qty': 2,
      });
    });

    test('isento com preco no catalogo (dado sujo) continua sem valor', () {
      const sujo = TicketProduct(
        id: 's',
        placeId: 'p1',
        name: 'Morador',
        priceCents: 999,
        category: TicketCategory.isento,
      );
      final cart = EntranceCart(products: const [sujo], paxLimit: 1)
        ..increment(sujo);
      expect(cart.totalCents, 0);
      expect(cart.toOrderItems().single['unit_cents'], 0);
    });
  });

  group('EntranceCart — limite pelo pax do grupo', () {
    test('soma das quantidades nunca passa do pax', () {
      final cart = EntranceCart(products: const [_inteira, _meia], paxLimit: 3);
      expect(cart.increment(_inteira), isTrue);
      expect(cart.increment(_meia), isTrue);
      expect(cart.increment(_meia), isTrue);
      expect(cart.remaining, 0);
      expect(cart.canIncrement(_inteira), isFalse);
      expect(cart.increment(_inteira), isFalse);
      expect(cart.totalQty, 3);
      // Liberar uma vaga reabre o contador.
      expect(cart.decrement(_meia), isTrue);
      expect(cart.canIncrement(_inteira), isTrue);
    });

    test('pode vender para menos pessoas que o pax (maquininha/isento)', () {
      final cart = EntranceCart(products: const [_inteira], paxLimit: 10)
        ..increment(_inteira);
      expect(cart.totalQty, 1);
      expect(cart.remaining, 9);
      expect(cart.totalCents, 5000);
    });

    test('nao decrementa abaixo de zero', () {
      final cart = EntranceCart(products: const [_inteira], paxLimit: 2);
      expect(cart.canDecrement(_inteira), isFalse);
      expect(cart.decrement(_inteira), isFalse);
      expect(cart.qtyOf(_inteira), 0);
    });
  });

  group('EntranceCart — total zero nao gera pedido', () {
    test('vazio: nem pedido nem "so isentos"', () {
      final cart = EntranceCart(products: const [_inteira], paxLimit: 2);
      expect(cart.isEmpty, isTrue);
      expect(cart.needsOrder, isFalse);
      expect(cart.isZeroTotal, isFalse);
    });

    test('so isentos: isZeroTotal e sem pedido', () {
      final cart = EntranceCart(products: const [_isento], paxLimit: 2)
        ..increment(_isento)
        ..increment(_isento);
      expect(cart.isZeroTotal, isTrue);
      expect(cart.needsOrder, isFalse);
    });
  });

  group('TicketProduct JSON', () {
    test('registro antigo sem categoria = inteira', () {
      final p = TicketProduct.fromJson({
        'id': 'a',
        'place_id': 'p1',
        'name': 'Entrada',
        'price_cents': 2000,
      });
      expect(p.category, TicketCategory.inteira);
      expect(p.exemptionReason, '');
      expect(p.isExempt, isFalse);
    });

    test('categoria desconhecida/vazia cai para inteira', () {
      expect(TicketCategory.normalize(''), TicketCategory.inteira);
      expect(TicketCategory.normalize('VIP'), TicketCategory.inteira);
      expect(TicketCategory.normalize(' Meia '), TicketCategory.meia);
    });

    test('ida e volta preserva categoria e motivo', () {
      final back = TicketProduct.fromJson(_isento.toJson());
      expect(back.category, TicketCategory.isento);
      expect(back.exemptionReason, 'até 6 anos');
      expect(back.priceCents, 0);
      expect(back.categoryLabel, 'Isento');
    });
  });

  group('PayOrder JSON com itens', () {
    test('pedido novo traz itens e taxa da plataforma', () {
      final o = PayOrder.fromJson({
        'order_ref': 'ord_1',
        'module': 'ticket',
        'method': 'mp_link',
        'product': '2x Inteira + 1x Meia',
        'amount_cents': 12500,
        'fee_cents': 0,
        'platform_fee_cents': 125,
        'status': 'paid',
        'items': [
          {
            'product': 'Inteira',
            'category': 'inteira',
            'unit_cents': 5000,
            'qty': 2,
            'subtotal_cents': 10000,
          },
          {
            'product': 'Meia',
            'category': 'meia',
            'unit_cents': 2500,
            'qty': 1,
            'subtotal_cents': 2500,
          },
          {
            'product': 'Criança',
            'category': 'isento',
            'unit_cents': 0,
            'qty': 2,
            'subtotal_cents': 0,
          },
        ],
      });
      expect(o.platformFeeCents, 125);
      expect(o.items, hasLength(3));
      expect(o.items.first.toJson()['subtotal_cents'], 10000);
      expect(chargeCategoryBreakdown(o), [
        'Inteira 2× R\$ 100,00',
        'Meia 1× R\$ 25,00',
        'Isento 2×',
      ]);
    });

    test('pedido antigo (sem items) segue valido e sem detalhamento', () {
      final o = PayOrder.fromJson({
        'order_ref': 'ord_old',
        'product': 'Entrada adulto',
        'amount_cents': 8000,
        'status': 'paid',
      });
      expect(o.items, isEmpty);
      expect(o.platformFeeCents, 0);
      expect(chargeCategoryBreakdown(o), isEmpty);
    });
  });
}
