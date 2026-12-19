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
}
