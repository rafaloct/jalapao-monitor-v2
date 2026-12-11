// F3 — tela de cobranças do dia com API falsa (sem rede, sem Hive).
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:jalapao_monitor/screens/charges_today_screen.dart';
import 'package:jalapao_monitor/services/payments/pay_api_client.dart';
import 'package:jalapao_monitor/widgets/ticket_qr_card.dart';

class _FakeApi extends PayApiClient {
  final List<PayOrder>? orders;
  final bool fail;
  _FakeApi({this.orders, this.fail = false});

  @override
  Future<List<PayOrder>> listOrders({
    required String placeId,
    String? module,
    int limit = 50,
  }) async {
    if (fail) throw const PayApiUnavailable('offline');
    return orders ?? const [];
  }

  @override
  Future<IssuedTicket> issueTicket({
    required String placeId,
    required String product,
    String? orderRef,
  }) async => IssuedTicket(
    ticketId: 'tkt_test',
    payload: 'P',
    signature: 'S',
    qrText: 'P|S',
    validUntil: DateTime.utc(2030, 1, 1),
    disclaimer: 'teste',
  );
}

PayOrder _o(String ref, DateTime at, String status) => PayOrder(
  orderRef: ref,
  placeId: 'p1',
  module: 'ticket',
  method: 'external',
  product: 'Entrada adulto',
  description: '',
  amountCents: 2000,
  feeCents: 0,
  status: status,
  createdAt: at,
);

Future<void> _pump(WidgetTester tester, PayApiClient api) async {
  await tester.pumpWidget(
    // Mesmo contexto de produção (material_ui), ver catalog_manage_screen_test.
    MaterialApp(
      theme: ThemeData(splashFactory: NoSplash.splashFactory),
      home: ChargesTodayScreen(
        placeId: 'p1',
        placeName: 'Cachoeira X',
        api: api,
      ),
    ),
  );
  // Sem pumpAndSettle: o app tem timers de sync (AGENTS.md).
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final now = DateTime.now().toUtc();
  final hoje = now.subtract(const Duration(minutes: 1));
  final ontem = now.subtract(const Duration(days: 2));

  testWidgets('lista só as cobranças de hoje, com status legível', (
    tester,
  ) async {
    await _pump(
      tester,
      _FakeApi(
        orders: [
          _o('a', hoje, 'paid'),
          _o('b', hoje.subtract(const Duration(minutes: 1)), 'awaiting'),
          _o('c', ontem, 'paid'),
        ],
      ),
    );
    expect(find.text('Cobranças de hoje · Cachoeira X'), findsOneWidget);
    expect(find.byType(ListTile), findsNWidgets(2));
    expect(find.textContaining('Pago'), findsOneWidget);
    expect(find.textContaining('Aguardando PIX'), findsOneWidget);
    expect(find.textContaining('sem ticket ainda'), findsOneWidget);
    expect(find.textContaining('R\$ 20,00'), findsNWidgets(2));
  });

  testWidgets('sem cobranças hoje mostra estado vazio', (tester) async {
    await _pump(tester, _FakeApi(orders: [_o('c', ontem, 'paid')]));
    expect(find.text('Nenhuma cobrança hoje'), findsOneWidget);
    expect(find.byType(ListTile), findsNothing);
  });

  testWidgets('toque em entrada paga abre o ticket com QR (sem exceção)', (
    tester,
  ) async {
    // Tamanho real do tablet de campo (1280x800): overflow só aparece aqui.
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await _pump(tester, _FakeApi(orders: [_o('a', hoje, 'paid')]));
    await tester.tap(find.byType(ListTile));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(tester.takeException(), isNull);
    expect(find.byType(TicketQrCard), findsOneWidget);
    expect(find.text('FECHAR'), findsOneWidget);
  });

  testWidgets('falha de rede mostra aviso e botão de tentar de novo', (
    tester,
  ) async {
    await _pump(tester, _FakeApi(fail: true));
    expect(
      find.text('Sem conexão com o servidor de pagamentos.'),
      findsOneWidget,
    );
    expect(find.text('TENTAR DE NOVO'), findsOneWidget);
  });
}
