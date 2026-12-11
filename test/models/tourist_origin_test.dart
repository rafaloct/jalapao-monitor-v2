import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jalapao_monitor/models/tourist_origin.dart';
import 'package:jalapao_monitor/models/visit.dart';
import 'package:jalapao_monitor/services/geo/gazetteer.dart';

OriginShare mun(String code, String label, int pax) =>
    OriginShare(kind: OriginKind.municipio, code: code, label: label, pax: pax);

const jp = OriginShare(
  kind: OriginKind.pais,
  code: 'JP',
  label: 'Japão',
  pax: 2,
);

void main() {
  group('grupo misto', () {
    test('normalize completa com "não informado" e junta repetidos', () {
      final r = TouristOrigins.normalize([
        mun('1721000', 'Palmas – TO', 2),
        mun('1721000', 'Palmas – TO', 1),
        jp,
      ], 7);
      expect(r.map((s) => (s.label, s.pax)), [
        ('Palmas – TO', 3),
        ('Japão', 2),
        (OriginShare.naoInformadoLabel, 2),
      ]);
    });

    test('scale reduz proporcionalmente e soma o total exato', () {
      final r = TouristOrigins.scale([mun('1', 'A', 3), jp], 2);
      expect(r.fold<int>(0, (a, s) => a + s.pax), 2);
      // Mais pessoas: a diferença nunca vira origem inventada.
      final up = TouristOrigins.scale([mun('1', 'A', 3), jp], 7);
      expect(up.last.kind, OriginKind.naoInformado);
      expect(up.last.pax, 2);
    });

    test('resumo legível e payload ajustado ao pax do registro', () {
      final shares = [mun('1721000', 'Palmas – TO', 3), jp];
      expect(TouristOrigins.summary(shares), 'Palmas – TO (3) · Japão (2)');
      expect(
        TouristOrigins.summary([mun('1', 'Palmas – TO', 5)]),
        'Palmas – TO',
      );
      expect(TouristOrigins.summary([OriginShare.naoInformado(4)]), isNull);

      // Grupo de 5 dividido: 2 entram na água — o registro derivado manda
      // parcelas que somam 2.
      final v = Visit(
        id: 'v',
        paxQty: 2,
        status: 'agua',
        arrivalTime: DateTime.utc(2026, 12, 14, 13),
        originsJson: TouristOrigins.encode(shares),
      );
      final payload = v.toJson()['origins'] as List;
      expect(payload.fold<int>(0, (a, e) => a + (e['pax'] as int)), 2);
      // E o JSON do servidor volta igual.
      expect(
        TouristOrigins.decode(jsonDecode(jsonEncode(payload))).length,
        payload.length,
      );
    });

    test('frequentes por pessoas, sem "não informado"', () {
      final f = TouristOrigins.frequent([
        TouristOrigins.encode([mun('1', 'A', 1)]),
        TouristOrigins.encode([mun('2', 'B', 4), OriginShare.naoInformado(3)]),
        null,
      ]);
      expect(f.map((s) => s.label), ['B', 'A']);
    });
  });

  group('catálogo IBGE', () {
    late Gazetteer g;
    setUpAll(() {
      g = Gazetteer.fromData(
        jsonDecode(File('assets/geo/municipios.json').readAsStringSync())
            as List,
        jsonDecode(File('assets/geo/paises.json').readAsStringSync()) as List,
      );
    });

    test('todos os municípios do IBGE', () {
      expect(g.municipioCount, greaterThan(5560));
    });

    test('busca tolera acento, maiúscula e erro de digitação', () {
      expect(g.searchMunicipios('palmas', uf: 'TO').first.code, '1721000');
      expect(g.searchMunicipios('plamas', uf: 'TO').first.code, '1721000');
      expect(g.searchMunicipios('sao felix do tocan').first.code, '1720150');
      // Homônimos sempre com UF no rótulo.
      final palmas = g.searchMunicipios('Palmas');
      expect(palmas.map((o) => o.label), contains('Palmas – PR'));
      expect(palmas.map((o) => o.label), contains('Palmas – TO'));
    });

    test('nomes locais do Jalapão apontam para o município certo', () {
      for (final e in localAliases.entries) {
        expect(g.municipio(e.value), isNotNull, reason: e.key);
      }
      expect(g.searchMunicipios('Mumbuca').first.label, 'Mateiros – TO');
    });

    test(
      'sem busca: capitais existentes, Palmas primeiro; empate prefere TO',
      () {
        final caps = g.searchMunicipios('');
        expect(caps.length, capitaisIbge.length);
        expect(caps.first.label, 'Palmas – TO');
        expect(g.searchMunicipios('plamas').first.label, 'Palmas – TO');
      },
    );

    test('países em português, inclusive territórios fora da ONU', () {
      expect(g.searchPaises('japao').first.code, 'JP');
      expect(g.searchPaises('taiwan').first.code, 'TW');
      expect(g.searchPaises('estados unidos').first.code, 'US');
    });
  });
}
