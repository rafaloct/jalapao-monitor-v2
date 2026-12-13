/// Número do tablet dentro do local, tirado do final do `tabletId`
/// (`TAB-01` → 1, `TAB-02` → 2, `F3EMU` → 0). MULTI-01: com vários tablets
/// no mesmo local, códigos `G-###` e séries de recibo não podem colidir.
/// Tablets 0 e 1 mantêm o formato histórico (um tablet por local).
library;

int tabletSlot(String? tabletId) {
  final m = RegExp(r'(\d+)\s*$').firstMatch(tabletId ?? '');
  if (m == null) return 0;
  return int.tryParse(m.group(1)!) ?? 0;
}

/// Deslocamento do código de grupo: tablet 2 → 2000 (`G-2001`…).
int groupCodeOffset(String? tabletId) {
  final n = tabletSlot(tabletId);
  return n >= 2 && n <= 9 ? n * 1000 : 0;
}

/// Marca do aparelho na série de recibo: tablet 2 → `2` (`ABV-R2-…`).
String receiptSeriesTag(String? tabletId) {
  final n = tabletSlot(tabletId);
  return n >= 2 ? '$n' : '';
}
