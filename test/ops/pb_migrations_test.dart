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

  // APR-1 (fechamento #323): a regra AUD-5 exigia CLPI completo de todo
  // pending -> active e o Aprovar do Painel do Gestor retornava 404 mesmo
  // logado. A migration 1798700000 abre o caminho sem CLPI somente para
  // quem não requer deliberação comunitária, preservando as travas.
  test('APR-1: aprovar sem CLPI só quando CLPI não é requerido', () {
    final file = File(
      'ops/pocketbase/pb_migrations/'
      '1798700000_apr1_places_aprovar_sem_clpi.js',
    );
    expect(file.existsSync(), isTrue, reason: 'migration APR-1 ausente');
    final src = file.readAsStringSync();

    // Caminho sem CLPI existe no create e no update.
    expect(src, contains('SEM_CLPI_CREATE_CLAUSE'));
    expect(src, contains('SEM_CLPI_UPDATE_CLAUSE'));
    // Guardas: flag, associação, praia_fluvial, pendente/veto, visibilidade.
    for (final guard in [
      'requires_community_approval != true',
      'community_association_id = ""',
      'type != "praia_fluvial"',
      'community_approval_status != "pending"',
      'community_approval_status != "rejected"',
      'public_layer_visibility != "blocked_private_residence"',
      'public_layer_visibility != "restricted_community"',
    ]) {
      expect(src, contains(guard), reason: 'guarda APR-1 ausente: $guard');
    }
    // Caminho CLPI e escopo do gerente (BATH-1) preservados; down restaura.
    expect(src, contains('BODY_HAS_CLPI_APPROVAL_EXPR'));
    expect(src, contains('RECORD_HAS_CLPI_APPROVAL_EXPR'));
    expect(src, contains('GERENTE_ESCOPADO'));
    expect(src, contains('AUD5_PLACES_UPDATE_ANTERIOR'));
    // Operador nunca entra na escrita de places.
    expect(src, isNot(contains('role = "operador"')));
  });
}
