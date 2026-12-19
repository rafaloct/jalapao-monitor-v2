import "package:material_ui/material_ui.dart";
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/screens/catalog_manage_screen.dart';
import 'package:jalapao_monitor/services/catalog/catalog_admin_service.dart';

import '../services/catalog/catalog_admin_service_test.dart'
    show FakeCatalogGateway;

/// Smoke test da tela de gestão de catálogo — gateway fake em memória,
/// sem rede nem providers (a tela é pura, sem timers de sync).
void main() {
  late FakeCatalogGateway gw;

  Widget buildScreen({String? placeType}) {
    return MaterialApp(
      // NoSplash: o toolchain pinado não decodifica ink_sparkle.frag no
      // harness de teste desta máquina (falha ambiental que também atinge
      // field_controls_test.dart no baseline). Testamos lógica, não splash.
      theme: ThemeData(splashFactory: NoSplash.splashFactory),
      home: CatalogManageScreen(
        placeId: 'p1',
        placeName: 'Fervedouro da Ceiça',
        placeType: placeType,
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
      find.widgetWithText(TextField, 'Preço por pessoa (R\$)'),
      'abc',
    );
    await tester.tap(find.text('SALVAR'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Preço inválido'), findsOneWidget);
    expect(gw.store['ticket_products']!, isEmpty);

    // Preço válido → cria e volta para a lista.
    await tester.enterText(
      find.widgetWithText(TextField, 'Preço por pessoa (R\$)'),
      '20,00',
    );
    await tester.tap(find.text('SALVAR'));
    await tester.pumpAndSettle();
    expect(gw.store['ticket_products']!, hasLength(1));
    expect(gw.store['ticket_products']!.single['price_cents'], 2000);
    expect(find.text('Entrada adulto'), findsOneWidget);
  });

  testWidgets('categoria isento salva preço 0 e motivo do local', (
    tester,
  ) async {
    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();

    await tester.tap(find.text('NOVO PRODUTO'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Nome (ex.: Entrada adulto)'),
      'Criança',
    );
    await tester.tap(find.byKey(const Key('catalog_category_isento')));
    await tester.pumpAndSettle();
    // Isento esconde o preço e pede o motivo (texto livre do local).
    expect(
      find.widgetWithText(TextField, 'Preço por pessoa (R\$)'),
      findsNothing,
    );
    await tester.enterText(
      find.widgetWithText(
        TextField,
        'Motivo (opcional, ex.: criança até 6 anos, morador)',
      ),
      'criança até 5 anos',
    );
    await tester.tap(find.text('SALVAR'));
    await tester.pumpAndSettle();

    final row = gw.store['ticket_products']!.single;
    expect(row['category'], 'isento');
    expect(row['price_cents'], 0);
    expect(row['exemption_reason'], 'criança até 5 anos');
    expect(find.textContaining('Isento (criança até 5 anos)'), findsOneWidget);
  });

  testWidgets('área Naturatins mostra aviso de que não há venda', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(splashFactory: NoSplash.splashFactory),
        home: CatalogManageScreen(
          placeId: 'p1',
          placeName: 'Dunas do Jalapão',
          service: CatalogAdminService(gateway: gw),
          naturatinsManaged: true,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('catalog_naturatins_notice')), findsOneWidget);
    expect(find.textContaining('gestão Naturatins'), findsOneWidget);
  });

  testWidgets('local comum não mostra aviso Naturatins', (tester) async {
    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('catalog_naturatins_notice')), findsNothing);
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

  /// Regressão de produção (tablet release 2026-12-10): a tela quebrava em
  /// branco no device porque importava flutter/material.dart dentro de uma
  /// árvore material_ui — os widgets de material puro não encontram
  /// MaterialLocalizations/Tema do material_ui e falham no build. O harness
  /// clássico deste arquivo usa MaterialApp de flutter/material e mascara o
  /// defeito; este teste reproduz o contexto real de produção.
  group('contexto material_ui (produção)', () {
    testWidgets('renderiza itens dentro de árvore material_ui', (tester) async {
      tester.view.physicalSize = const Size(1280, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      gw.store['menu_items']!.add({
        'id': 'pb0002',
        'item_id': 'AGUA-500',
        'place_id': 'p1',
        'category': 'bebidas',
        'name': 'Água mineral 500ml',
        'price_cents': 500,
        'is_available': true,
        'description': '',
        'photo_ids': <String>[],
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(splashFactory: NoSplash.splashFactory),
          home: CatalogManageScreen(
            placeId: 'p1',
            placeName: 'Anabia Café',
            service: CatalogAdminService(gateway: gw),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final exception = tester.takeException();
      expect(exception, isNull, reason: 'build quebrou: $exception');
      await tester.tap(find.text('BALCÃO'));
      await tester.pumpAndSettle();
      expect(find.text('Água mineral 500ml'), findsOneWidget);
    });
  });

  group('diária padrão', () {
    testWidgets('pousada exibe banner, edita e persiste daily_rate_cents', (
      tester,
    ) async {
      gw.store['places']!.add({'id': 'p1', 'name': 'Pousada Teste'});

      await tester.pumpWidget(buildScreen(placeType: 'pousada'));
      await tester.pumpAndSettle();

      expect(find.text('Diária padrão'), findsOneWidget);
      expect(find.text('Não configurada'), findsOneWidget);

      await tester.tap(find.text('EDITAR DIÁRIA'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), '180,00');
      await tester.tap(find.text('SALVAR'));
      await tester.pumpAndSettle();

      expect(gw.store['places']!.single['daily_rate_cents'], 18000);
      expect(find.text('R\$ 180,00 / noite'), findsOneWidget);
    });

    testWidgets('valor inválido mostra erro sem gravar no gateway', (
      tester,
    ) async {
      gw.store['places']!.add({'id': 'p1', 'name': 'Pousada Teste'});

      await tester.pumpWidget(buildScreen(placeType: 'pousada'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('EDITAR DIÁRIA'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'abc');
      await tester.tap(find.text('SALVAR'));
      await tester.pumpAndSettle();

      expect(find.text('Valor inválido'), findsOneWidget);
      expect(gw.calls.where((c) => c == 'update:places'), isEmpty);
    });

    testWidgets('fervedouro sem diária configurada não exibe banner', (
      tester,
    ) async {
      gw.store['places']!.add({'id': 'p1', 'name': 'Fervedouro'});

      await tester.pumpWidget(buildScreen(placeType: 'fervedouro'));
      await tester.pumpAndSettle();

      expect(find.text('Diária padrão'), findsNothing);
    });
  });

  // A04 (#215): subtítulo/rótulo de desativado em 14 sp não podem estourar
  // o card em retrato estreito; o texto quebra dentro do Expanded.
  testWidgets('retrato estreito sem overflow com textos em 14 sp', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(480, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    gw.store['ticket_products']!.add({
      'id': 'pb0001',
      'place_id': 'p1',
      'name': 'Entrada adulto com nome bem comprido do atrativo',
      'price_cents': 2000,
      'active': false,
    });

    await tester.pumpWidget(buildScreen());
    await tester.pumpAndSettle();

    final desativado = tester.widget<Text>(
      find.text('DESATIVADO — não aparece na cobrança de entrada'),
    );
    expect(desativado.style?.fontSize, 14);
    expect(tester.takeException(), isNull);
  });
}
