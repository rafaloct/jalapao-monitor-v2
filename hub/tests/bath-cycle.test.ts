import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BATH_CYCLE_FALLBACK_MINUTES,
  configuredBathCycleMinutes,
  resolveFallbackBathCycle,
} from '../src/lib/bath-cycle';
import {
  FERVEDOURO_CYCLE_MIN,
  buildTvTerritorySnapshot,
  resolveFervedouroCycle,
} from '../src/lib/tv-metrics';
import {
  CYCLE_FALLBACK_MINUTES,
  cycleFromSamples,
  pickPlaceForCycle,
  resolveQueuePosition,
  type QueueDataSource,
  type QueueVisitRecord,
} from '../src/lib/queue-position';
import { enrichPlacesWithStats } from '../src/lib/places-service';
import type { Place, PlaceVisit } from '../src/lib/types';

/**
 * ADR 0004 / #371 — precedência do ciclo de banho no Hub:
 * mediana real (≥3 amostras) > `places.bath_cycle_minutes` (10–120) >
 * fallback global unificado de 20 min (fila saiu de 21). Campo ausente
 * (pré-#370), `null`, fora da faixa e não-fervedouro são seguros.
 * Buffer de foto não entra no servidor (emenda 3) — nada a testar aqui
 * além de ele não participar da resolução.
 */

const ferv = (bath_cycle_minutes?: unknown) =>
  ({ type: 'fervedouro', bath_cycle_minutes }) as const;

function makePlace(overrides: Partial<Place> = {}): Place {
  return {
    id: 'plc_buritis',
    name: 'Fervedouro Buritis',
    type: 'fervedouro',
    latitude: -10.54,
    longitude: -46.42,
    capacity_total: 10,
    owner_name: 'Operador Local',
    contact_phone: '',
    status: 'active',
    description: '',
    operating_hours: '08:00-17:00',
    created_at_v2: '2026-01-01 12:00:00.000Z',
    approved_at: '2026-01-02 12:00:00.000Z',
    ...overrides,
  };
}

/** Visita concluída com ciclo de `minutes` (entrada → saída). */
function completedVisit(minutes: number, exitAgoMin: number): PlaceVisit {
  const base = new Date('2026-11-24T15:00:00.000Z').getTime();
  const exit = new Date(base - exitAgoMin * 60_000);
  const entry = new Date(exit.getTime() - minutes * 60_000);
  const fmt = (d: Date) => d.toISOString().replace('T', ' ');
  return {
    id: `v_${minutes}_${exitAgoMin}`,
    place_id: 'plc_buritis',
    pax_qty: 4,
    arrival_time: fmt(entry),
    entry_time: fmt(entry),
    exit_time: fmt(exit),
    status: 'exited',
    tablet_id: 'tab-1',
    notes: null,
  };
}

describe('#371 · bath-cycle: configurado válido, fora da faixa e null seguro', () => {
  it('aceita inteiro dentro de 10–120 (inclusive) só para fervedouro', () => {
    assert.equal(configuredBathCycleMinutes(ferv(10)), 10);
    assert.equal(configuredBathCycleMinutes(ferv(15)), 15);
    assert.equal(configuredBathCycleMinutes(ferv(120)), 120);
  });

  it('ignora fora da faixa, não inteiro e tipos errados (sem clamp)', () => {
    for (const bad of [9, 121, 0, -5, 15.5, NaN, Infinity, '15', true]) {
      assert.equal(configuredBathCycleMinutes(ferv(bad)), null, String(bad));
    }
  });

  it('null, ausente (pré-#370), place ausente e não-fervedouro → null', () => {
    assert.equal(configuredBathCycleMinutes(ferv(null)), null);
    assert.equal(configuredBathCycleMinutes({ type: 'fervedouro' }), null);
    assert.equal(configuredBathCycleMinutes(null), null);
    assert.equal(configuredBathCycleMinutes(undefined), null);
    assert.equal(
      configuredBathCycleMinutes({ type: 'pousada', bath_cycle_minutes: 30 }),
      null,
    );
    assert.equal(
      configuredBathCycleMinutes({ type: 'cachoeira', bath_cycle_minutes: 30 }),
      null,
    );
  });

  it('fallback unificado é 20 no telão e na fila (21 saiu)', () => {
    assert.equal(BATH_CYCLE_FALLBACK_MINUTES, 20);
    assert.equal(FERVEDOURO_CYCLE_MIN, 20);
    assert.equal(CYCLE_FALLBACK_MINUTES, 20);
    assert.deepEqual(resolveFallbackBathCycle(ferv(15)), {
      cycleMinutes: 15,
      source: 'configured',
    });
    assert.deepEqual(resolveFallbackBathCycle(ferv(null)), {
      cycleMinutes: 20,
      source: 'fallback',
    });
  });
});

