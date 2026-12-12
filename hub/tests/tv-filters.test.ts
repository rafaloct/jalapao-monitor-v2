import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TV_FILTERS,
  OUTRAS_REGIOES,
  activeFilterCount,
  applyTvFilters,
  parseTvFilters,
  placeRegion,
  writeTvFilters,
  type TvFilterable,
  type TvLevel,
} from '../src/lib/tv-filters';

function item(
  name: string,
  type: string,
  level: TvLevel = 'ok',
  insidePax = 0,
  queuePax = 0,
  occupancyRatio = 0,
): TvFilterable {
  return { place: { name, type, capacityLevel: level, occupancyRatio }, insidePax, queuePax };
}

const ITEMS = [
  item('Fervedouro dos Buritis', 'fervedouro', 'ok', 4, 0, 0.4),
  item('Fervedouro Bela Vista', 'fervedouro', 'critical', 10, 6, 1),
  item('Cachoeira da Velha', 'cachoeira', 'warn', 20, 0, 0.8),
  item('Restaurante do Zé', 'restaurante', 'ok', 0, 0, 0),
  item('Pousada Sol', 'pousada', 'ok', 3, 0, 0.1),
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

  it('região pelo nome canônico; não mapeado vai para "outras"', () => {
    assert.equal(placeRegion('Fervedouro Bela Vista'), 'sao_felix');
    assert.equal(placeRegion('Pousada Sol'), OUTRAS_REGIOES);
    const r = applyTvFilters(ITEMS, { ...DEFAULT_TV_FILTERS, regioes: ['sao_felix'] });
    assert.deepEqual(r.map((i) => i.place.name), ['Fervedouro Bela Vista']);
  });
});
