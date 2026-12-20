import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:jalapao_monitor/screens/activation_screen.dart';
import 'package:jalapao_monitor/services/activation_service.dart';
import 'package:jalapao_monitor/services/device_session.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

String _jwt(DateTime exp) {
  String part(Map<String, dynamic> m) =>
      base64Url.encode(utf8.encode(jsonEncode(m))).replaceAll('=', '');
  return '${part({'alg': 'HS256'})}.'
      '${part({'exp': exp.millisecondsSinceEpoch ~/ 1000, 'type': 'auth'})}.sig';
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;
  final now = DateTime.utc(2026, 12, 19, 12);

  Future<DeviceSession> linkedSession() async {
    final session = DeviceSession(
      vault: MemoryPostoVault(),
      authenticate: (_, _, _) async => _jwt(now.add(const Duration(days: 7))),
      now: () => now,
    );
    await session.link('demo@exemplo.invalid', 'x');
    return session;
  }

  Widget app(DeviceSession session, ActivationService service) {
    return MaterialApp(
      theme: JalapaoTheme.fieldHighContrast,
      home: ChangeNotifierProvider<DeviceSession>.value(
        value: session,
        child: ActivationScreen(service: service),
      ),
    );
  }

  testWidgets('ativa com chave e mostra teste até dd/mm', (tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final session = await linkedSession();
    final service = ActivationService(
      poster: (_, _, _) async => (
        statusCode: 200,
        json: {
          'placeId': 'plc_sintetico',
          'plan': 'demo',
          'trialExpiresAt': '2027-01-31T12:00:00.000Z',
        },
      ),
    );
    await tester.pumpWidget(app(session, service));
    expect(find.text('Ativar período de teste'), findsOneWidget);
    expect(find.byKey(const Key('activation_email')), findsNothing);

    await tester.enterText(
      find.byKey(const Key('activation_key')),
      ['JM', '0123', '4567', '89AB', 'CDE0'].join('-'),
    );
    await tester.tap(find.byKey(const Key('activation_submit')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('activation_success')), findsOneWidget);
    expect(find.textContaining('teste até'), findsOneWidget);
    expect(find.byKey(const Key('activation_error')), findsNothing);
  });

  testWidgets('chave recusada mostra erro genérico e mantém a tela', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final session = await linkedSession();
    final service = ActivationService(
      poster: (_, _, _) async =>
          (statusCode: 400, json: {'error': 'activation_denied'}),
    );
    await tester.pumpWidget(app(session, service));
    await tester.enterText(
      find.byKey(const Key('activation_key')),
      ['JM', '0123', '4567', '89AB', 'CDE0'].join('-'),
    );
    await tester.tap(find.byKey(const Key('activation_submit')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('activation_error')), findsOneWidget);
    expect(find.textContaining('não aceita'), findsOneWidget);
    expect(find.byKey(const Key('activation_success')), findsNothing);
  });
}
