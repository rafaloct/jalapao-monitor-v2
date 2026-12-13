/// Catálogo offline de origens: municípios IBGE, UFs e países
/// (assets/geo — gerado por ops/geo/build_gazetteer.py).
///
/// Busca tolerante: ignora acento/maiúscula, aceita prefixo e erros pequenos
/// ("plamas" → Palmas). Nomes locais do Jalapão apontam para o município.
library;

import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

import '../../models/tourist_origin.dart';

class Uf {
  final String sigla;
  final String nome;
  const Uf(this.sigla, this.nome);
}

const List<Uf> ufs = [
  Uf('AC', 'Acre'),
  Uf('AL', 'Alagoas'),
  Uf('AP', 'Amapá'),
  Uf('AM', 'Amazonas'),
  Uf('BA', 'Bahia'),
  Uf('CE', 'Ceará'),
  Uf('DF', 'Distrito Federal'),
  Uf('ES', 'Espírito Santo'),
  Uf('GO', 'Goiás'),
  Uf('MA', 'Maranhão'),
  Uf('MT', 'Mato Grosso'),
  Uf('MS', 'Mato Grosso do Sul'),
  Uf('MG', 'Minas Gerais'),
  Uf('PA', 'Pará'),
  Uf('PB', 'Paraíba'),
  Uf('PR', 'Paraná'),
  Uf('PE', 'Pernambuco'),
  Uf('PI', 'Piauí'),
  Uf('RJ', 'Rio de Janeiro'),
  Uf('RN', 'Rio Grande do Norte'),
  Uf('RS', 'Rio Grande do Sul'),
  Uf('RO', 'Rondônia'),
  Uf('RR', 'Roraima'),
  Uf('SC', 'Santa Catarina'),
  Uf('SP', 'São Paulo'),
  Uf('SE', 'Sergipe'),
  Uf('TO', 'Tocantins'),
];

/// Comunidades/povoados do território → município IBGE.
/// Capitais (código IBGE), Palmas e vizinhas de origem frequente primeiro.
const List<int> capitaisIbge = [
  1721000,
  5300108,
  5208707,
  3550308,
  3304557,
  3106200,
  2927408,
  2211001,
  2111300,
  1501402,
  2304400,
  2611606,
  5103403,
  5002704,
  4106902,
  4205407,
  4314902,
  3205309,
  1302603,
  2408102,
  2507507,
  2704302,
  2800308,
  1100205,
  1200401,
  1600303,
  1400100,
];

const Map<String, int> localAliases = {
  'mumbuca': 1712702, // Mateiros
  'prata': 1720150, // São Félix do Tocantins (Povoado do Prata)
  'povoado do prata': 1720150,
  'rio novo': 1712702,
};

String fold(String s) {
  const from = 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ';
  const to = 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN';
  final b = StringBuffer();
  for (final r in s.runes) {
    final c = String.fromCharCode(r);
    final i = from.indexOf(c);
    b.write(i >= 0 ? to[i] : c);
  }
  return b
      .toString()
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9 ]'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
}

