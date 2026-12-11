/// Origem do turista, escolhida de lista oficial — nunca texto livre.
///
/// Um grupo pode ser MISTO (pacote de viagem dividido por gente de lugares
/// diferentes): a origem é uma lista de parcelas, cada uma com quantas
/// pessoas vieram de lá. Soma das parcelas == pessoas do grupo (o que
/// ninguém informou vira parcela "não informado", explícita).
///
/// Persistência: lista JSON em `origins` (códigos, para agregação) +
/// `origin_city` com o resumo legível (compatível com telas e Hub antigos).
library;

import 'dart:convert';

enum OriginKind { municipio, uf, pais, naoInformado }

class OriginShare {
  /// municipio | uf | pais | nao_informado
  final OriginKind kind;

  /// IBGE 7 dígitos (município), sigla UF (uf), ISO-3166 alfa-2 (país) ou ''.
  final String code;

  /// Rótulo de exibição: "Palmas – TO", "SP (estado)", "Japão".
  final String label;

  final int pax;

  const OriginShare({
    required this.kind,
    required this.code,
    required this.label,
    required this.pax,
  });

  static const naoInformadoLabel = 'Não informado';

  factory OriginShare.naoInformado(int pax) => OriginShare(
    kind: OriginKind.naoInformado,
    code: '',
    label: naoInformadoLabel,
    pax: pax,
  );

  /// Mesma origem (ignora quantidade).
  String get key => '${kindCode(kind)}:$code';

  OriginShare withPax(int p) =>
      OriginShare(kind: kind, code: code, label: label, pax: p);

  static String kindCode(OriginKind k) => switch (k) {
    OriginKind.municipio => 'municipio',
    OriginKind.uf => 'uf',
    OriginKind.pais => 'pais',
    OriginKind.naoInformado => 'nao_informado',
  };

  static OriginKind? kindFrom(String? s) => switch (s) {
    'municipio' => OriginKind.municipio,
    'uf' => OriginKind.uf,
    'pais' => OriginKind.pais,
    'nao_informado' => OriginKind.naoInformado,
    _ => null,
  };

  Map<String, dynamic> toJson() => {
    'kind': kindCode(kind),
    'code': code,
    'label': label,
    'pax': pax,
  };

  static OriginShare? fromJson(Object? j) {
    if (j is! Map) return null;
    final kind = kindFrom(j['kind'] as String?);
    final pax = (j['pax'] as num?)?.toInt() ?? 0;
    if (kind == null || pax < 1) return null;
    return OriginShare(
      kind: kind,
      code: (j['code'] ?? '').toString(),
      label: (j['label'] ?? '').toString(),
      pax: pax,
    );
  }
}

/// Utilitários de lista de parcelas.
class TouristOrigins {
  TouristOrigins._();

  static String? encode(List<OriginShare> shares) =>
      shares.isEmpty ? null : jsonEncode([for (final s in shares) s.toJson()]);

  /// Aceita string JSON (Hive) ou lista já decodificada (PocketBase).
  static List<OriginShare> decode(Object? raw) {
    Object? data = raw;
    if (raw is String) {
      if (raw.trim().isEmpty) return const [];
      try {
        data = jsonDecode(raw);
      } catch (_) {
        return const [];
      }
    }
    if (data is! List) return const [];
    return [for (final e in data) ?OriginShare.fromJson(e)];
  }

  /// Lista para o payload do servidor (`origins`), ou null. Com [pax], as
  /// parcelas são ajustadas para somar exatamente as pessoas do registro
  /// (grupo dividido, pessoas corrigidas): ver [scale].
  static List<Map<String, dynamic>>? toPayload(String? encoded, {int? pax}) {
    var l = decode(encoded);
    if (pax != null) l = scale(l, pax);
    return l.isEmpty ? null : [for (final s in l) s.toJson()];
  }

  /// Ajusta parcelas para somar [total]. Menos pessoas: reduz
  /// proporcionalmente (maiores restos). Mais pessoas: a diferença entra
  /// como "não informado" — nunca se inventa origem.
  static List<OriginShare> scale(List<OriginShare> shares, int total) {
    if (shares.isEmpty || total < 1) return const [];
    final sum = shares.fold<int>(0, (a, s) => a + s.pax);
    if (sum == total) return shares;
    if (sum < total)
      return normalize([
        ...shares,
        OriginShare.naoInformado(total - sum),
      ], total);
    final exact = [for (final s in shares) s.pax * total / sum];
    final base = [for (final e in exact) e.floor()];
    var left = total - base.fold<int>(0, (a, b) => a + b);
    final order = List<int>.generate(shares.length, (i) => i)
      ..sort((a, b) => (exact[b] - base[b]).compareTo(exact[a] - base[a]));
    for (final i in order) {
      if (left == 0) break;
      base[i]++;
      left--;
    }
    return [
      for (var i = 0; i < shares.length; i++)
        if (base[i] > 0) shares[i].withPax(base[i]),
    ];
  }

  /// Origens mais frequentes (por pessoas) num histórico — atalhos de 1 toque.
  static List<OriginShare> frequent(
    Iterable<String?> encoded, {
    int limit = 6,
  }) {
    final count = <String, (OriginShare, int)>{};
    for (final e in encoded) {
      for (final s in decode(e)) {
        if (s.kind == OriginKind.naoInformado) continue;
        final prev = count[s.key];
        count[s.key] = (s, (prev?.$2 ?? 0) + s.pax);
      }
    }
    final list = count.values.toList()..sort((a, b) => b.$2.compareTo(a.$2));
    return [for (final c in list.take(limit)) c.$1.withPax(1)];
  }

  /// Junta parcelas da mesma origem e completa até [total] com
  /// "não informado". Parcelas além do total são cortadas do fim.
  static List<OriginShare> normalize(List<OriginShare> shares, int total) {
    final merged = <String, OriginShare>{};
    for (final s in shares) {
      if (s.pax < 1) continue;
      final prev = merged[s.key];
      merged[s.key] = prev == null ? s : prev.withPax(prev.pax + s.pax);
    }
    final out = <OriginShare>[];
    var left = total;
    for (final s in merged.values) {
      if (left <= 0) break;
      if (s.kind == OriginKind.naoInformado) continue;
      final p = s.pax > left ? left : s.pax;
      out.add(s.withPax(p));
      left -= p;
    }
    if (left > 0) out.add(OriginShare.naoInformado(left));
    return out;
  }

  /// Resumo legível para `origin_city`: "Palmas – TO" ou
  /// "Palmas – TO (3) · Japão (2)". Só "não informado" → null.
  static String? summary(List<OriginShare> shares) {
    final known = shares.where((s) => s.kind != OriginKind.naoInformado);
    if (known.isEmpty) return null;
    if (shares.length == 1) return shares.first.label;
    return shares.map((s) => '${s.label} (${s.pax})').join(' · ');
  }
}
