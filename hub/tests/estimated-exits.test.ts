/**
 * Saídas estimadas não podem alimentar as próprias médias (issue #206).
 *
 * Encerramento de grupo esquecido (ajuste `saida_nao_registrada`) e reserva
 * com horário aproximado (`is_estimated`) têm a saída presumida, não medida.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  convertLegacyVisits,
  enrichPlacesWithStats,
  estimatedExitVisitIds,
  getOperationalDirective,
  type LegacyVisit,
} from '../src/lib/places-service';
import type { Place, Reservation } from '../src/lib/types';
import { deriveFlowBand } from '../src/lib/nearby-places';

const pousada = {
  id: 'pous',
  name: 'Pousada X',
  type: 'pousada',
  latitude: -10.4,
  longitude: -46.5,
  capacity_total: 40,
  owner_name: 'teste',
  contact_phone: '',
  status: 'active',
  description: '',
  operating_hours: '',
  created_at_v2: '2026-12-12 10:00:00.000Z',
  approved_at: '2026-12-12 10:00:00.000Z',
} as Place;

function res(id: string, minutes: number, isEstimated: boolean): Reservation {
  const arrival = new Date(Date.UTC(2026, 11, 12, 13, 0));
  const exit = new Date(arrival.getTime() + minutes * 60000);
  const pb = (d: Date) => d.toISOString().replace('T', ' ');
  return {
    id,
    place_id: 'pous',
    guest_name: id,
    pax_qty: 2,
    scheduled_time: pb(arrival),
    arrival_time: pb(arrival),
    exit_time: pb(exit),
    status: 'concluida',
    is_estimated: isEstimated,
  } as Reservation;
}

describe('médias ignoram saídas estimadas', () => {
  it('reserva is_estimated fica fora da permanência média', () => {
    const today = [res('a', 60, false), res('b', 90, false), res('c', 600, true)];
    const [p] = enrichPlacesWithStats([pousada], [], [], [], today);
    assert.equal(p.avgDurationMinutes, 75);
  });

  it('sem nenhuma saída medida a média é nula, não a estimativa', () => {
    const [p] = enrichPlacesWithStats([pousada], [], [], [], [res('c', 600, true)]);
    assert.equal(p.avgDurationMinutes, null);
  });

  it('ids estimados = ajustes saida_nao_registrada com alvo', () => {
    const ids = estimatedExitVisitIds([
      { reason_category: 'saida_nao_registrada', target_visit_id: 'v1' },
      { reason_category: 'saida_nao_registrada', target_visit_id: null },
      { reason_category: 'recontagem_fisica', target_visit_id: 'v2' },
    ]);
    assert.deepEqual(Array.from(ids), ['v1']);
  });
});

describe('permanência do fervedouro começa na água, não na fila (#206)', () => {
  it('fila 13:00 → água 13:05 → saída 13:25 = 20 min', () => {
    const ferv = { ...pousada, id: 'ferv', name: 'Fervedouro X', type: 'fervedouro', capacity_total: 10 } as Place;
    const legacy: LegacyVisit = {
      id: 'g1',
      group_id: 'g1',
      atrativo: 'Fervedouro X',
      tablet_id: 'TAB-T',
      pax_qty: 4,
      status: 'concluido',
      arrival_time: '2026-12-12 13:00:00.000Z',
      entry_time: '2026-12-12 13:05:00.000Z',
      exit_time: '2026-12-12 13:25:00.000Z',
      capacity_limit: 10,
    };
    const today = convertLegacyVisits([legacy], [ferv]);
    const [p] = enrichPlacesWithStats([ferv], today, []);
    assert.equal(p.avgDurationMinutes, 20);
  });

  it('convertLegacyVisits resolve place_id canônico mesmo se nome mudou (ENT-4)', () => {
    const ferv = { ...pousada, id: 'plc_beija', name: 'Fervedouro Beija-Flor', type: 'fervedouro', capacity_total: 10 } as Place;
    const legacy: LegacyVisit = {
      id: 'g2',
      group_id: 'g2',
      atrativo: 'Fervedouro Beija Flor (cadastro antigo)',
      place_id: 'plc_beija',
      tablet_id: 'TAB-T',
      pax_qty: 3,
      status: 'concluido',
      arrival_time: '2026-12-12 14:00:00.000Z',
      entry_time: '2026-12-12 14:05:00.000Z',
      exit_time: '2026-12-12 14:25:00.000Z',
      capacity_limit: 10,
    };
    const [converted] = convertLegacyVisits([legacy], [ferv]);
    assert.equal(converted.place_id, 'plc_beija');
  });
});

describe('capacidade ausente não vira "fluxo livre" (#206)', () => {
  it('sem capacidade: aviso de cadastro, não entrada liberada', () => {
    const semCap = { ...pousada, id: 'x', name: 'Atrativo sem cap', type: 'cachoeira', capacity_total: 0 } as Place;
    const [p] = enrichPlacesWithStats([semCap], [], []);
    assert.equal(p.occupancyRatio, null);
    assert.equal(p.dailyTurnover, null);
    assert.equal(p.capacityLevel, 'warn');
    const d = getOperationalDirective(p);
    assert.equal(d.level, 'warn');
    assert.equal(d.badge, 'Sem capacidade cadastrada');
    assert.equal(deriveFlowBand(p), 'unknown');
  });

  it('com capacidade e vazio continua fluxo livre', () => {
    const comCap = { ...pousada, id: 'y', name: 'Atrativo com cap', type: 'cachoeira', capacity_total: 20 } as Place;
    const [p] = enrichPlacesWithStats([comCap], [], []);
    assert.equal(getOperationalDirective(p).badge, 'Fluxo livre');
  });
});
