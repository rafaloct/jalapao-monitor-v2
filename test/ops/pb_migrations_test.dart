import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('collections novas não usam new Field dentro do construtor', () {
    final dir = Directory('ops/pocketbase/pb_migrations');
    final offenders = <String>[];

    for (final file in dir.listSync().whereType<File>().where(
      (f) => f.path.endsWith('.js'),
    )) {
      final lines = file.readAsLinesSync();
      var inConstructorFields = false;
      for (var i = 0; i < lines.length; i++) {
        final line = lines[i];
        if (line.contains('fields: [')) {
          inConstructorFields = true;
          continue;
        }
        if (inConstructorFields && line.contains('],')) {
          inConstructorFields = false;
          continue;
        }
        // No JSVM do PocketBase, `new Field(...)` é necessário ao adicionar
        // campo em collection existente (`col.fields.add`), mas dentro do
        // construtor `new Collection({fields: [...]})` ele serializa como
        // objeto vazio e cria a tabela só com `id` — quebrando índices e
        // derrubando o migrate. O construtor aceita objetos literais.
        if (inConstructorFields && line.contains('new Field({')) {
          offenders.add('${file.uri.pathSegments.last}:${i + 1}');
        }
      }
    }

    expect(
      offenders,
      isEmpty,
      reason:
          'use objetos literais no construtor de Collection; reserve '
          'new Field para col.fields.add em collections existentes',
    );
  });
}
