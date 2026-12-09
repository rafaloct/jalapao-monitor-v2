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
}
