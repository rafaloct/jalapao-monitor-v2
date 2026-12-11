import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildTerritoryTileUrl } from '../src/lib/map-tiles';

describe('map tiles CARTO — chave de basemaps', () => {
  it('adiciona key na URL raster voyager quando configurada', () => {
    assert.equal(
      buildTerritoryTileUrl('voyager', 'cb_test_key'),
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=cb_test_key',
    );
  });

  it('adiciona a mesma key na URL dark porque dark_all também é raster CARTO', () => {
    assert.equal(
      buildTerritoryTileUrl('dark', 'cb_test_key'),
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb_test_key',
    );
  });

  it('mantém a URL histórica sem query quando a chave não está configurada', () => {
    assert.equal(
      buildTerritoryTileUrl('voyager', ''),
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    );
  });

  it('não adiciona key ao OSM, que não é serviço CARTO', () => {
    assert.equal(
      buildTerritoryTileUrl('osm', 'cb_test_key'),
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    );
  });
});
