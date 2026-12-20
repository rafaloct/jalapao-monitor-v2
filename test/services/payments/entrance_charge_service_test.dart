import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/ticket_product.dart';
import 'package:jalapao_monitor/services/payments/entrance_cart.dart';
import 'package:jalapao_monitor/services/payments/entrance_charge_service.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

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

const _product = TicketProduct(
  id: 'tp1',
  placeId: 'p1',
  name: 'Entrada adulto',
  priceCents: 2000,
);

class _FakeApi extends PayApiClient {
  _FakeApi() : super(baseUrl: 'http://test');

  int createCalls = 0;
  int getCalls = 0;
  int issueCalls = 0;
  String? lastModule;
  int? lastAmount;
  String? lastProduct;
  List<Map<String, dynamic>>? lastItems;
  String? lastIssueOrderRef;

  /// Statuses devolvidos em sequencia pelo getOrder (polling).
  List<String> getSequence = ['awaiting', 'paid'];

  @override
  Future<PayOrder> createOrder({
    required String placeId,
    required String module,
    required int amountCents,
    String method = 'mp_link',
    String product = 'entrada',
    String description = '',
    List<Map<String, dynamic>>? items,
    int? payoutTermDays,
  }) async {
    createCalls++;
    lastModule = module;
    lastAmount = amountCents;
    lastProduct = product;
    lastItems = items;
    return PayOrder(
      orderRef: 'ord_e1',
      placeId: placeId,
      module: module,
      method: method,
      product: product,
      description: description,
      amountCents: amountCents,
      feeCents: 0,
      status: 'awaiting',
      pixQrCode: method == 'mp_link' ? '00020126...' : null,
    );
  }

  @override
  Future<PayOrder> confirmExternalOrder({
    required String orderRef,
    String confirmedBy = '',
  }) async {
    return PayOrder(
      orderRef: orderRef,
      placeId: 'p1',
      module: 'ticket',
      method: 'external',
      product: 'Entrada adulto',
      description: '',
      amountCents: 2000,
      feeCents: 0,
      status: 'external_confirmed',
    );
  }

  @override
  Future<PayOrder> getOrder(String orderRef) async {
    final idx = getCalls < getSequence.length
        ? getCalls
        : getSequence.length - 1;
    final status = getSequence[idx];
    getCalls++;
    return PayOrder(
      orderRef: orderRef,
      placeId: 'p1',
      module: 'ticket',
      method: 'mp_link',
      product: 'Entrada adulto',
      description: '',
      amountCents: 2000,
      feeCents: 0,
      status: status,
    );
  }

  @override
  Future<IssuedTicket> issueTicket({
    required String placeId,
    required String product,
    String? orderRef,
  }) async {
    issueCalls++;
    lastIssueOrderRef = orderRef;
    return IssuedTicket(
      ticketId: 'tkt_1',
      payload: 'JLPAY1:p1:tkt_1:9999999999:entrada',
      signature: 'sig',
      qrText: 'JLPAY1:p1:tkt_1:9999999999:entrada|sig',
      validUntil: DateTime.fromMillisecondsSinceEpoch(9999999999000),
      disclaimer: 'COMPROVANTE COMERCIAL',
    );
  }
}

