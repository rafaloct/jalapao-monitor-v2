import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/manual_adjustment_event.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:jalapao_monitor/widgets/ephemeral_code_badge.dart';
import 'package:jalapao_monitor/widgets/manual_adjustment_dialog.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('AUD-3 UI — Código efêmero e ajuste manual auditável', () {
    testWidgets('EphemeralCodeBadge exibe G-### e aviso LGPD sem campo livre', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: JalapaoTheme.themeData,
          home: const Scaffold(
            body: Padding(
              padding: EdgeInsets.all(16),
              child: EphemeralCodeBadge(code: 'G-014'),
            ),
          ),
        ),
      );

      expect(find.text('G-014'), findsOneWidget);
      expect(find.textContaining('LGPD'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets(
      'showManualAdjustmentDialog exige mudança de valor + motivo obrigatório',
      (tester) async {
        ManualAdjustmentSubmission? result;

        await tester.pumpWidget(
          MaterialApp(
            theme: JalapaoTheme.themeData,
            home: Builder(
              builder: (context) => Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () async {
                      result = await showManualAdjustmentDialog(
                        context: context,
                        placeName: 'Fervedouro da Ceiça',
                        actorId: 'operador:TAB-01',
                        currentOccupancy: 6,
                        currentCapacity: 10,
                        allowCapacityAdjustment: true,
                      );
                    },
                    child: const Text('ABRIR'),
                  ),
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('ABRIR'));
        await tester.pumpAndSettle();

        expect(find.text('AJUSTE MANUAL AUDITÁVEL'), findsOneWidget);
        expect(find.textContaining('Dec. 099/2026'), findsOneWidget);

        ElevatedButton confirmButton() => tester.widget<ElevatedButton>(
          find.widgetWithText(ElevatedButton, 'REGISTRAR AJUSTE'),
        );

        // Inicialmente desabilitado (sem alteração e sem motivo)
        expect(confirmButton().onPressed, isNull);

        // Altera capacidade de 10 para 9, mas ainda sem motivo -> continua desabilitado
        await tester.tap(find.byIcon(Icons.remove_circle_outline));
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNull);

        // Seleciona categoria "Outro motivo" com texto curto (<5 chars) -> continua desabilitado
        await tester.ensureVisible(find.text('Outro motivo'));
        await tester.tap(find.text('Outro motivo'));
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNull);

        await tester.ensureVisible(find.byType(TextField));
        await tester.enterText(find.byType(TextField), 'abc');
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNull);

        // Seleciona categoria estruturada "Condição ambiental" -> habilita!
        await tester.ensureVisible(find.text('Condição ambiental'));
        await tester.tap(find.text('Condição ambiental'));
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNotNull);

        await tester.ensureVisible(find.text('REGISTRAR AJUSTE'));
        await tester.tap(find.text('REGISTRAR AJUSTE'));
        await tester.pumpAndSettle();

        expect(result, isNotNull);
        expect(result!.adjustmentType, ManualAdjustmentType.capacityOverride);
        expect(result!.newValue, 9);
        expect(
          result!.reasonCategory,
          ManualAdjustmentReasonCategory.environmentalCondition,
        );
        expect(
          result!.reason,
          contains('Condição ambiental'.toLowerCase().substring(0, 5)),
        );
      },
    );

    testWidgets(
      'showQueueRemovalReasonDialog exige motivo antes de liberar remoção',
      (tester) async {
        ({String reasonCategory, String reason})? result;

        await tester.pumpWidget(
          MaterialApp(
            theme: JalapaoTheme.themeData,
            home: Builder(
              builder: (context) => Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () async {
                      result = await showQueueRemovalReasonDialog(
                        context: context,
                        groupCode: 'G-003',
                        paxQty: 4,
                        actorId: 'operador:TAB-01',
                      );
                    },
                    child: const Text('REMOVER'),
                  ),
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('REMOVER'));
        await tester.pumpAndSettle();

        ElevatedButton confirmButton() => tester.widget<ElevatedButton>(
          find.widgetWithText(ElevatedButton, 'CONFIRMAR REMOÇÃO'),
        );

        expect(confirmButton().onPressed, isNull);

        await tester.tap(find.text('Registro duplicado'));
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNotNull);

        await tester.tap(find.text('CONFIRMAR REMOÇÃO'));
        await tester.pumpAndSettle();

        expect(result, isNotNull);
        expect(
          result!.reasonCategory,
          ManualAdjustmentReasonCategory.duplicateEntry,
        );
        expect(result!.reason.length, greaterThanOrEqualTo(5));
      },
    );

    testWidgets(
      'showQueueRemovalReasonDialog resolve motivos comuns com 1 toque sem abrir teclado',
      (tester) async {
        ({String reasonCategory, String reason})? result;

        await tester.pumpWidget(
          MaterialApp(
            theme: JalapaoTheme.themeData,
            home: Builder(
              builder: (context) => Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () async {
                      result = await showQueueRemovalReasonDialog(
                        context: context,
                        groupCode: 'G-009',
                        paxQty: 2,
                        actorId: 'operador:TAB-02',
                      );
                    },
                    child: const Text('REMOVER'),
                  ),
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('REMOVER'));
        await tester.pumpAndSettle();

        expect(find.byType(TextField), findsNothing);
        expect(find.text('Grupo desistiu'), findsOneWidget);
        expect(find.text('Lançamento errado / teste'), findsOneWidget);

        await tester.tap(find.text('Grupo desistiu'));
        await tester.pumpAndSettle();

        expect(find.byType(TextField), findsNothing);
        expect(find.text('Adicionar observação (opcional)'), findsOneWidget);

        await tester.tap(find.text('CONFIRMAR REMOÇÃO'));
        await tester.pumpAndSettle();

        expect(result, isNotNull);
        expect(result!.reasonCategory, ManualAdjustmentReasonCategory.other);
        expect(result!.reason, contains('desistiu'));
      },
    );

    testWidgets(
      'showQueueRemovalReasonDialog abre campo obrigatório em Outro motivo',
      (tester) async {
        ({String reasonCategory, String reason})? result;

        await tester.pumpWidget(
          MaterialApp(
            theme: JalapaoTheme.themeData,
            home: Builder(
              builder: (context) => Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () async {
                      result = await showQueueRemovalReasonDialog(
                        context: context,
                        groupCode: 'G-010',
                        paxQty: 3,
                        actorId: 'operador:TAB-02',
                      );
                    },
                    child: const Text('REMOVER'),
                  ),
                ),
              ),
            ),
          ),
        );

        await tester.tap(find.text('REMOVER'));
        await tester.pumpAndSettle();

        ElevatedButton confirmButton() => tester.widget<ElevatedButton>(
          find.widgetWithText(ElevatedButton, 'CONFIRMAR REMOÇÃO'),
        );

        await tester.tap(find.text('Outro motivo'));
        await tester.pumpAndSettle();

        expect(find.byType(TextField), findsOneWidget);
        expect(confirmButton().onPressed, isNull);

        await tester.enterText(find.byType(TextField), 'Motivo específico');
        await tester.pumpAndSettle();
        expect(confirmButton().onPressed, isNotNull);

        await tester.tap(find.text('CONFIRMAR REMOÇÃO'));
        await tester.pumpAndSettle();

        expect(result?.reasonCategory, ManualAdjustmentReasonCategory.other);
        expect(result?.reason, 'Motivo específico');
      },
    );
  });
}
