import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:jalapao_monitor/widgets/screen_header.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;

  testWidgets('OccupancyGaugePill fits a narrow field-header budget', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(400, 240);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: JalapaoTheme.fieldHighContrast,
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 199.6,
              child: OccupancyGaugePill(
                occupancy: 1,
                capacity: 100,
                hint: 'segure p/ ajustar',
                onLongPress: () {},
              ),
            ),
          ),
        ),
      ),
    );

    expect(
      tester.takeException(),
      isNull,
      reason: 'o pill não pode overflowar no espaço estreito do header',
    );
    expect(tester.getSize(find.byType(OccupancyGaugePill)).width, 199.6);
  });

  group('HeaderActionsBar — Gestor/Sync nunca somem (campo 2026-12-18)', () {
    Widget bar() {
      HeaderActionButton action(String label) => HeaderActionButton(
        icon: Icons.circle,
        label: label,
        tooltip: label,
        onPressed: () {},
      );
      return MaterialApp(
        theme: JalapaoTheme.fieldHighContrast,
        home: Scaffold(
          body: Align(
            alignment: Alignment.topCenter,
            child: SizedBox(
              height: ScreenHeader.height,
              child: HeaderActionsBar(
                scrollableActions: [
                  action('Bilhete'),
                  action('Menu'),
                  action('Contas'),
                  action('Caixa'),
                  action('Hist.'),
                  action('Local'),
                ],
                pinnedActions: [
                  action('Gestor'),
                  const SizedBox(width: 4),
                  SyncBadge(
                    pending: 0,
                    hasError: false,
                    lastSyncAt: DateTime(2026, 12, 18, 20, 30),
                    onTap: () {},
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    for (final width in [800.0, 1280.0]) {
      testWidgets('Gestor e Sync visíveis sem rolar em ${width}dp', (
        tester,
      ) async {
        tester.view.physicalSize = Size(width, 400);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(bar());
        await tester.pump();

        expect(tester.takeException(), isNull);
        for (final label in ['Gestor', 'Sincronizado às 20:30']) {
          final finder = find.text(label);
          expect(finder, findsOneWidget, reason: label);
          final rect = tester.getRect(finder);
          expect(rect.left, greaterThanOrEqualTo(0), reason: label);
          expect(
            rect.right,
            lessThanOrEqualTo(width),
            reason: '$label fora da tela em ${width}dp: $rect',
          );
        }
      });
    }

    testWidgets('transbordo mostra indicador de rolagem', (tester) async {
      tester.view.physicalSize = const Size(800, 400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(bar());
      await tester.pump();

      expect(find.byKey(HeaderActionsBar.scrollHintKey), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right), findsOneWidget);
    });

    testWidgets('sem transbordo não mostra indicador', (tester) async {
      tester.view.physicalSize = const Size(1280, 400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(
        MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: Scaffold(
            body: HeaderActionsBar(
              scrollableActions: [
                HeaderActionButton(
                  icon: Icons.circle,
                  label: 'Menu',
                  tooltip: 'Menu',
                  onPressed: () {},
                ),
              ],
              pinnedActions: [
                SyncBadge(
                  pending: 0,
                  hasError: false,
                  lastSyncAt: DateTime(2026, 12, 18, 20, 30),
                  onTap: () {},
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.byKey(HeaderActionsBar.scrollHintKey), findsNothing);
      expect(find.text('Sincronizado às 20:30'), findsOneWidget);
    });
  });

  group('SyncBadge sem locais', () {
    Future<void> pump(
      WidgetTester tester, {
      int pending = 0,
      bool hasError = false,
      bool noPlaces = false,
      DateTime? lastSyncAt,
    }) {
      return tester.pumpWidget(
        MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: Scaffold(
            body: Center(
              child: SyncBadge(
                pending: pending,
                hasError: hasError,
                noPlaces: noPlaces,
                lastSyncAt: lastSyncAt,
                onTap: () {},
                tooltip: 'Sincronizar',
              ),
            ),
          ),
        ),
      );
    }

    testWidgets('sem local ativo não mostra "Sync OK"', (tester) async {
      await pump(tester, noPlaces: true);
      expect(find.text('Sync OK'), findsNothing);
      expect(find.text(SyncBadge.noPlacesLabel), findsOneWidget);
      expect(find.byIcon(Icons.location_off), findsOneWidget);
      final tip = tester.widget<Tooltip>(find.byType(Tooltip));
      expect(tip.message, SyncBadge.noPlacesTooltip);
    });

    testWidgets('sem sync confirmado mostra estado explícito (#321)', (
      tester,
    ) async {
      await pump(tester);
      expect(find.text('Ainda não sincronizou'), findsOneWidget);
      expect(find.text(SyncBadge.noPlacesLabel), findsNothing);
    });

    testWidgets('com sync confirmado mostra a hora local (#321)', (
      tester,
    ) async {
      await pump(tester, lastSyncAt: DateTime(2026, 12, 17, 9, 5));
      expect(find.text('Sincronizado às 09:05'), findsOneWidget);
    });

    test('formatLastSyncLabel nunca inventa horário', () {
      expect(formatLastSyncLabel(null), 'Ainda não sincronizou');
      expect(
        formatLastSyncLabel(DateTime(2026, 12, 17, 23, 59)),
        'Sincronizado às 23:59',
      );
    });

    testWidgets('pendência e erro têm prioridade sobre "Sem locais"', (
      tester,
    ) async {
      await pump(tester, noPlaces: true, pending: 2);
      expect(find.text('2 pend.'), findsOneWidget);
      await pump(tester, noPlaces: true, hasError: true);
      expect(find.text('Offline'), findsOneWidget);
      expect(find.text(SyncBadge.noPlacesLabel), findsNothing);
    });
  });

  group('#374 tribunal das telas — retrato/paisagem', () {
    Widget barAt(Size size) {
      HeaderActionButton action(String label) => HeaderActionButton(
        icon: Icons.circle,
        label: label,
        tooltip: label,
        onPressed: () {},
      );
      return MaterialApp(
        theme: JalapaoTheme.fieldHighContrast,
        home: Scaffold(
          body: Align(
            alignment: Alignment.topCenter,
            child: SizedBox(
              width: size.width,
              height: ScreenHeader.height,
              child: HeaderActionsBar(
                scrollableActions: [
                  action('Bilhete'),
                  action('Menu'),
                  action('Contas'),
                  action('Caixa'),
                  action('Hist.'),
                ],
                pinnedActions: [
                  action('Gestor'),
                  const SizedBox(width: 4),
                  SyncBadge(
                    pending: 0,
                    hasError: false,
                    lastSyncAt: DateTime(2026, 12, 18, 20, 30),
                    onTap: () {},
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    void setView(WidgetTester tester, Size size) {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
    }

    bool onScreen(WidgetTester tester, String label, double width) {
      final rect = tester.getRect(find.text(label));
      return rect.left >= 0 && rect.right <= width;
    }

    testWidgets('retrato estreito: Gestor/Sync visíveis, chevron leva a '
        'Contas/Caixa/Hist./Menu/Bilhete', (tester) async {
      // Largura típica da barra em retrato depois de Local/seletor/data.
      setView(tester, const Size(360, 960));
      await tester.pumpWidget(barAt(const Size(360, 960)));
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(onScreen(tester, 'Gestor', 360), isTrue);
      // Rótulo compacto em retrato, mesma informação.
      expect(find.text('Sync 20:30'), findsOneWidget);
      expect(onScreen(tester, 'Sync 20:30', 360), isTrue);
      // Nada some sem indicação: chevron tocável presente.
      expect(find.byKey(HeaderActionsBar.scrollHintKey), findsOneWidget);

      for (final label in ['Bilhete', 'Menu', 'Contas', 'Caixa', 'Hist.']) {
        var guard = 0;
        while (!onScreen(tester, label, 360) && guard++ < 8) {
          await tester.tap(find.byKey(HeaderActionsBar.scrollHintKey));
          await tester.pumpAndSettle();
        }
        expect(
          onScreen(tester, label, 360),
          isTrue,
          reason: '$label inalcançável em retrato',
        );
      }
    });

    testWidgets('paisagem larga: todas as ações visíveis sem rolar', (
      tester,
    ) async {
      setView(tester, const Size(1280, 800));
      await tester.pumpWidget(barAt(const Size(1280, 800)));
      await tester.pump();

      expect(tester.takeException(), isNull);
      for (final label in [
        'Bilhete',
        'Menu',
        'Contas',
        'Caixa',
        'Hist.',
        'Gestor',
        'Sincronizado às 20:30',
      ]) {
        expect(onScreen(tester, label, 1280), isTrue, reason: label);
      }
      expect(find.byKey(HeaderActionsBar.scrollHintKey), findsNothing);
    });

    testWidgets('tocar no sync mostra progresso e resultado com '
        'pendências', (tester) async {
      setView(tester, const Size(1280, 800));
      final gate = Completer<void>();
      await tester.pumpWidget(
        MaterialApp(
          theme: JalapaoTheme.fieldHighContrast,
          home: Scaffold(
            body: Center(
              child: SyncBadge(
                pending: 2,
                hasError: false,
                lastSyncAt: DateTime(2026, 12, 18, 20, 30),
                onTap: () => gate.future,
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.byType(SyncBadge));
      await tester.pump();
      expect(find.text(SyncBadge.syncingLabel), findsOneWidget);

      gate.complete();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(
        find.text('2 registros aguardando envio · Sincronizado às 20:30'),
        findsOneWidget,
      );
    });

    testWidgets('chip de ocupação não trunca LIVRE/ATENÇÃO', (
      tester,
    ) async {
      for (final (size, occupancy, label) in [
        (const Size(1280, 800), 10, 'LIVRE · 10%'),
        (const Size(1280, 800), 90, 'ATENÇÃO · 90%'),
        (const Size(600, 960), 90, 'ATENÇÃO'),
        (const Size(600, 960), 10, 'LIVRE'),
      ]) {
        setView(tester, size);
        await tester.pumpWidget(
          MaterialApp(
            theme: JalapaoTheme.fieldHighContrast,
            home: Scaffold(
              body: Center(
                child: OccupancyGaugePill(occupancy: occupancy, capacity: 100),
              ),
            ),
          ),
        );
        await tester.pump();
        expect(tester.takeException(), isNull, reason: label);
        final text = tester.widget<Text>(find.text(label));
        expect(text.overflow, isNot(TextOverflow.ellipsis), reason: label);
        expect(
          tester.getSize(find.text(label)).width,
          greaterThan(40),
          reason: '$label truncado em $size',
        );
      }
    });
  });
}