describe('#371 · tv-metrics: precedência mediana ≥3 > configurado > 20', () => {
  it('mediana real com ≥3 amostras vence o configurado', () => {
    const r = resolveFervedouroCycle(
      [completedVisit(14, 90), completedVisit(15, 60), completedVisit(16, 30)],
      ferv(30),
    );
    assert.equal(r.cycleMinutes, 15);
    assert.equal(r.source, 'measured');
    assert.equal(r.fromFallback, false);
    assert.equal(r.samples, 3);
  });

  it('configurado válido vale abaixo de 3 amostras, sinalizado como fallback', () => {
    const r = resolveFervedouroCycle([completedVisit(40, 30)], ferv(15));
    assert.equal(r.cycleMinutes, 15);
    assert.equal(r.source, 'configured');
    assert.equal(r.fromFallback, true);
    // Tolerância acompanha o ciclo configurado: max(15+10, round(15×1,5)) = 25.
    assert.equal(r.overstayMinutes, 25);
  });

  it('fora da faixa, null, ausente e não-fervedouro caem no fallback 20', () => {
    for (const place of [
      ferv(9),
      ferv(121),
      ferv(null),
      { type: 'fervedouro' } as const,
      { type: 'pousada', bath_cycle_minutes: 15 } as const,
      null,
      undefined,
    ]) {
      const r = resolveFervedouroCycle([], place);
      assert.equal(r.cycleMinutes, 20);
      assert.equal(r.overstayMinutes, 30);
      assert.equal(r.source, 'fallback');
      assert.equal(r.fromFallback, true);
    }
  });

  it('snapshot do telão usa o configurado do place; pousada não ganha ciclo', () => {
    const now = new Date('2026-11-24T15:00:00.000Z').getTime();
    const places = [
      makePlace({ bath_cycle_minutes: 15 }),
      makePlace({
        id: 'plc_pousada',
        name: 'Pousada Veredas',
        type: 'pousada',
        bath_cycle_minutes: 15,
      }),
    ];
    const stats = enrichPlacesWithStats(places, [], []);
    const snap = buildTvTerritorySnapshot(stats, [], [], [], [], [], now);
    const byId = new Map(snap.places.map((p) => [p.place.id, p]));
    assert.equal(byId.get('plc_buritis')?.cycleMinutes, 15);
    assert.equal(byId.get('plc_buritis')?.cycleFromFallback, true);
    assert.equal(byId.get('plc_pousada')?.cycleMinutes, 20);
  });
});

describe('#371 · queue-position: precedência mediana ≥3 > configurado > 20', () => {
  it('mediana real com ≥3 amostras vence o configurado e não é fallback', () => {
    const r = cycleFromSamples([14, 15, 16], ferv(30));
    assert.deepEqual(r, { cycleMinutes: 15, fromFallback: false, source: 'measured' });
  });

  it('configurado válido vale abaixo de 3 amostras plausíveis', () => {
    assert.deepEqual(cycleFromSamples([], ferv(15)), {
      cycleMinutes: 15,
      fromFallback: true,
      source: 'configured',
    });
    // Amostras implausíveis não contam para a mediana.
    assert.equal(cycleFromSamples([0.05, 600], ferv(15)).cycleMinutes, 15);
  });

  it('fora da faixa, null, ausente e não-fervedouro caem no fallback 20', () => {
    for (const place of [
      ferv(9),
      ferv(121),
      ferv(null),
      { type: 'fervedouro' } as const,
      { type: 'restaurante', bath_cycle_minutes: 15 } as const,
      null,
      undefined,
    ]) {
      assert.deepEqual(cycleFromSamples([], place), {
        cycleMinutes: 20,
        fromFallback: true,
        source: 'fallback',
      });
    }
  });

  it('pickPlaceForCycle: exato normalizado vence, ambiguidade degrada', () => {
    const ceica = { name: 'Fervedouro do Ceiça', type: 'fervedouro' as const, bath_cycle_minutes: 15 };
    const buritis = { name: 'Fervedouro Buritis', type: 'fervedouro' as const, bath_cycle_minutes: 30 };
    assert.equal(pickPlaceForCycle([buritis, ceica], 'fervedouro do ceica'), ceica);
    assert.equal(pickPlaceForCycle([ceica], 'Ceiça'), ceica);
    assert.equal(pickPlaceForCycle([buritis, ceica], 'Fervedouro'), null);
    assert.equal(pickPlaceForCycle([ceica, { ...ceica }], 'Fervedouro do Ceiça'), null);
    assert.equal(pickPlaceForCycle([], 'Fervedouro do Ceiça'), null);
  });
});

