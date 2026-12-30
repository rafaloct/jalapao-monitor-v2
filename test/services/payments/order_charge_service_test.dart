import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/services/payments/order_charge_service.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';

PayOrder _order({
  String method = 'mp_link',
  String status = 'awaiting',
  String ref = 'ord_x',
}) => PayOrder(
  orderRef: ref,
  placeId: 'p1',
  module: 'cardapio',
  method: method,
  product: 'comanda',
  description: '',
  amountCents: 1000,
  feeCents: 10,
  status: status,
  pixQrCode: method == 'mp_link' ? '00020126...' : null,
);

class _FakeApi extends PayApiClient {
  _FakeApi() : super(baseUrl: 'http://test');

  Object? createError;
  Object? confirmError;
  int mpCalls = 0;
  int extCalls = 0;
  int confirmCalls = 0;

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
    if (method == 'mp_link') {
      mpCalls++;
      if (createError != null) throw createError!;
      return _order(method: 'mp_link');
    }
    extCalls++;
    if (createError != null) throw createError!;
    return _order(method: 'external', ref: 'ord_ext');
  }

  @override
  Future<PayOrder> confirmExternalOrder({
    required String orderRef,
    String confirmedBy = '',
  }) async {
    confirmCalls++;
    if (confirmError != null) throw confirmError!;
    return _order(
      method: 'external',
      status: 'external_confirmed',
      ref: orderRef,
    );
  }
}

void main() {
  test('mp_link sucesso — sem fallback, aguardando PIX', () async {
    final api = _FakeApi();
    final svc = OrderChargeService(api: api);
    final res = await svc.charge(
      placeId: 'p1',
      module: 'cardapio',
      amountCents: 1000,
      product: 'comanda',
    );
    expect(res.usedExternalFallback, isFalse);
    expect(res.needsPixDisplay, isTrue);
    expect(api.mpCalls, 1);
    expect(api.extCalls, 0);
  });

  test('409 sem conta MP — fallback external + confirm', () async {
    final api = _SelectiveApi(mpError: const PayApiException(409, 'no mp'));
    final svc = OrderChargeService(api: api);
    final res = await svc.charge(
      placeId: 'p1',
      module: 'diaria',
      amountCents: 5000,
      product: 'diaria',
    );
    expect(res.usedExternalFallback, isTrue);
    expect(res.isSettled, isTrue);
    expect(api.mpCalls, 1);
    expect(api.extCalls, 1);
    expect(api.confirmCalls, 1);
  });

  test('preferExternal pula mp_link', () async {
    final api = _SelectiveApi();
    final svc = OrderChargeService(api: api);
    final res = await svc.charge(
      placeId: 'p1',
      module: 'diaria',
      amountCents: 5000,
      product: 'diaria',
      preferExternal: true,
    );
    expect(res.usedExternalFallback, isTrue);
    expect(api.mpCalls, 0);
    expect(api.confirmCalls, 1);
  });

  test('PayApiUnavailable propaga — sem fallback offline', () async {
    final svc = OrderChargeService(
      api: _SelectiveApi(mpError: const PayApiUnavailable('offline')),
    );
    expect(
      () => svc.charge(
        placeId: 'p1',
        module: 'cardapio',
        amountCents: 100,
        product: 'comanda',
      ),
      throwsA(isA<PayApiUnavailable>()),
    );
  });
}

/// Fake seletivo: erro so no metodo escolhido.
class _SelectiveApi extends _FakeApi {
  _SelectiveApi({this.mpError}) : super();

  final Object? mpError;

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
  }) {
    if (method == 'mp_link' && mpError != null) {
      mpCalls++;
      return Future.error(mpError!);
    }
    return super.createOrder(
      placeId: placeId,
      module: module,
      amountCents: amountCents,
      method: method,
      product: product,
      description: description,
      items: items,
    );
  }
}
