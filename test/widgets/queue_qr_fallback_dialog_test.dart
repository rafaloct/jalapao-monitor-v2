import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/widgets/queue_qr_fallback_dialog.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<void> pumpDialog(
    WidgetTester tester, {
    required bool canReprint,
    double width = 360,
  }) async {
    tester.view.physicalSize = Size(width, 760);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        // NoSplash: o toolchain pinado não decodifica ink_sparkle.frag no
        // harness desta máquina; o teste é de layout/lógica, não visual.
        theme: ThemeData(splashFactory: NoSplash.splashFactory),
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: ElevatedButton(
                onPressed: () => showDialog<void>(
                  context: context,
                  barrierLabel: 'Fechar',
                  builder: (_) => QueueQrFallbackDialog(
                    groupCode: 'G-001',
                    url: 'https://example.com/fila/abc123',
                    canReprint: canReprint,
                    onReprint: () {},
                  ),
                ),
                child: const Text('abrir'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('abrir'));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'QR fallback com reimpressão não estoura largura estreita (regressão FTL: 39px)',
    (tester) async {
      await pumpDialog(tester, canReprint: true);

      expect(find.text('REIMPRIMIR PAPEL'), findsOneWidget);
      expect(find.text('FECHAR'), findsOneWidget);
      // Se houver RenderFlex overflow o widget test falha com exceção antes
      // de chegar aqui — chegar ao fim é a própria asserção de layout.
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('sem receipt durável omite o botão de reimpressão', (
    tester,
  ) async {
    await pumpDialog(tester, canReprint: false);

    expect(find.text('REIMPRIMIR PAPEL'), findsNothing);
    expect(find.text('FECHAR'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
