import 'package:hive/hive.dart';

/// Gerador e sanitizador de códigos efêmeros de grupo (`G-###`).
///
/// Fundamentação normativa (AUD-3):
/// - **LGPD (Lei nº 13.709/2018, art. 6º, III — necessidade/minimização):**
///   proíbe rótulos livres com nomes/sobrenomes de famílias ou visitantes
///   ("Família Veredas", "Casal Mangaba" etc.) na contagem operacional.
/// - **Decreto Municipal de Mateiros nº 099/2026, art. 16:** cláusula expressa
///   de proteção de dados pessoais e minimização na operação de controle.
///
/// Regras:
/// - Formato canônico: `G-001`, `G-002`, ..., `G-999`, `G-1000`.
/// - Sequência diária por tablet reiniciada a cada dia operacional local
///   (`YYYY-MM-DD`), persistida no Hive (`config` box).
/// - Rótulos livres legados (ex.: "Família Veredas") jamais são mantidos em
///   novos registros nem expostos na interface/exportação: são convertidos de
///   forma determinística em código opaco `G-L###`.
class EphemeralGroupCode {
  static const String _dateKey = 'ephemeral_group_code_date';
  static const String _seqKey = 'ephemeral_group_code_seq';

  /// Padrão canônico para código efêmero diário (`G-001`) ou mascarado legado (`G-L042`).
  static final RegExp canonicalPattern = RegExp(r'^G-\d{3,}$');
  static final RegExp maskedLegacyPattern = RegExp(r'^G-L\d{3}$');

  /// Retorna `true` se [value] já for um código efêmero válido (`G-###`).
  static bool isValid(String? value) {
    if (value == null) return false;
    return canonicalPattern.hasMatch(value.trim().toUpperCase());
  }

  /// Normaliza um código efêmero válido para maiúsculas (`G-001`), ou retorna `null`.
  static String? normalize(String? value) {
    if (value == null) return null;
    final trimmed = value.trim().toUpperCase();
    return canonicalPattern.hasMatch(trimmed) ? trimmed : null;
  }

  /// Formata o número sequencial [sequence] (≥ 1) como `G-###`.
  static String format(int sequence) {
    final safeSeq = sequence < 1 ? 1 : sequence;
    return 'G-${safeSeq.toString().padLeft(3, '0')}';
  }

  static String _dayKey(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  /// Consulta qual será o próximo código efêmero sem incrementar o contador.
  static String peekNext(Box configBox, {DateTime? now}) {
    final today = _dayKey(now ?? DateTime.now());
    final savedDate = configBox.get(_dateKey) as String?;
    final rawSeq = configBox.get(_seqKey);
    final currentSeq = (savedDate == today && rawSeq is int && rawSeq >= 0)
        ? rawSeq
        : 0;
    return format(currentSeq + 1);
  }

  /// Gera e persiste o próximo código efêmero diário (`G-001`, `G-002`, ...).
  static Future<String> generateNext(Box configBox, {DateTime? now}) async {
    final today = _dayKey(now ?? DateTime.now());
    final savedDate = configBox.get(_dateKey) as String?;
    final rawSeq = configBox.get(_seqKey);
    final currentSeq = (savedDate == today && rawSeq is int && rawSeq >= 0)
        ? rawSeq
        : 0;
    final nextSeq = currentSeq + 1;
    await configBox.put(_dateKey, today);
    await configBox.put(_seqKey, nextSeq);
    return format(nextSeq);
  }

  /// Preserva [candidate] **somente** se já for um código efêmero válido
  /// (`G-###`, ex.: propagação `Visit` → `PlaceVisit` ou divisão parcial de
  /// grupo). Qualquer rótulo livre (ex.: "Família Veredas") ou vazio é
  /// descartado e substituído por um novo código efêmero gerado no registro.
  static Future<String> resolveOrGenerate(
    Box configBox, {
    String? candidate,
    DateTime? now,
  }) async {
    final normalized = normalize(candidate);
    if (normalized != null) return normalized;
    return generateNext(configBox, now: now);
  }

  /// Retorna um rótulo seguro para exibição na UI e exportação, sem jamais
  /// expor nomes pessoais ou rótulos livres legados.
  ///
  /// - Se [raw] já for `G-###` (ou `G-L###`), retorna normalizado.
  /// - Caso contrário (registro legado no Hive/PocketBase), gera um código
  ///   determinístico `G-L###` a partir de [fallbackId] ou [raw].
  static String displayLabel(String? raw, {String? fallbackId}) {
    final normalized = normalize(raw);
    if (normalized != null) return normalized;

    if (raw != null) {
      final upper = raw.trim().toUpperCase();
      if (maskedLegacyPattern.hasMatch(upper)) return upper;
    }

    final seed = (fallbackId != null && fallbackId.trim().isNotEmpty)
        ? fallbackId.trim()
        : (raw != null && raw.trim().isNotEmpty ? raw.trim() : '0');
    final codeNum = _deterministicHash(seed) % 999 + 1;
    return 'G-L${codeNum.toString().padLeft(3, '0')}';
  }

  /// FNV-1a 32-bit determinístico (alinhado com o Hub em `ephemeral-code.ts`).
  static int _deterministicHash(String input) {
    int hash = 0x811c9dc5;
    for (int i = 0; i < input.length; i++) {
      hash ^= input.codeUnitAt(i);
      hash = (hash * 0x01000193) & 0xffffffff;
    }
    return hash;
  }
}