/// Distância de edição com transposição de vizinhas = 1 erro (Damerau,
/// variante OSA) — "plamas" → "palmas" é um erro só. Corta cedo em [max].
int _lev(String a, String b, int max) {
  if ((a.length - b.length).abs() > max) return max + 1;
  final d = List.generate(
    a.length + 1,
    (i) =>
        List<int>.generate(b.length + 1, (j) => i == 0 ? j : (j == 0 ? i : 0)),
  );
  for (var i = 1; i <= a.length; i++) {
    var rowMin = d[i][0];
    for (var j = 1; j <= b.length; j++) {
      final cost = a.codeUnitAt(i - 1) == b.codeUnitAt(j - 1) ? 0 : 1;
      var v = d[i - 1][j] + 1;
      if (d[i][j - 1] + 1 < v) v = d[i][j - 1] + 1;
      if (d[i - 1][j - 1] + cost < v) v = d[i - 1][j - 1] + cost;
      if (i > 1 &&
          j > 1 &&
          a.codeUnitAt(i - 1) == b.codeUnitAt(j - 2) &&
          a.codeUnitAt(i - 2) == b.codeUnitAt(j - 1) &&
          d[i - 2][j - 2] + 1 < v) {
        v = d[i - 2][j - 2] + 1;
      }
      d[i][j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

class _Entry {
  final OriginShare origin; // pax=1 (molde)
  final String folded;
  const _Entry(this.origin, this.folded);
}

class Gazetteer {
  final List<_Entry> _municipios;
  final List<_Entry> _paises;
  final Map<int, OriginShare> _byIbge;

  Gazetteer._(this._municipios, this._paises, this._byIbge);

  static Gazetteer? _cached;

  static Future<Gazetteer> load() async {
    if (_cached != null) return _cached!;
    final m = jsonDecode(
      await rootBundle.loadString('assets/geo/municipios.json'),
    ) as List;
    final p = jsonDecode(
      await rootBundle.loadString('assets/geo/paises.json'),
    ) as List;
    return _cached = Gazetteer.fromData(m, p);
  }

  /// Para testes: dados já decodificados.
  factory Gazetteer.fromData(List municipios, List paises) {
    final byIbge = <int, OriginShare>{};
    final mun = <_Entry>[];
    for (final r in municipios) {
      final code = (r[0] as num).toInt();
      final o = OriginShare(
        kind: OriginKind.municipio,
        code: '$code',
        label: '${r[1]} – ${r[2]}',
        pax: 1,
      );
      byIbge[code] = o;
      mun.add(_Entry(o, fold('${r[1]}')));
    }
    final pai = [
      for (final r in paises)
        _Entry(
          OriginShare(
            kind: OriginKind.pais,
            code: '${r[0]}',
            label: '${r[1]}',
            pax: 1,
          ),
          fold('${r[1]}'),
        ),
    ];
    return Gazetteer._(mun, pai, byIbge);
  }

  int get municipioCount => _municipios.length;

  OriginShare? municipio(int ibge) => _byIbge[ibge];

  static OriginShare ufOrigin(Uf u) => OriginShare(
    kind: OriginKind.uf,
    code: u.sigla,
    label: '${u.nome} (estado)',
    pax: 1,
  );

  /// Municípios (opcionalmente de uma UF) que casam com [query].
  List<OriginShare> searchMunicipios(
    String query, {
    String? uf,
    int limit = 30,
  }) {
    final q = fold(query);
    final pool = uf == null
        ? _municipios
        : _municipios.where((e) => e.origin.label.endsWith('– $uf')).toList();
    if (q.isEmpty) {
      if (uf != null) return [for (final e in pool.take(limit)) e.origin];
      // Sem busca: capitais (Palmas primeiro) — maior parte do fluxo.
      return [
        for (final c in capitaisIbge)
          if (_byIbge[c] case final o?) o,
      ];
    }
    final scored = <(int, _Entry)>[];
    final alias = localAliases[q];
    if (alias != null && _byIbge[alias] != null) {
      final a = _byIbge[alias]!;
      if (uf == null || a.label.endsWith('– $uf')) {
        scored.add((-1, _Entry(a, q)));
      }
    }
    for (final e in pool) {
      final s = _score(q, e.folded);
      if (s != null) scored.add((s, e));
    }
    // Empate: Tocantins (estado do território) antes, depois nome curto.
    int home(_Entry e) => e.origin.label.endsWith('– TO') ? 0 : 1;
    scored.sort(
      (a, b) => a.$1 != b.$1
          ? a.$1.compareTo(b.$1)
          : home(a.$2) != home(b.$2)
          ? home(a.$2).compareTo(home(b.$2))
          : a.$2.folded.length.compareTo(b.$2.folded.length),
    );
    final seen = <String>{};
    return [
      for (final s in scored)
        if (seen.add(s.$2.origin.key)) s.$2.origin,
    ].take(limit).toList();
  }

  List<OriginShare> searchPaises(String query, {int limit = 30}) {
    final q = fold(query);
    if (q.isEmpty) return [for (final e in _paises.take(limit)) e.origin];
    final scored = <(int, _Entry)>[
      for (final e in _paises)
        if (_score(q, e.folded) case final s?) (s, e),
    ]..sort((a, b) => a.$1.compareTo(b.$1));
    return [for (final s in scored.take(limit)) s.$2.origin];
  }

  /// 0 exato · 1 prefixo · 2 palavra com prefixo · 3 contém · 4+ erro pequeno.
  static int? _score(String q, String name) {
    if (name == q) return 0;
    if (name.startsWith(q)) return 1;
    if (name.split(' ').any((w) => w.startsWith(q))) return 2;
    if (q.length >= 3 && name.contains(q)) return 3;
    if (q.length >= 4) {
      final max = q.length >= 7 ? 2 : 1;
      final cut = name.length > q.length ? name.substring(0, q.length) : name;
      final d = _lev(q, cut, max);
      if (d <= max) return 3 + d;
    }
    return null;
  }
}
