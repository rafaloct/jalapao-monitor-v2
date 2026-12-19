import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dedupePlacesByName } from '../src/lib/place-dedup';
import { ATRATIVOS_I18N, ATRATIVOS_LANGS } from '../src/lib/atrativos-i18n';

describe('Beija-Flor duplicado sem tocar no PocketBase', () => {
  it('mesmo nome normalizado + tipo aparece uma vez', () => {
    const r = dedupePlacesByName([
      { name: 'Fervedouro Beija Flor', type: 'fervedouro' },
      { name: 'Fervedouro Beija-Flor', type: 'fervedouro' },
      { name: 'Fervedouro da Ceica', type: 'fervedouro' },
      { name: 'Restaurante Beija-Flor', type: 'restaurante' },
    ]);
    assert.equal(r.length, 3);
  });
});

describe('municípios corrigidos nos dados estáticos', () => {
  const media = readFileSync(join(process.cwd(), 'src/data/place-media.json'), 'utf8');
  const copy = readFileSync(join(process.cwd(), 'src/data/place-copy.json'), 'utf8');
  it('Poço Azul é Novo Acordo, não Mateiros', () => {
    assert.match(media, /transparência rara em Novo Acordo/);
    assert.match(copy, /Poço Azul, em Novo Acordo/);
    assert.doesNotMatch(media, /coração de Mateiros/);
  });
  it('Cachoeira Buritis é Ponte Alta do Tocantins, não Mateiros', () => {
    assert.match(media, /veredas de buritis em Ponte Alta do Tocantins/);
    assert.match(copy, /Cachoeira dos Buritis, em Ponte Alta do Tocantins/);
  });
  it('legenda do mapa traduzida nos 3 idiomas', () => {
    for (const lang of ATRATIVOS_LANGS) {
      assert.ok(ATRATIVOS_I18N[lang].map.legendButton.length > 0, lang);
      assert.ok(ATRATIVOS_I18N[lang].map.legendParkBoundary.length > 0, lang);
    }
    assert.notEqual(ATRATIVOS_I18N.en.map.legendButton, ATRATIVOS_I18N.pt.map.legendButton);
  });
});
