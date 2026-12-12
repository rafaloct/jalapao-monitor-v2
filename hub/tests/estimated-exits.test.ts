/**
 * Saídas estimadas não podem alimentar as próprias médias (issue #206).
 *
 * Encerramento de grupo esquecido (ajuste `saida_nao_registrada`) e reserva
 * com horário aproximado (`is_estimated`) têm a saída presumida, não medida.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { enrichPlacesWithStats, estimatedExitVisitIds } from '../src/lib/places-service';
import type { Place, Reservation } from '../src/lib/types';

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
