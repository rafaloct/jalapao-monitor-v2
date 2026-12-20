import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/ticket_product.dart';
import 'package:jalapao_monitor/services/payments/entrance_charge_service.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';
import 'package:jalapao_monitor/widgets/entrance_charge_sheet.dart';
import 'package:material_ui/material_ui.dart';

/// Venda por pessoa (PAY-9) — contadores por categoria, teto no pax e
/// total zero sem pedido. Sem rede: pay-api fake que conta chamadas.
class _CountingApi extends PayApiClient {
  _CountingApi() : super(baseUrl: 'http://test');

  int createCalls = 0;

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
    throw const PayApiUnavailable('offline no teste');
  }
}

const _inteira = TicketProduct(
  id: 'i',
  placeId: 'p1',
  name: 'Inteira adulto',
  priceCents: 5000,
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
  Future<_CountingApi> pumpSheet(
    WidgetTester tester, {
    int pax = 2,
    Size size = const Size(1200, 1600),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = _CountingApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(splashFactory: NoSplash.splashFactory),
        home: Scaffold(
          body: EntranceChargeSheet(
            service: EntranceChargeService(api: api, pb: null),
            placeId: 'p1',
            placeName: 'Cachoeira Teste',
            paxQty: pax,
            prefetchedProducts: const [_inteira, _isento],
          ),
        ),
      ),
    );
    await tester.pump();
    return api;
  }

  String totalText(WidgetTester tester) =>
      tester.widget<Text>(find.byKey(const Key('entrance_cart_total'))).data!;

  testWidgets('contador por categoria limitado ao pax do grupo', (
    tester,
  ) async {
    await pumpSheet(tester, pax: 2);
    expect(find.textContaining('Isento · até 6 anos'), findsOneWidget);
    expect(find.text('PULAR — SEM VENDA PELO APP'), findsOneWidget);

    await tester.tap(find.byKey(const Key('entrance_inc_i')));
    await tester.tap(find.byKey(const Key('entrance_inc_i')));
    await tester.pump();
    expect(totalText(tester), contains('2 de 2'));
    expect(totalText(tester), contains('R\$ 100,00'));

    // Teto atingido: o + de qualquer categoria desabilita.
    final inc = tester.widget<IconButton>(
      find.byKey(const Key('entrance_inc_x')),
    );
    expect(inc.onPressed, isNull);
    expect(find.text('COBRAR R\$ 100,00'), findsOneWidget);
  });

  testWidgets('só isentos encerra sem criar pedido', (tester) async {
    final api = await pumpSheet(tester, pax: 3);
    await tester.tap(find.byKey(const Key('entrance_inc_x')));
    await tester.pump();
    expect(find.text('SÓ ISENTOS — SEM COBRANÇA'), findsOneWidget);

    await tester.tap(find.byKey(const Key('entrance_cart_continue')));
    await tester.pump();
    expect(find.textContaining('Nenhum pedido foi criado'), findsOneWidget);
    expect(api.createCalls, 0);
  });

  // A04 (#215): textos de apoio em 14 sp não podem estourar a folha em
  // retrato estreito (tablet em pé / janela dividida).
  testWidgets('retrato estreito sem overflow com textos em 14 sp', (
    tester,
  ) async {
    await pumpSheet(tester, pax: 2, size: const Size(480, 800));
    await tester.tap(find.byKey(const Key('entrance_inc_i')));
    await tester.tap(find.byKey(const Key('entrance_inc_i')));
    await tester.pump();

    final limite = tester.widget<Text>(find.text('Limite do grupo atingido.'));
    expect(limite.style?.fontSize, 14);
    expect(tester.takeException(), isNull);
  });
}
