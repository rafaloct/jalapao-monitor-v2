import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:hive/hive.dart';

import '../utils/brt.dart';
import '../utils/tablet_slot.dart';

/// Gerador e sanitizador de códigos efêmeros de grupo (`G-###`) e
/// identificadores de projeção pública/pesquisa (PRIV-01).
///
/// Fundamentação normativa (AUD-3 + PRIV-01):
/// - **LGPD (Lei nº 13.709/2018, art. 6º, III — necessidade/minimização):**
///   proíbe rótulos livres com nomes/sobrenomes de famílias ou visitantes
///   ("Família Veredas", "Casal Mangaba" etc.) na contagem operacional.
/// - **LGPD art. 13 §4º (pesquisa):** identificadores públicos não podem ser
///   reversíveis por tabela arco-íris. FNV-1a (hash não criptográfico) só
///   permanece no mascaramento interno `G-L###`; as projeções externas usam
///   **HMAC-SHA256 com salt rotativo diário** (PRIV-01).
/// - **Decreto Municipal de Mateiros nº 099/2026, art. 16:** cláusula expressa
///   de proteção de dados pessoais e minimização na operação de controle.
/// - **k-anonymity (Sweeney):** atrativos de baixa capacidade (fervedouros
///   ~10 vagas) não expõem timestamps individuais exatos na camada pública —
///   horários são agregados em janelas de 30 min ([publicTimeBucketMin]).
///
/// Regras:
/// - Formato canônico: `G-001`, `G-002`, ..., `G-999`, `G-1000` — rótulo
///   efêmero diário de operação (guarita), nunca identificador de pesquisa.
/// - Sequência diária por tablet reiniciada a cada dia operacional local
///   (`YYYY-MM-DD`), persistida no Hive (`config` box).
/// - Rótulos livres legados (ex.: "Família Veredas") jamais são mantidos em
///   novos registros nem expostos na interface/exportação: são convertidos de
///   forma determinística em código opaco `G-L###` (uso interno/auditoria).
/// - Identificador público/pesquisa: `P-xxxxxxxxxx` (10 hex iniciais de
///   HMAC-SHA256(seed) sob salt diário), paridade com `ephemeral-code.ts`.
class EphemeralGroupCode {
  static const String _dateKey = 'ephemeral_group_code_date';
  static const String _seqKey = 'ephemeral_group_code_seq';
  static const String _saltDateKey = 'public_id_salt_date';
  static const String _saltKey = 'public_id_salt';

  /// Capacidade instantânea máxima (pax) para o atrativo ser tratado como
  /// "baixa capacidade" na projeção pública (agregação temporal).
  static const int publicLowCapacityMaxPax = 15;

  /// Janela de agregação temporal (min) para atrativos de baixa capacidade.
  static const int publicTimeBucketMin = 30;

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

  /// Dia BRT do instante: G-### e o sal público reiniciam à meia-noite
  /// de Brasília, qualquer que seja o fuso do aparelho.
  static String _dayKey(DateTime dt) => brtDayKey(dt);

  /// MULTI-01: tablet 2 do local numera `G-2001`…, tablet 3 `G-3001`… —
  /// dois tablets no mesmo local nunca entregam o mesmo código. Tablet 1
  /// (ou sem número) mantém `G-001`….
  static int _offset(Box configBox) =>
      groupCodeOffset(configBox.get('tabletId') as String?);

  /// Consulta qual será o próximo código efêmero sem incrementar o contador.
  static String peekNext(Box configBox, {DateTime? now}) {
    final today = _dayKey(now ?? DateTime.now());
    final savedDate = configBox.get(_dateKey) as String?;
    final rawSeq = configBox.get(_seqKey);
    final currentSeq = (savedDate == today && rawSeq is int && rawSeq >= 0)
        ? rawSeq
        : 0;
    return format(_offset(configBox) + currentSeq + 1);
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
    return format(_offset(configBox) + nextSeq);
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

  /// FNV-1a 32-bit determinístico (uso interno — mascaramento `G-L###` de
  /// rótulos legados na UI do operador e em eventos de auditoria).
  static int _deterministicHash(String input) {
    int hash = 0x811c9dc5;
    for (int i = 0; i < input.length; i++) {
      hash ^= input.codeUnitAt(i);
      hash = (hash * 0x01000193) & 0xffffffff;
    }
    return hash;
  }

  // ── Identificadores públicos e agregação temporal (PRIV-01) ────────────────

  /// `true` quando a capacidade instantânea exige agregação temporal pública.
  static bool isLowCapacityAttraction(int? capacity) {
    return capacity != null &&
        capacity > 0 &&
        capacity <= publicLowCapacityMaxPax;
  }

  /// HMAC-SHA256(key=utf8(salt), msg=utf8(message)) em hex — paridade com
  /// `hmacSha256Hex` do Hub (`ephemeral-code.ts`).
  static String hmacSha256Hex(String key, String message) {
    final hmac = Hmac(sha256, utf8.encode(key));
    return hmac.convert(utf8.encode(message)).toString();
  }

  /// Identificador público/pesquisa de um registro: `P-` + 10 hex iniciais de
  /// HMAC-SHA256(seed) sob o salt diário. Não reversível e sem vínculo
  /// determinístico entre dias.
  static String publicGroupId(String seed, {required String salt}) {
    return 'P-${hmacSha256Hex(salt, seed).substring(0, 10)}';
  }

  /// Salt diário da projeção pública, gerado por `Random.secure()` e
  /// persistido no Hive por dia operacional. Nunca sai do tablet — cada
  /// dispositivo/visualizador projeta com seu próprio salt, rotacionando na
  /// virada do dia local.
  static Future<String> dailyPublicSalt(Box configBox, {DateTime? now}) async {
    final today = _dayKey(now ?? DateTime.now());
    final savedDate = configBox.get(_saltDateKey) as String?;
    final saved = configBox.get(_saltKey) as String?;
    if (savedDate == today && saved != null && saved.length >= 32) {
      return saved;
    }
    final rng = Random.secure();
    final salt = List<int>.generate(
      16,
      (_) => rng.nextInt(256),
    ).map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    await configBox.put(_saltDateKey, today);
    await configBox.put(_saltKey, salt);
    return salt;
  }

  /// `publicGroupId` resolvendo o salt do dia automaticamente.
  static Future<String> publicRecordId(
    Box configBox,
    String recordId, {
    DateTime? now,
  }) async {
    final salt = await dailyPublicSalt(configBox, now: now);
    return publicGroupId(recordId, salt: salt);
  }

  /// Rótulo de janela temporal "HH:MM–HH:MM" ([bucketMinutes] = 30 min por
  /// padrão). Usado na camada pública para atrativos de baixa capacidade no
  /// lugar de timestamps individuais exatos. [dt] é horário local do tablet.
  static String publicTimeBucket(
    DateTime dt, {
    int bucketMinutes = publicTimeBucketMin,
  }) {
    final total = dt.hour * 60 + dt.minute;
    final start = (total ~/ bucketMinutes) * bucketMinutes;
    final end = start + bucketMinutes;
    String fmt(int m) =>
        '${((m ~/ 60) % 24).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';
    return '${fmt(start)}–${fmt(end)}';
  }
}
