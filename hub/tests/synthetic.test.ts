import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildFilaLocais, selectFilaPlaces } from '../src/lib/fila-locais';
import { countPlaces, describePlaceCounts } from '../src/lib/place-counts';
import { visiblePublicAttractions } from '../src/lib/public-attractions';
import { isSyntheticPlace, isolateSynthetic } from '../src/lib/synthetic';
import { selectTvPlaces } from '../src/lib/tv-server';
import type { Place, PlaceWithStats } from '../src/lib/types';

function place(id: string, name: string, type: Place['type'], extra: Partial<Place> = {}): PlaceWithStats {
  return {
    id, name, type, status: 'active', latitude: -10.5, longitude: -46.5, capacity_total: 10,
    owner_name: '', contact_phone: '', description: '', operating_hours: '', created_at_v2: '', approved_at: '',
    currentOccupancy: 0, todayPax: 0, todayVisitsCount: 0,
    ...extra,
  } as unknown as PlaceWithStats;
}

/** Recorte do cadastro de produção em 02/01/2027: os casos que faziam as telas divergirem. */
const PLACES = [
  place('ceica', 'Fervedouro do Ceiça', 'fervedouro'),
  place('velha', 'Cachoeira da Velha', 'cachoeira'),
  place('dunas', 'Dunas do Jalapão', 'atrativo_cultural'),
  place('sint1', 'Fervedouro Sintetico OP', 'fervedouro'),
  place('sint2', 'Sintetico Muse 20261220', 'fervedouro'),
  place('sint3', 'Pousada Sintetica OP', 'pousada'),
  place('praia', 'Praia do Alecrim', 'praia_fluvial'),
  place('mumbuca', 'Fervedouro e Prainha Mumbuca', 'fervedouro'),
  place('pousada', 'Pousada Vereda', 'pousada'),
  place('barreira', 'Recepção às Dunas', 'barreira_controle'),
];
const ids = (ps: readonly { id: string }[]) => ps.map((p) => p.id).sort();

describe('registros sintéticos isolados', () => {
  it('com cadastro real na base, o de teste sai', () => {
    const r = isolateSynthetic(PLACES);
    assert.equal(r.demo, false);
    assert.ok(r.places.every((p) => !isSyntheticPlace(p)));
    assert.equal(r.places.length, PLACES.length - 3);
  });

  it('base só de teste aparece, marcada como demonstração', () => {
    const only = PLACES.filter(isSyntheticPlace);
    assert.deepEqual(isolateSynthetic(only), { places: only, demo: true });
    assert.deepEqual(isolateSynthetic([]), { places: [], demo: false });
  });
});

describe('contagens iguais entre telas', () => {
  const publicIds = ids(visiblePublicAttractions(PLACES));

  it('telão: atrativos = lista pública; pousada e barreira seguem disponíveis', () => {
    const { places, demo } = selectTvPlaces(PLACES);
    assert.equal(demo, false);
    assert.deepEqual(publicIds, ['ceica', 'dunas', 'velha']);
    assert.deepEqual(ids(places), [...publicIds, 'barreira', 'pousada'].sort());
  });

  it('telão: aprovação comunitária registrada devolve o local', () => {
    const approved = { ...PLACES[6], community_approval_status: 'approved' } as Place;
    assert.deepEqual(ids(selectTvPlaces([PLACES[0], approved]).places), ['ceica', 'praia']);
  });

  it('/fila: os mesmos fervedouros da lista pública', () => {
    const { names, demo } = selectFilaPlaces(PLACES);
    assert.equal(demo, false);
    assert.deepEqual(names, ['Fervedouro do Ceiça']);
  });

  it('/fila: visita de teste não cria opção; ticket real fora da lista não some', () => {
    const visits = ['Fervedouro Sintetico OP', 'Fervedouro Legado'];
    assert.deepEqual(buildFilaLocais(['Fervedouro do Ceiça'], visits).map((p) => p.name), [
      'Fervedouro do Ceiça',
      'Fervedouro Legado',
    ]);
    assert.deepEqual(buildFilaLocais(['Fervedouro Sintetico OP'], visits, true).length, 2);
  });

  it('painel: cada parcela tem nome e a soma fecha com o cadastro', () => {
    const c = countPlaces(PLACES);
    assert.deepEqual(c, { attractions: 5, publicAttractions: 3, others: 2, synthetic: 3 });
    assert.equal(c.attractions + c.others + c.synthetic, PLACES.length);
    assert.equal(
      describePlaceCounts(PLACES),
      '5 atrativos (3 na página pública) · 2 outros locais · 3 de teste, fora das contas',
    );
  });
});
