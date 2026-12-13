import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  IMPRECISE_ACCURACY_M,
  sortByDistance,
  stateFromGeoError,
  stateFromPosition,
} from '../src/lib/perto-de-mim';

// Coordenadas do cadastro (data/catalog/atrativos_jalapao_seed_v1.json).
const CEICA = { id: 'ceica', lat: -10.37213, lon: -46.52358 };
const BURITIS = { id: 'buritis', lat: -10.41473, lon: -46.51584 };
const VELHA = { id: 'velha', lat: -10.26108, lon: -46.88379 };

describe('perto de mim (ADR 0003)', () => {
  it('ordena por linha reta a partir do aparelho', () => {
    const r = sortByDistance([VELHA, CEICA, BURITIS], { lat: -10.415, lon: -46.516 });
    assert.deepEqual(r.map((x) => x.item.id), ['buritis', 'ceica', 'velha']);
    assert.ok(r[0].km < 0.5);
  });

  it('descarta itens sem coordenada válida', () => {
    const r = sortByDistance([CEICA, { id: 'x', lat: NaN, lon: -46 }], { lat: -10.4, lon: -46.5 });
    assert.deepEqual(r.map((x) => x.item.id), ['ceica']);
  });

  it('precisão acima de 1 km vira "imprecisa"', () => {
    assert.equal(stateFromPosition({ lat: 0, lon: 0, accuracyM: IMPRECISE_ACCURACY_M + 1 }).kind, 'imprecisa');
    assert.equal(stateFromPosition({ lat: 0, lon: 0, accuracyM: 50 }).kind, 'ativa');
  });

  it('permissão negada ≠ indisponível', () => {
    assert.equal(stateFromGeoError(1).kind, 'negada');
    assert.equal(stateFromGeoError(2).kind, 'indisponivel');
    assert.equal(stateFromGeoError(3).kind, 'indisponivel');
  });
});
