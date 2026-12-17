import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:jalapao_monitor/services/payments/pay_api_client.dart';
import 'package:jalapao_monitor/widgets/pix_qr_dialog.dart';

// PNG 1x1 transparente valido para teste de Image.memory sem asset externo.
const String _tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

PayOrder _order({String status = 'awaiting'}) => PayOrder(
  orderRef: 'ord_test_1234',
  placeId: 'pousada_1',
  module: 'diaria',
  method: 'mp_link',
  product: 'diaria',
  description: 'Diaria',
  amountCents: 15000,
  feeCents: 150,
  status: status,
  pixQrCode: '00020101021226580014BR.GOV.BCB.PIX',
  pixQrBase64: _tinyPngBase64,
);

void main() {
  testWidgets('renderiza titulo, valor BRL, QR e copia codigo PIX', (
    tester,
  ) async {
    String? copiedText;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copiedText = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PixQrDialog(
            order: _order(),
            title: 'Diária · Ana',
            pollOrder: (_) async => _order(),
            pollInterval: const Duration(seconds: 30),
          ),
        ),
      ),
    );

    expect(find.text('Diária · Ana'), findsOneWidget);
    expect(find.text('R\$ 150,00', findRichText: true), findsNothing);
    expect(find.text('Total: R\$ 150,00'), findsOneWidget);
    expect(find.text('ord_test_1234'), findsOneWidget);
    expect(find.byType(Image), findsOneWidget);
    expect(find.text('COPIAR CÓDIGO PIX'), findsOneWidget);

    await tester.tap(find.text('COPIAR CÓDIGO PIX'));
    await tester.pump();

    expect(copiedText, '00020101021226580014BR.GOV.BCB.PIX');
    expect(find.text('CÓDIGO PIX COPIADO'), findsOneWidget);
  });

  testWidgets('faz polling e retorna PixQrOutcome.paid quando liquidar', (
    tester,
  ) async {
    var calls = 0;
    PixQrOutcome? outcome;

    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (ctx) => Center(
            child: ElevatedButton(
              onPressed: () async {
                outcome = await showPixQrDialog(
                  ctx,
                  order: _order(),
                  title: 'Diária · João',
                  pollInterval: const Duration(milliseconds: 50),
                  pollOrder: (_) async {
                    calls++;
                    return _order(status: calls >= 2 ? 'paid' : 'awaiting');
                  },
                );
              },
              child: const Text('ABRIR'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('ABRIR'));
    await tester.pump();
    expect(find.text('Diária · João'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 60));
    expect(calls, 1);
    expect(outcome, isNull);

    await tester.pump(const Duration(milliseconds: 60));
    await tester.pump(const Duration(milliseconds: 300));
    expect(calls, 2);
    expect(outcome, PixQrOutcome.paid);
    expect(find.text('Diária · João'), findsNothing);
  });

  testWidgets('fechar manualmente retorna PixQrOutcome.awaiting sem timers', (
    tester,
  ) async {
    PixQrOutcome? outcome;

    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (ctx) => Center(
            child: ElevatedButton(
              onPressed: () async {
                outcome = await showPixQrDialog(
                  ctx,
                  order: _order(),
                  title: 'Diária · Maria',
                  pollInterval: const Duration(milliseconds: 50),
                  pollOrder: (_) async => _order(),
                );
              },
              child: const Text('ABRIR'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('ABRIR'));
    await tester.pump();
    expect(find.text('FECHAR (AGUARDANDO PIX)'), findsOneWidget);

    await tester.tap(find.text('FECHAR (AGUARDANDO PIX)'));
    await tester.pump();
    expect(outcome, PixQrOutcome.awaiting);
    expect(find.text('Diária · Maria'), findsNothing);
  });

  testWidgets('para polling ao atingir maxPollAttempts e exibe aviso', (
    tester,
  ) async {
    var calls = 0;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PixQrDialog(
            order: _order(),
            title: 'Diária · Timeout',
            pollInterval: const Duration(milliseconds: 50),
            maxPollAttempts: 2,
            pollOrder: (_) async {
              calls++;
              return _order(status: 'awaiting');
            },
          ),
        ),
      ),
    );

    await tester.pump(const Duration(milliseconds: 60));
    await tester.pump(const Duration(milliseconds: 60));
    await tester.pump(const Duration(milliseconds: 60));
    await tester.pump(const Duration(milliseconds: 120));

    expect(calls, 2);
    expect(
      find.text('Tempo de espera atingido — confira no extrato ou feche.'),
      findsOneWidget,
    );
  });
}
