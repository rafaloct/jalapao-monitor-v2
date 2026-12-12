/// Localiza um grupo da fila pelo número que o turista fala ao operador da
/// água ("sou o 12", "dois mil e três"). O operador digita só os dígitos;
/// `G-` e zeros à esquerda são opcionais.
///
/// Fluxo com portaria: o cobrador registra a chegada (gera `G-###`) e o
/// operador da água, em outro tablet do mesmo local, recebe o grupo pela
/// sincronização entre tablets e marca a entrada procurando pelo número.
library;

import '../../models/visit.dart';

/// Só os dígitos do que foi digitado ou falado (`"G-012"`, `"12"`, `"g12"` → `12`).
int? parseGroupNumber(String typed) {
  final digits = typed.replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.isEmpty) return null;
  return int.tryParse(digits);
}

/// Grupos da fila cujo `G-###` tem exatamente esse número.
List<Visit> matchQueueByNumber(List<Visit> queue, String typed) {
  final n = parseGroupNumber(typed);
  if (n == null) return const [];
  return queue.where((v) => parseGroupNumber(v.groupName ?? '') == n).toList();
}