void main() {
  group('shouldOffer — opt-in por place', () {
    test('null/off/vazio = nao oferece (zero mudanca de UX)', () {
      expect(EntranceChargeService.shouldOffer(_place()), isFalse);
      expect(EntranceChargeService.shouldOffer(_place(mode: 'off')), isFalse);
      expect(EntranceChargeService.shouldOffer(_place(mode: '')), isFalse);
      expect(EntranceChargeService.shouldOffer(null), isFalse);
    });

    test('external/mp_link = oferece', () {
      expect(
        EntranceChargeService.shouldOffer(_place(mode: 'external')),
        isTrue,
      );
      expect(
        EntranceChargeService.shouldOffer(_place(mode: 'mp_link')),
        isTrue,
      );
    });
  });

  group('shouldOffer — guarda Naturatins (areas publicas)', () {
    test('Dunas/Serra (pej_naturatins) nunca oferecem, mesmo com mp_link', () {
      for (final name in ['Dunas do Jalapão', 'Serra do Espírito Santo']) {
        final place = _place(mode: 'mp_link', name: name);
        expect(EntranceChargeService.isNaturatinsManaged(place), isTrue);
        expect(EntranceChargeService.shouldOffer(place), isFalse);
      }
    });

    test('local privado/APA segue a regra do payments_mode', () {
      final place = _place(mode: 'external', name: 'Cachoeira da Velha');
      expect(EntranceChargeService.isNaturatinsManaged(place), isFalse);
      expect(EntranceChargeService.shouldOffer(place), isTrue);
    });
  });

  group('chargeCart', () {
    test('itens por categoria seguem ao pay-api, modulo ticket', () async {
      final api = _FakeApi();
      final svc = EntranceChargeService(api: api, pb: null);
      const meia = TicketProduct(
        id: 'tp2',
        placeId: 'p1',
        name: 'Meia',
        priceCents: 1000,
        category: TicketCategory.meia,
      );
      final cart = EntranceCart(products: const [_product, meia], paxLimit: 4)
        ..increment(_product)
        ..increment(_product)
        ..increment(meia);
      final res = await svc.chargeCart(placeId: 'p1', cart: cart);
      expect(api.lastModule, 'ticket');
      expect(api.lastAmount, 5000);
      expect(api.lastProduct, '2x Entrada adulto + 1x Meia');
      expect(api.lastItems, [
        {
          'product': 'Entrada adulto',
          'category': 'inteira',
          'unit_cents': 2000,
          'qty': 2,
        },
        {'product': 'Meia', 'category': 'meia', 'unit_cents': 1000, 'qty': 1},
      ]);
      expect(res.needsPixDisplay, isTrue);
    });

    test('total zero (so isentos) nao cria pedido', () async {
      final api = _FakeApi();
      final svc = EntranceChargeService(api: api, pb: null);
      const isento = TicketProduct(
        id: 'tp3',
        placeId: 'p1',
        name: 'Crianca',
        priceCents: 0,
        category: TicketCategory.isento,
      );
      final cart = EntranceCart(products: const [isento], paxLimit: 2)
        ..increment(isento);
      expect(cart.isZeroTotal, isTrue);
      expect(() => svc.chargeCart(placeId: 'p1', cart: cart), throwsStateError);
      expect(api.createCalls, 0);
    });
  });

  group('awaitSettlement', () {
    test('retorna pago quando webhook liquida na 2a consulta', () async {
      final api = _FakeApi();
      final svc = EntranceChargeService(api: api, pb: null);
      final order = await svc.awaitSettlement(
        'ord_e1',
        timeout: const Duration(seconds: 5),
        interval: const Duration(milliseconds: 10),
      );
      expect(order.isPaid, isTrue);
      expect(api.getCalls, greaterThanOrEqualTo(2));
    });

    test('timeout com ordem ainda aguardando — caller decide', () async {
      final api = _FakeApi()..getSequence = ['awaiting'];
      final svc = EntranceChargeService(api: api, pb: null);
      final order = await svc.awaitSettlement(
        'ord_e1',
        timeout: const Duration(milliseconds: 50),
        interval: const Duration(milliseconds: 10),
      );
      expect(order.isPaid, isFalse);
      expect(order.status, 'awaiting');
    });
  });

  group('ticketForOrder', () {
    test(
      'emite/recupera ticket vinculado a ordem — idempotente no servidor',
      () async {
        final api = _FakeApi();
        final svc = EntranceChargeService(api: api, pb: null);
        final ticket = await svc.ticketForOrder(
          placeId: 'p1',
          orderRef: 'ord_e1',
          product: 'Entrada adulto',
        );
        expect(ticket.qrText, contains('JLPAY1:'));
        expect(api.lastIssueOrderRef, 'ord_e1');
      },
    );
  });
}
