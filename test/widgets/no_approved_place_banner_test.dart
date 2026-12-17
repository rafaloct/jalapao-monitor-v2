import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:jalapao_monitor/services/device_session.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:jalapao_monitor/widgets/no_approved_place_banner.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

String _jwt(DateTime exp) {
  String part(Map<String, dynamic> m) =>
      base64Url.encode(utf8.encode(jsonEncode(m))).replaceAll('=', '');
  return '${part({'alg': 'HS256'})}.'
      '${part({'exp': exp.millisecondsSinceEpoch ~/ 1000, 'type': 'auth'})}.sig';
}

Widget _app(DeviceSession? session) {
  const banner = Scaffold(body: NoApprovedPlaceBanner());
  return MaterialApp(
    theme: JalapaoTheme.fieldHighContrast,
    home: session == null
        ? banner
        : ChangeNotifierProvider<DeviceSession>.value(
            value: session,
            child: banner,
          ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;
  final now = DateTime.utc(2026, 12, 17, 12);

  testWidgets('tablet novo sem conta: a tela de espera oferece o vínculo', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    var calls = 0;
    final session = DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async {
        calls++;
        return _jwt(now.add(const Duration(days: 7)));
      },
      now: () => now,
    );
    await session.restore();

    await tester.pumpWidget(_app(session));
    expect(find.text('VINCULAR CONTA DO POSTO'), findsOneWidget);
    expect(find.textContaining('Vincule a conta do posto'), findsOneWidget);

    await tester.tap(find.byKey(const Key('no_place_link_posto')));
    await tester.pumpAndSettle();
    expect(find.text('Vincular conta do posto'), findsOneWidget);

    await tester.enterText(
      find.byType(TextField).at(0),
      'posto-01@exemplo.invalid',
    );
    await tester.enterText(find.byType(TextField).at(1), 'x');
    await tester.tap(find.text('VINCULAR'));
    await tester.pumpAndSettle();

    expect(calls, 1);
    expect(session.isLinked, isTrue);
    expect(find.text('Vincular conta do posto'), findsNothing);
    expect(find.byKey(const Key('no_place_link_posto')), findsNothing);
    expect(find.textContaining('Peça ao gestor'), findsOneWidget);
  });

  testWidgets('sem DeviceSession na árvore: só o aviso, sem botão', (
    tester,
  ) async {
    await tester.pumpWidget(_app(null));
    expect(
      find.text('Nenhum local aprovado vinculado a este tablet'),
      findsOneWidget,
    );
    expect(find.byKey(const Key('no_place_link_posto')), findsNothing);
  });
}
