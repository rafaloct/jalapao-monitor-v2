/**
 * Montagem única das visitas do dia (mergeDayVisits).
 *
 * Caso real de produção (12/12/2026, Fervedouro do Ceiça): o tablet grava o
 * grupo em `visits` (legado) e espelha em `place_visits` com o mesmo id. A
 * página pública /atrativos montava as visitas sem descartar o espelho e
 * mostrava 8 banhistas na água quando havia 4.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { enrichPlacesWithStats, mergeDayVisits, type LegacyVisit } from '../src/lib/places-service';
import type { Place, PlaceVisit } from '../src/lib/types';

const ceica = {
  id: 'ceica',
  name: 'Fervedouro do Ceiça',
  type: 'fervedouro',
  latitude: -10.4,
  longitude: -46.5,
  capacity_total: 10,
  owner_name: 'teste',
  contact_phone: '',
  status: 'active',
  description: '',
  operating_hours: '',
  created_at_v2: '2026-12-12 10:00:00.000Z',
  approved_at: '2026-12-12 10:00:00.000Z',
} as Place;

const legacy: LegacyVisit[] = [
  {
    id: 'g8',
    group_id: 'g8',
    atrativo: 'Fervedouro do Ceiça',
    tablet_id: 'TAB-T',
    pax_qty: 4,
    status: 'agua',
    arrival_time: '2026-12-13 00:03:38.000Z',
    entry_time: '2026-12-13 00:03:50.000Z',
    exit_time: null,
    capacity_limit: 10,
  },
  {
    id: 'g9',
    group_id: 'g9',
    atrativo: 'Fervedouro do Ceiça',
    tablet_id: 'TAB-T',
    pax_qty: 4,
    status: 'fila',
    arrival_time: '2026-12-13 00:10:53.000Z',
    entry_time: null,
    exit_time: null,
    capacity_limit: 10,
  },
];

const mirror: PlaceVisit = {
  id: 'g8',
  place_id: 'ceica',
  pax_qty: 4,
  arrival_time: '2026-12-13 00:03:38.000Z',
  exit_time: null,
  status: 'visiting',
  tablet_id: 'TAB-T',
  notes: null,
};

describe('mergeDayVisits · espelho do fervedouro conta uma vez', () => {
  it('4 na água e 1 grupo na fila, não 8', () => {
    const { today, active } = mergeDayVisits([mirror], legacy, [ceica]);
    assert.equal(active.reduce((s, v) => s + v.pax_qty, 0), 4);
    const [p] = enrichPlacesWithStats([ceica], today, active);
    assert.equal(p.currentOccupancy, 4);
    assert.equal(p.peopleOnSite, 8, 'lotação = 4 na água + 4 na fila');
    assert.equal(p.todayPax, 8);
  });

  it('place_visit que não é espelho continua contando', () => {
    const outro: PlaceVisit = { ...mirror, id: 'pv-cachoeira', place_id: 'cach' };
    const { active } = mergeDayVisits([outro], legacy, [ceica]);
    assert.ok(active.some((v) => v.id === 'pv-cachoeira'));
  });
});
