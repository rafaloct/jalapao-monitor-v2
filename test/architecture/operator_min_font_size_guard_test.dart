import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Guard do A04 (#215), recorte telas do operador: nenhum texto explícito
/// abaixo de 14 sp nas telas da allowlist abaixo. Mesmo padrão do
/// `cleartext_guard_test.dart`: lista explícita e fechada — ampliar o
/// recorte (outra tela entrar no mínimo de 14 sp) é editar esta lista no
/// mesmo PR que sobe os textos dela, nunca afrouxar o guard.
///
/// Fora deste recorte, de propósito: o tema (`lib/theme/`, textos sem
/// `fontSize` explícito herdam dele) e o relatório de impressão (papel,
/// largura física própria). Widgets compartilhados já em 14 sp
/// (`StatusPill`, `ScreenHeader`) não precisam entrar aqui.
void main() {
  const minFontSize = 14.0;

  // Allowlist explícita do recorte A04 (#215). Renomear/remover um destes
  // arquivos quebra o guard até a lista ser atualizada conscientemente.
  const operatorScreens = [
    'lib/screens/history_screen.dart',
    'lib/screens/gestor_screen.dart',
    'lib/screens/session_selector_screen.dart',
    'lib/screens/printer_settings_screen.dart',
    'lib/screens/catalog_manage_screen.dart',
    'lib/widgets/entrance_charge_sheet.dart',
    // Recorte 2 (2026-12-19): demais telas do operador.
    'lib/screens/records_screen.dart',
    'lib/screens/place_visits_screen.dart',
    'lib/screens/ticket_verify_screen.dart',
    'lib/screens/menu_comanda_screen.dart',
    'lib/screens/daily_close_history_screen.dart',
    'lib/screens/onboarding_screen.dart',
    'lib/screens/gestor_login_screen.dart',
    'lib/screens/place_form_screen.dart',
  ];

  test('allowlist do A04 existe e nenhum fontSize explícito é < 14 sp', () {
    final offenders = <String>[];
    final literal = RegExp(r'fontSize:\s*([0-9]+(?:\.[0-9]+)?)');

    for (final path in operatorScreens) {
      final file = File(path);
      expect(
        file.existsSync(),
        isTrue,
        reason:
            '$path sumiu da allowlist do A04 (#215); atualize o guard '
            'no mesmo PR que renomear/remover a tela',
      );
      final lines = file.readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        final line = lines[i];
        if (!line.contains('fontSize:')) continue;
        final match = literal.firstMatch(line);
        if (match == null) {
          // Expressão (variável/cálculo) escapa da varredura: exige revisão
          // humana em vez de passar em silêncio abaixo do mínimo.
          offenders.add(
            '$path:${i + 1}: fontSize não-literal '
            '(revisar manualmente contra o mínimo de 14 sp)',
          );
        } else if (double.parse(match.group(1)!) < minFontSize) {
          offenders.add(
            '$path:${i + 1}: fontSize ${match.group(1)} '
            '< 14 sp (A04, #215)',
          );
        }
      }
    }

    expect(offenders, isEmpty, reason: offenders.join('\n'));
  });
}
