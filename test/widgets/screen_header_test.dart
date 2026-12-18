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
