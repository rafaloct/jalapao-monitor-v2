import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { availableBaseLayers, groupMarkersByCluster } from '../src/lib/map-tiles';

describe('adaptador de camadas: sem fornecedor assumido', () => {
  it('sem configuração: só mapa claro e escuro', () => {
    assert.deepEqual(
      availableBaseLayers({}).map((l) => l.id),
      ['claro', 'escuro'],
    );
  });

  it('satélite só com URL https válida E atribuição (licença declarada)', () => {
    const url = 'https://tiles.exemplo.org/sat/{z}/{x}/{y}.jpg';
    assert.deepEqual(availableBaseLayers({ satelliteUrl: url }).map((l) => l.id), ['claro', 'escuro']);
    assert.deepEqual(
      availableBaseLayers({ satelliteUrl: 'http://x/{z}/{x}/{y}', satelliteAttribution: 'x' }).map((l) => l.id),
      ['claro', 'escuro'],
    );
    const layers = availableBaseLayers({ satelliteUrl: url, satelliteAttribution: '© Fornecedor' });
    const sat = layers.find((l) => l.id === 'satelite');
    assert.ok(sat);
    assert.equal(sat.conditional, true);
    assert.equal(sat.attribution, '© Fornecedor');
  });

  it('mapa claro sem chave CARTO usa OSM (sem marca d\'água); com chave usa CARTO', () => {
    assert.match(availableBaseLayers({})[0].url, /tile\.openstreetmap\.org/);
    assert.match(availableBaseLayers({ cartoKey: 'k' })[0].url, /cartocdn.*\?key=k/);
  });

  it('relevo segue a mesma regra', () => {
    const ids = availableBaseLayers({
      reliefUrl: 'https://dem.exemplo.org/{z}/{x}/{y}.png',
      reliefAttribution: '© DEM',
    }).map((l) => l.id);
    assert.deepEqual(ids, ['claro', 'escuro', 'relevo']);
  });
});

describe('agrupamento por corredor no zoom baixo', () => {
  const m = (id: string, clusterId: string | null, lat: number, lon: number) => ({ id, clusterId, lat, lon });

  it('2+ no mesmo corredor viram um grupo; sozinho e sem corredor ficam soltos', () => {
    const { singles, groups } = groupMarkersByCluster([
      m('a', 'mateiros', -10.4, -46.5),
      m('b', 'mateiros', -10.2, -46.3),
      m('c', 'sao_felix', -10.1, -46.9),
      m('d', null, -10.0, -47.0),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].members.length, 2);
    assert.ok(Math.abs(groups[0].lat - -10.3) < 1e-9);
    assert.deepEqual(singles.map((s) => s.id).sort(), ['c', 'd']);
  });
});
