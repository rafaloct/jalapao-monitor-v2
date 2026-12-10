import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/screens/catalog_manage_screen.dart';
import 'package:jalapao_monitor/services/catalog/catalog_admin_service.dart';

import '../services/catalog/catalog_admin_service_test.dart'
    show FakeCatalogGateway;

/// Smoke test da tela de gestão de catálogo — gateway fake em memória,
/// sem rede nem providers (a tela é pura, sem timers de sync).
void main() {
  late FakeCatalogGateway gw;

  Widget buildScreen() {
    return MaterialApp(
      // NoSplash: o toolchain pinado não decodifica ink_sparkle.frag no
      // harness de teste desta máquina (falha ambiental que também atinge
      // field_controls_test.dart no baseline). Testamos lógica, não splash.
      theme: ThemeData(splashFactory: NoSplash.splashFactory),
      home: CatalogManageScreen(
        placeId: 'p1',
        placeName: 'Fervedouro da Ceiça',
        service: CatalogAdminService(gateway: gw),
      ),
    );
  }

  setUp(() {
    gw = FakeCatalogGateway();
  });

  testWidgets('lista produtos e itens do place nas duas abas', (tester) async {
    gw.store['ticket_products']!.add({
      'id': 'pb0001',
      'place_id': 'p1',
      'name': 'Entrada adulto',
      'price_cents': 2000,
      'active': true,
    });
    gw.store['menu_items']!.add({
      'id': 'pb0002',
      'item_id': 'mi_a',
      'place_id': 'p1',
      'category': 'Bebidas',
      'name': 'Água mineral',
      'price_cents': 400,
      'is_available': true,
    });

    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();

    // Aba ENTRADA ativa por padrão.
    expect(find.text('Entrada adulto'), findsOneWidget);
    expect(find.text('R\$ 20,00'), findsOneWidget);

    // Troca para aba BALCÃO.
    await tester.tap(find.text('BALCÃO'));
    await tester.pumpAndSettle();
    expect(find.text('Água mineral'), findsOneWidget);
    expect(find.text('NOVO ITEM'), findsOneWidget);
  });

  testWidgets('estado vazio orienta o cadastro', (tester) async {
    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();
    expect(find.text('Nenhum produto de entrada'), findsOneWidget);

    await tester.tap(find.text('BALCÃO'));
    await tester.pumpAndSettle();
    expect(find.text('Nenhum item de balcão'), findsOneWidget);
  });

  testWidgets('formulário de novo produto valida preço e salva', (
    tester,
  ) async {
    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();

    await tester.tap(find.text('NOVO PRODUTO'));
    await tester.pumpAndSettle();
    expect(find.text('Novo produto de entrada'), findsOneWidget);

    // Preço inválido → erro visível, nada salvo.
    await tester.enterText(
      find.widgetWithText(TextField, 'Nome (ex.: Entrada adulto)'),
      'Entrada adulto',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Preço (R\$)'),
      'abc',
    );
    await tester.tap(find.text('SALVAR'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Preço inválido'), findsOneWidget);
    expect(gw.store['ticket_products']!, isEmpty);

    // Preço válido → cria e volta para a lista.
    await tester.enterText(
      find.widgetWithText(TextField, 'Preço (R\$)'),
      '20,00',
    );
    await tester.tap(find.text('SALVAR'));
    await tester.pumpAndSettle();
    expect(gw.store['ticket_products']!, hasLength(1));
    expect(gw.store['ticket_products']!.single['price_cents'], 2000);
    expect(find.text('Entrada adulto'), findsOneWidget);
  });

  testWidgets('desativar item de balcão usa toggle, nunca delete', (
    tester,
  ) async {
    gw.store['menu_items']!.add({
      'id': 'pb0002',
      'item_id': 'mi_a',
      'place_id': 'p1',
      'category': 'Bebidas',
      'name': 'Água mineral',
      'price_cents': 400,
      'is_available': true,
    });

    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();
    await tester.tap(find.text('BALCÃO'));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Indisponibilizar'));
    await tester.pumpAndSettle();

    expect(gw.store['menu_items']!, hasLength(1));
    expect(gw.store['menu_items']!.single['is_available'], isFalse);
    expect(find.textContaining('INDISPONÍVEL'), findsOneWidget);
  });
}
