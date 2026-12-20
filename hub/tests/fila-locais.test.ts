import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFilaLocais } from '../src/lib/fila-locais';
import { FILA_I18N, FILA_LANGS } from '../src/lib/fila-i18n';

describe('select de /fila (fervedouros ativos + status do monitor)', () => {
  it('lista ativo sem visita hoje com hasQueueToday=false', () => {
    assert.deepEqual(buildFilaLocais(['Fervedouro Beija-Flor'], []), [
      { name: 'Fervedouro Beija-Flor', hasQueueToday: false },
    ]);
  });
  it('marca ativo com visita hoje e deduplica cadastro duplicado', () => {
    const r = buildFilaLocais(
      ['Fervedouro Beija Flor', 'Fervedouro Beija-Flor', 'Fervedouro da Ceica'],
      ['Fervedouro Beija-Flor'],
    );
    assert.equal(r.length, 2);
    assert.equal(r.find((p) => p.name.includes('Beija'))?.hasQueueToday, true);
    assert.equal(r.find((p) => p.name.includes('Ceica'))?.hasQueueToday, false);
  });
  it('ticket de local fora dos ativos não some do select', () => {
    const r = buildFilaLocais([], ['Fervedouro Legado']);
    assert.deepEqual(r, [{ name: 'Fervedouro Legado', hasQueueToday: true }]);
  });
  it('vazio é vazio (UI mostra mensagem, não erro)', () => {
    assert.deepEqual(buildFilaLocais([], []), []);
    for (const lang of FILA_LANGS) {
      assert.ok(FILA_I18N[lang].lookupNoPlaces.length > 0, lang);
      assert.ok(FILA_I18N[lang].lookupNoQueueToday.length > 0, lang);
    }
  });
});
