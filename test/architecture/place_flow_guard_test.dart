import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Guard do incidente Soninho/Encanto (2026-12-13): o seletor de local da
/// tela de reservas listava todos os locais aprovados, e o operador do
/// fervedouro passou a registrar grupos como reserva/check-in — sem fila →
/// água → concluído e com grupos presos de um dia para o outro. Toda tela
/// com `PlaceSelectorButton` deve oferecer apenas locais do próprio fluxo
/// (`Place.flowOf`, a mesma matriz do HomeRouter).
void main() {
  const screens = {
    'lib/screens/place_reservation_screen.dart': 'PlaceFlow.reservation',
    'lib/screens/place_visits_screen.dart': 'PlaceFlow.counter',
  };

  test('telas com seletor de local filtram pelo próprio fluxo', () {
    for (final entry in screens.entries) {
      final src = File(entry.key).readAsStringSync();
      expect(
        src,
        contains('PlaceSelectorButton('),
        reason: '${entry.key} não tem mais seletor — revise este guard',
      );
      expect(
        RegExp(
          r'approvedPlaces\s*\.where\(\s*\(p\)\s*=>\s*p\.flow\s*==\s*' +
              RegExp.escape(entry.value),
        ).hasMatch(src),
        isTrue,
        reason:
            '${entry.key} oferece locais de outro fluxo no seletor '
            '(esperado filtro por ${entry.value})',
      );
    }
  });

  test('nenhuma outra tela usa PlaceSelectorButton sem entrar no guard', () {
    final users = Directory('lib/screens')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'))
        .where((f) => f.readAsStringSync().contains('PlaceSelectorButton('))
        .map((f) => f.path.replaceAll(r'\', '/'))
        .toSet();
    expect(users, screens.keys.toSet());
  });
}