describe('#371 · fila pública lê bath_cycle_minutes do place (integração)', () => {
  const queued: QueueVisitRecord[] = [
    {
      id: 'g1',
      group_id: 'grpA',
      atrativo: 'Fervedouro do Ceiça',
      pax_qty: 2,
      status: 'fila',
      arrival_time: '2026-11-26 14:00:00.000Z',
      entry_time: null,
      exit_time: null,
      group_name: 'G-001',
      queue_token: null,
    },
    {
      id: 'g2',
      group_id: 'grpB',
      atrativo: 'Fervedouro do Ceiça',
      pax_qty: 3,
      status: 'fila',
      arrival_time: '2026-11-26 14:05:00.000Z',
      entry_time: null,
      exit_time: null,
      group_name: 'G-002',
      queue_token: null,
    },
  ];

  function source(overrides: Partial<QueueDataSource> = {}): QueueDataSource {
    return {
      async fetchDayVisits() {
        return queued;
      },
      async findByToken() {
        return null;
      },
      async fetchRecentCycles() {
        return [];
      },
      async fetchTodayEvents() {
        return [];
      },
      ...overrides,
    };
  }

  const lookup = { code: 'G-002', place: 'Fervedouro do Ceiça' };

  it('sem ciclos reais, estimativa usa o configurado (15) sinalizado', async () => {
    const view = await resolveQueuePosition(
      lookup,
      source({
        async fetchPlaceCycle() {
          return ferv(15);
        },
      }),
    );
    assert.equal(view.status, 'queued');
    assert.equal(view.cycleMinutes, 15);
    assert.equal(view.cycleFromFallback, true);
    // 1 grupo à frente × 15 min → faixa 10–20 (×0,8/×1,25 em múltiplos de 5).
    assert.equal(view.estimateMinMinutes, 10);
    assert.equal(view.estimateMaxMinutes, 20);
  });

  it('mediana real ≥3 vence o configurado também na view pública', async () => {
    const cycles: QueueVisitRecord[] = [14, 15, 16].map((min, i) => ({
      id: `c${i}`,
      group_id: `grpC${i}`,
      atrativo: 'Fervedouro do Ceiça',
      pax_qty: 2,
      status: 'concluido',
      arrival_time: '2026-11-26 10:00:00.000Z',
      entry_time: '2026-11-26 10:00:00.000Z',
      exit_time: `2026-11-26 10:${String(min).padStart(2, '0')}:00.000Z`,
      group_name: null,
      queue_token: null,
    }));
    const view = await resolveQueuePosition(
      lookup,
      source({
        async fetchRecentCycles() {
          return cycles;
        },
        async fetchPlaceCycle() {
          return ferv(30);
        },
      }),
    );
    assert.equal(view.cycleMinutes, 15);
    assert.equal(view.cycleFromFallback, false);
  });

  it('falha ao ler o place ou fonte sem o método degrada para 20, sem derrubar a fila', async () => {
    const throwing = await resolveQueuePosition(
      lookup,
      source({
        async fetchPlaceCycle() {
          throw new Error('places indisponível');
        },
      }),
    );
    assert.equal(throwing.status, 'queued');
    assert.equal(throwing.cycleMinutes, 20);
    assert.equal(throwing.cycleFromFallback, true);

    const legacy = await resolveQueuePosition(lookup, source());
    assert.equal(legacy.cycleMinutes, 20);
  });
});
