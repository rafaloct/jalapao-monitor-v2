/// Id do record PocketBase para refs do folio (`fol_*`/`chg_*`/`ord_*`).
///
/// Achado da validação do #320 contra PocketBase 0.40.6 local (mesma
/// versão de produção, `ops/dokploy/README.md`): o `id` de record só
/// aceita `^[a-z0-9]{15}$` — criar `guest_folio` com
/// `id = "fol_..."` (underscore, formato do ref da spec) responde
/// `400 validation_invalid_format`. Como o Incremento 2 usava o ref
/// como `id` do record e `entity_id` da outbox, nenhum folio/charge
/// chegaria ao servidor e o sync-down nunca teria o que baixar.
///
/// Correção sem mudar spec nem collections: o ref continua
/// `fol_*`/`chg_*`/`ord_*` em todo o domínio e nas chaves naturais;
/// só o `id` do record (e o `entity_id` interno da outbox) é derivado
/// deterministicamente para 15 chars alfanuméricos. A tradução vive na
/// borda da outbox (`SyncService.recordMutations`), então comandos,
/// projeção local e sync-down seguem falando em refs.
library;

final _generatedRef = RegExp(r'^[a-z]{3}_[a-z0-9]{11}$');
final _pocketBaseId = RegExp(r'^[a-z0-9]{15}$');
final _nonAlnum = RegExp(r'[^a-z0-9]');

/// Deriva o `id` PocketBase (15 chars `[a-z0-9]`) de um ref do folio.
///
/// - Ref gerado pelos comandos (`fol_`/`chg_`/`ord_` + 11 chars):
///   `0` + ref sem underscore — bijetivo nesse domínio, sem colisão.
/// - Id já válido: devolve como está (replay/importação).
/// - Qualquer outro ref (explícito/teste): prefixo legível + hash
///   FNV-1a do ref inteiro, para refs que só diferem em pontuação ou
///   caixa não colidirem no mesmo record.
String folioRecordId(String ref) {
  if (_pocketBaseId.hasMatch(ref)) return ref;
  if (_generatedRef.hasMatch(ref)) {
    return '0${ref.replaceAll('_', '')}';
  }
  final stripped = ref.toLowerCase().replaceAll(_nonAlnum, '');
  final prefix = (stripped.isEmpty ? 'folio' : stripped).padRight(7, '0');
  return '${prefix.substring(0, 7)}${_fnv1aHex(ref)}';
}

String _fnv1aHex(String value) {
  var hash = 0x811c9dc5;
  for (final unit in value.codeUnits) {
    hash ^= unit;
    hash = (hash * 0x01000193) & 0xffffffff;
  }
  return hash.toRadixString(16).padLeft(8, '0');
}
