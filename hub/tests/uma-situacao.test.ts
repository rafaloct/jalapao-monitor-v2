import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isRoadReliable, straightLineKm } from '../src/lib/nearby-places';
import { projectMapMarkers } from '../src/lib/map-projection';
import type { PlaceWithStats } from '../src/lib/types';

// Coordenadas do cadastro (data/catalog/atrativos_jalapao_seed_v1.json).
// Coordenadas do cadastro (data/catalog/atrativos_jalapao_seed_v1.json): 12,1 km em linha reta.
const BURITIS = { latitude: -10.41473, longitude: -46.51584 };
const MACAUBAS = { latitude: -10.31356, longitude: -46.55574 };

describe('distâncias: linha reta e estrada coerente', () => {
  it('linha reta com uma casa decimal; sem coordenada → null', () => {
    const km = straightLineKm(BURITIS, MACAUBAS);
    assert.ok(km !== null && km > 10 && km < 13, `esperava ~12 km, veio ${km}`);
    assert.equal(straightLineKm(BURITIS, { latitude: null, longitude: null }), null);
  });

  it('matriz curada coerente vale; estimativa por coordenadas não', () => {
    assert.equal(isRoadReliable('curated_matrix', 6.5, 4.8), true);
    assert.equal(isRoadReliable('estimated_4x4_coords', 6.5, 4.8), false);
  });

  it('estrada menor que a linha reta é trecho em revisão (Buritis→Macaúbas 9,5 × 12,1)', () => {
    assert.equal(isRoadReliable('curated_matrix', 9.5, 12.1), false);
    // arredondamento não derruba o trecho
    assert.equal(isRoadReliable('curated_matrix', 4.75, 4.8), true);
  });
});

function place(over: Partial<PlaceWithStats>): PlaceWithStats {
  return {
    id: 'p1',
    name: 'Fervedouro do Ceiça',
    type: 'fervedouro',
    status: 'active',
    latitude: -10.37213,
    longitude: -46.52358,
    capacity_total: 10,
    currentOccupancy: 0,
    occupancyRatio: 0,
    capacityLevel: 'ok',
    dailyQuotaRatio: null,
    todayVisitsCount: 0,
    ...over,
  } as PlaceWithStats;
}

describe('marcador do mapa usa a situação da lista', () => {
  it('sem situação calculada → sem registro, nunca livre', () => {
    const [m] = projectMapMarkers([place({})]);
    assert.ok(m, 'Ceiça é elegível no mapa');
    assert.equal(m.situation, 'sem_registro');
  });

  it('a situação vem do mesmo mapa da lista', () => {
    const [m] = projectMapMarkers([place({})], { situations: { p1: { level: 'movimentado' } } });
    assert.equal(m.situation, 'movimentado');
  });
});
