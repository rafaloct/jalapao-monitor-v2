/**
 * Reservas na contagem do hub (análise de fluxos por tipo, 13/12):
 * - agendada que não chegou não é visita de hoje;
 * - check-in e check-out de reserva contam como movimento recente;
 * - fazenda e chácara contam pessoas, não grupos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { enrichPlacesWithStats } from '../src/lib/places-service';
import { computeSituation, lastActivityByPlace } from '../src/lib/public-attractions';
import { PLACE_TYPE_CONFIG, type Place, type Reservation } from '../src/lib/types';

const fazenda = {
  id: 'faz',
  name: 'Fazenda X',
  type: 'fazenda',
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

function res(id: string, status: Reservation['status'], arrival: string | null, exit: string | null = null): Reservation {
  return {
    id,
    place_id: 'faz',
    guest_name: id,
    pax_qty: 6,
    scheduled_time: '2026-12-12 15:00:00.000Z',
    arrival_time: arrival,
    exit_time: exit,
    status,
    is_estimated: false,
  } as Reservation;
}

describe('reserva só vira visita com o check-in', () => {
  it('agendada que não chegou fica fora de hoje e da cota', () => {
    const today = [
      res('a', 'reserva', null),
      res('b', 'no_local', '2026-12-12 15:10:00.000Z'),
      res('c', 'concluida', '2026-12-12 13:00:00.000Z', '2026-12-12 14:30:00.000Z'),
      res('d', 'cancelada', null),
    ];
    const [p] = enrichPlacesWithStats([fazenda], [], [], [today[1]], today);
    assert.equal(p.todayPax, 12, 'só b e c chegaram');
    assert.equal(p.todayVisitsCount, 2);
    assert.equal(p.currentOccupancy, 6);
  });
});

describe('movimento recente inclui reservas', () => {
  it('check-in de reserva é o último movimento da fazenda', () => {
    const last = lastActivityByPlace([], [res('b', 'no_local', '2026-12-12 15:10:00.000Z')]);
    assert.equal(last.get('faz'), Date.parse('2026-12-12T15:10:00Z'));
  });

  it('fazenda com check-in há 20 min não aparece "sem registro"', () => {
    const now = Date.parse('2026-12-12T15:30:00Z');
    const checkIn = res('b', 'no_local', '2026-12-12 15:10:00.000Z');
    const [p] = enrichPlacesWithStats([fazenda], [], [], [], [checkIn]);
    // Grupo já saiu (ocupação 0), mas o check-in de 15:10 é recente.
    const s = computeSituation(
      { ...p, currentOccupancy: 0 },
      undefined,
      { lastMs: lastActivityByPlace([], [checkIn]).get('faz'), nowMs: now },
    );
    assert.equal(s.level, 'livre');
    assert.equal(s.lastActivityAt, '2026-12-12T15:10:00.000Z');
  });
});

describe('unidade de fazenda e chácara', () => {
  it('ocupação é em pessoas (pax), não grupos', () => {
    assert.equal(PLACE_TYPE_CONFIG.fazenda.unit, 'pessoas');
    assert.equal(PLACE_TYPE_CONFIG.chacaras.unit, 'pessoas');
  });
});
