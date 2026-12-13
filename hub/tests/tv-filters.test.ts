import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TV_FILTERS,
  OUTRAS_REGIOES,
  activeFilterCount,
  applyTvFilters,
  parseTvFilters,
  placeRegion,
  regionShortLabel,
  TV_REGION_IDS,
  writeTvFilters,
  type TvFilterable,
  type TvLevel,
} from '../src/lib/tv-filters';

function item(
  id: string,
  name: string,
  type: string,
  level: TvLevel = 'ok',
  insidePax = 0,
  queuePax = 0,
  occupancyRatio = 0,
): TvFilterable {
  return { place: { id, name, type, capacityLevel: level, occupancyRatio }, insidePax, queuePax };
}

const ITEMS = [
  item('dn4cdnff5xm60mw', 'Fervedouro dos Buritis', 'fervedouro', 'ok', 4, 0, 0.4),
  item('bxpng36vci1bfso', 'Fervedouro Bela Vista', 'fervedouro', 'critical', 10, 6, 1),
  item('szmnj01fymt9rxn', 'Cachoeira da Velha', 'cachoeira', 'warn', 20, 0, 0.8),
  item('fora-da-tabela-1', 'Restaurante do Zé', 'restaurante', 'ok', 0, 0, 0),
  item('fora-da-tabela-2', 'Pousada Sol', 'pousada', 'ok', 3, 0, 0.1),
];

describe('parse/write — a configuração da TV vira link', () => {
  it('/tv puro = padrão', () => {
    assert.deepEqual(parseTvFilters(new URLSearchParams('')), DEFAULT_TV_FILTERS);
  });

  it('ida e volta preserva filtros e omite padrões', () => {
    const f = {
      ...DEFAULT_TV_FILTERS,
      tipos: ['fervedouro'],
      regioes: ['sao_felix'],
      situacoes: ['critical' as const],
      soMovimento: true,
      ordem: 'nome' as const,
      layout: 'quadro' as const,
      ritmo: 20,
      cenas: ['quadro' as const, 'origem' as const],
    };
    const qs = writeTvFilters(f);
    assert.deepEqual(parseTvFilters(qs), f);
    assert.equal(writeTvFilters(DEFAULT_TV_FILTERS).toString(), '');
  });

  it('preserva parâmetros alheios (place) e ignora valores inválidos', () => {
    const qs = writeTvFilters(
      { ...DEFAULT_TV_FILTERS, tipos: ['cachoeira'] },
      new URLSearchParams('place=abc&tipo=x'),
    );
    assert.equal(qs.get('place'), 'abc');
    assert.equal(qs.get('tipo'), 'cachoeira');
    const bad = parseTvFilters(new URLSearchParams('situacao=foo,warn&ordem=zzz&ritmo=3'));
    assert.deepEqual(bad.situacoes, ['warn']);
    assert.equal(bad.ordem, 'situacao');
    assert.equal(bad.ritmo, 12);
    // Cena inválida ou lista vazia volta para todas as cenas, na ordem canônica.
    assert.deepEqual(
      parseTvFilters(new URLSearchParams('cenas=fluxo,xyz,quadro')).cenas,
      ['quadro', 'fluxo'],
    );
    assert.equal(parseTvFilters(new URLSearchParams('cenas=xyz')).cenas.length, 5);
  });

  it('conta filtros ativos', () => {
    assert.equal(activeFilterCount(DEFAULT_TV_FILTERS), 0);
    assert.equal(
      activeFilterCount({ ...DEFAULT_TV_FILTERS, tipos: ['a', 'b'], soMovimento: true }),
      3,
    );
  });
});

describe('applyTvFilters', () => {
  it('padrão: atrativos de visita + locais com movimento; lotados primeiro', () => {
    const names = applyTvFilters(ITEMS, DEFAULT_TV_FILTERS).map((i) => i.place.name);
    assert.deepEqual(names, [
      'Fervedouro Bela Vista',
      'Cachoeira da Velha',
      'Fervedouro dos Buritis',
      'Pousada Sol',
    ]);
  });

  it('tipo explícito inclui locais sem movimento', () => {
    const r = applyTvFilters(ITEMS, { ...DEFAULT_TV_FILTERS, tipos: ['restaurante'] });
    assert.deepEqual(r.map((i) => i.place.name), ['Restaurante do Zé']);
  });

  it('situação, movimento e ordem por pessoas', () => {
    const r = applyTvFilters(ITEMS, {
      ...DEFAULT_TV_FILTERS,
      situacoes: ['ok', 'warn'],
      soMovimento: true,
      ordem: 'pessoas',
    });
    assert.deepEqual(r.map((i) => i.place.name), [
      'Cachoeira da Velha',
      'Fervedouro dos Buritis',
      'Pousada Sol',
    ]);
  });

  it('região = município IBGE do local; fora da tabela vai para "outras"', () => {
    assert.equal(placeRegion('bxpng36vci1bfso'), 'sao-felix-do-tocantins');
    assert.equal(regionShortLabel('sao-felix-do-tocantins'), 'São Félix');
    assert.equal(placeRegion('fora-da-tabela-2'), OUTRAS_REGIOES);
    const r = applyTvFilters(ITEMS, { ...DEFAULT_TV_FILTERS, regioes: ['sao-felix-do-tocantins'] });
    assert.deepEqual(r.map((i) => i.place.name), ['Fervedouro Bela Vista']);
  });

  it('correção por fonte pública: Cachoeira Buritis fica em Ponte Alta (OSM)', () => {
    assert.equal(placeRegion('o4ogm29gi082dhg'), 'ponte-alta-do-tocantins');
    assert.ok(TV_REGION_IDS.includes('mateiros'));
    assert.equal(TV_REGION_IDS[TV_REGION_IDS.length - 1], OUTRAS_REGIOES);
  });
});
