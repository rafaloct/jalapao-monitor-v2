import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// O app usa o pacote `material_ui` (MaterialApp, localizações pt-BR).
/// Widget que importa `package:flutter/material.dart` usa outra biblioteca
/// Material: `showDialog`/`MaterialLocalizations.of` não enxergam as
/// localizações do app e quebram com null-check em produção — visto em
/// 2026-12-14 no botão "Vender bilhete" (nada acontecia ao tocar).
void main() {
  test('nenhum arquivo de lib/ importa package:flutter/material.dart', () {
    final offenders = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .where(
          (f) => f.readAsStringSync().contains(
            "import 'package:flutter/material.dart'",
          ),
        )
        .map((f) => f.path)
        .toList();
    expect(
      offenders,
      isEmpty,
      reason: 'use package:material_ui/material_ui.dart',
    );
  });
}
