import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/place.dart';
import 'package:jalapao_monitor/models/ticket_product.dart';
import 'package:jalapao_monitor/services/payments/entrance_charge_service.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

Place _place({String? mode}) => Place(
  id: 'p1',
  name: 'Fervedouro Teste',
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
  }) async {
    createCalls++;
    lastModule = module;
    lastAmount = amountCents;
    lastProduct = product;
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

  group('chargeEntrance', () {
    test('valor = preco unitario x pax, modulo ticket', () async {
      final api = _FakeApi();
      final svc = EntranceChargeService(api: api, pb: null);
      final res = await svc.chargeEntrance(
        placeId: 'p1',
        product: _product,
        paxQty: 4,
      );
      expect(api.lastModule, 'ticket');
      expect(api.lastAmount, 8000);
      expect(api.lastProduct, 'Entrada adulto');
      expect(res.needsPixDisplay, isTrue);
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
