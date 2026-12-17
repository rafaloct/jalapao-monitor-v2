import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/screens/menu_comanda_screen.dart';
import 'package:jalapao_monitor/theme/jalapao_theme.dart';
import 'package:material_ui/material_ui.dart';

/// Luminância relativa WCAG 2.x.
double _lum(Color c) {
  double ch(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

double _contrast(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  testWidgets('título da comanda é legível sobre o fundo claro', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: JalapaoTheme.themeData,
        home: Builder(
          builder: (context) => Scaffold(
            appBar: buildComandaAppBar(context, 'Restaurante Teste'),
          ),
        ),
      ),
    );

    final title = find.text('COMANDA — Restaurante Teste');
    expect(title, findsOneWidget);

    final fg = DefaultTextStyle.of(tester.element(title)).style.color!;
    final bg = tester.widget<AppBar>(find.byType(AppBar)).backgroundColor!;

    expect(bg, JalapaoTheme.background);
    expect(fg, JalapaoTheme.textPrimary);
    expect(_contrast(fg, bg), greaterThanOrEqualTo(4.5));
  });
}
