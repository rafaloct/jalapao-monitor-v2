/**
 * Cenários reais de contagem (docs/product/CENARIOS-DE-CONTAGEM.md).
 *
 * Cada cenário alimenta as contas reais do Hub (enrichPlacesWithStats,
 * convertLegacyVisits, dropMirroredPlaceVisits) com eventos sintéticos e
 * verifica invariantes que nunca podem quebrar. Cenários ainda não suportados
 * pelo modelo ficam marcados `todo` com o código da lacuna (G1…): rodam, mas
 * não derrubam a suíte — quando a lacuna for resolvida, o teste passa a valer.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  convertLegacyVisits,
  dropMirroredPlaceVisits,
  enrichPlacesWithStats,
  filterActiveVisits,
  type LegacyVisit,
} from '../src/lib/places-service';
import type { Place, PlaceVisit, Reservation } from '../src/lib/types';
import { attractionTotals } from '../src/lib/territory-totals';

// ── Construtores mínimos ─────────────────────────────────────────────────────

function place(id: string, name: string, type: Place['type'], capacity: number): Place {
  return {
    id,
    name,
    type,
    latitude: -10.4,
    longitude: -46.5,
    capacity_total: capacity,
    owner_name: 'teste',
    contact_phone: '',
    status: 'active',
    description: '',
    operating_hours: '',
    created_at_v2: '2026-12-12 10:00:00.000Z',
    approved_at: '2026-12-12 10:00:00.000Z',
  };
}

let seq = 0;
function pv(placeId: string, pax: number, status: PlaceVisit['status'], groupId?: string): PlaceVisit {
  seq += 1;
  return {
    id: groupId ?? `pv${seq}`,
    place_id: placeId,
    pax_qty: pax,
    arrival_time: '2026-12-12 13:00:00.000Z',
    exit_time: status === 'exited' ? '2026-12-12 14:00:00.000Z' : null,
    status,
    tablet_id: 'TAB-T',
    notes: null,
  };
}

function legacy(id: string, atrativo: string, pax: number, status: LegacyVisit['status'], groupId = id): LegacyVisit {
  return {
    id,
    group_id: groupId,
    atrativo,
    tablet_id: 'TAB-T',
    pax_qty: pax,
    status,
    arrival_time: '2026-12-12 13:00:00.000Z',
    entry_time: status === 'fila' ? null : '2026-12-12 13:05:00.000Z',
    exit_time: status === 'concluido' ? '2026-12-12 13:25:00.000Z' : null,
    capacity_limit: 10,
  };
}

function reservation(placeId: string, pax: number, status: Reservation['status']): Reservation {
  seq += 1;
  return {
    id: `res${seq}`,
    place_id: placeId,
    pax_qty: pax,
    guest_name: 'Hóspede',
    contact_phone: null,
    scheduled_time: '2026-12-12 12:00:00.000Z',
    arrival_time: status === 'reserva' ? null : '2026-12-12 12:00:00.000Z',
    exit_time: status === 'concluida' ? '2026-12-13 12:00:00.000Z' : null,
    status,
  } as Reservation;
}

/** Junta as fontes como o Hub faz (painel, telão, fila, mapa). */
function stats(places: Place[], placeVisits: PlaceVisit[], legacyVisits: LegacyVisit[] = [], res: Reservation[] = []) {
  const pvDedup = dropMirroredPlaceVisits(placeVisits, legacyVisits);
  const legacyAs = convertLegacyVisits(legacyVisits, places);
  const today = [...pvDedup, ...legacyAs];
  const active = [...filterActiveVisits(pvDedup), ...legacyAs.filter((v) => v.status === 'visiting')];
  const activeRes = res.filter((r) => r.status === 'no_local');
  const out = enrichPlacesWithStats(places, today, active, activeRes, res);
  const by = (id: string) => out.find((p) => p.id === id)!;
  // Total oficial do território = lotação dos atrativos (decisão 12/12).
  const territoryNow = attractionTotals(out).now;
  return { by, territoryNow };
}

// ── A. Atrativo isolado ──────────────────────────────────────────────────────

describe('A1 · atrativo isolado (cachoeira, entrada e saída)', () => {
  const cach = place('cach', 'Cachoeira X', 'cachoeira', 25);

  it('agora = quem entrou e não saiu; hoje = todos que chegaram', () => {
    const { by } = stats([cach], [pv('cach', 6, 'visiting'), pv('cach', 4, 'exited')]);
    assert.equal(by('cach').currentOccupancy, 6);
    assert.equal(by('cach').todayPax, 10);
  });

  it('conservação: entradas − saídas = presentes', () => {
    const visits = [pv('cach', 3, 'visiting'), pv('cach', 5, 'exited'), pv('cach', 2, 'visiting')];
    const { by } = stats([cach], visits);
    const entered = visits.reduce((s, v) => s + v.pax_qty, 0);
    const left = visits.filter((v) => v.status === 'exited').reduce((s, v) => s + v.pax_qty, 0);
    assert.equal(by('cach').currentOccupancy, entered - left);
  });
});

// ── B. Fervedouro com ciclo e fila ───────────────────────────────────────────

describe('B1 · fervedouro: fila → água → concluído', () => {
  const ferv = place('ferv', 'Fervedouro Y', 'fervedouro', 10);

  it('fila não ocupa o recurso; água ocupa; concluído só conta no dia', () => {
    const { by } = stats([ferv], [], [
      legacy('g1', 'Fervedouro Y', 4, 'fila'),
      legacy('g2', 'Fervedouro Y', 4, 'agua'),
      legacy('g3', 'Fervedouro Y', 2, 'concluido'),
    ]);
    assert.equal(by('ferv').currentOccupancy, 4);
    assert.equal(by('ferv').todayPax, 10);
  });

  it('espelho em place_visits do mesmo grupo não dobra a água (12/12, G-004)', () => {
    const { by } = stats([ferv], [pv('ferv', 4, 'visiting', 'g2')], [legacy('g2', 'Fervedouro Y', 4, 'agua')]);
    assert.equal(by('ferv').currentOccupancy, 4);
    assert.equal(by('ferv').todayPax, 4);
  });

  it('grupo retirado da fila (removido) não é visitante', () => {
    const removed = { ...legacy('g9', 'Fervedouro Y', 3, 'fila'), status: 'removido' as LegacyVisit['status'] };
    const { by } = stats([ferv], [], [removed]);
    assert.equal(by('ferv').todayPax, 0);
  });
});

// ── C. Hospedagem ────────────────────────────────────────────────────────────

describe('C1 · pousada', () => {
  const pous = place('pous', 'Pousada Z', 'pousada', 20);

  it('hóspede no local ocupa; reserva cancelada não conta', () => {
    const { by } = stats([pous], [], [], [reservation('pous', 3, 'no_local'), reservation('pous', 5, 'cancelada')]);
    assert.equal(by('pous').currentOccupancy, 3);
    assert.equal(by('pous').todayPax, 3);
  });
});

// ── D. Mesmo lugar, segmentos de donos diferentes (decisão 12/12) ──────────
// Fervedouro, pousada e restaurante no mesmo lugar são segmentos
// independentes; o indicador oficial é a lotação do ATRATIVO.

describe('D · fervedouro com pousada e restaurante no mesmo lugar', () => {
  const pous = place('pous', 'Pousada Bela', 'pousada', 30);
  const ferv = place('ferv', 'Fervedouro Bela', 'fervedouro', 10);
  const rest = place('rest', 'Restaurante Bela', 'restaurante', 40);

  it('hóspede que está na água conta 1 vez no total (pousada é segmento à parte)', () => {
    const { territoryNow, by } = stats(
      [pous, ferv],
      [],
      [legacy('h1', 'Fervedouro Bela', 2, 'agua')],
      [reservation('pous', 2, 'no_local')],
    );
    assert.equal(territoryNow, 2);
    assert.equal(by('pous').currentOccupancy, 2); // ocupação própria da pousada segue visível
  });

  it('restaurante cheio não entra na lotação dos atrativos', () => {
    const { territoryNow } = stats([rest, ferv], [pv('rest', 30, 'visiting')], [legacy('a1', 'Fervedouro Bela', 4, 'agua')]);
    assert.equal(territoryNow, 4);
  });

  it('portaria registra e a água marca a entrada no MESMO grupo: 1 contagem', () => {
    // Tablet da portaria cria G-012 em fila; o da água o localiza pelo número
    // e o move para a água — é o mesmo registro, sincronizado entre tablets.
    const naPortaria = legacy('g12', 'Fervedouro Bela', 6, 'fila');
    const naAgua = { ...naPortaria, status: 'agua' as LegacyVisit['status'], tablet_id: 'TAB-AGUA' };
    assert.equal(stats([ferv], [], [naPortaria]).by('ferv').todayPax, 6);
    const depois = stats([ferv], [], [naAgua]).by('ferv');
    assert.equal(depois.currentOccupancy, 6);
    assert.equal(depois.todayPax, 6);
  });

  it(
    'G7 · grupo dividido (2 na água, 4 esperando) mantém 6 pessoas no local',
    { todo: 'G7: aguarda decisão — a lotação do fervedouro inclui quem está na fila do local?' },
    () => {
      const { by } = stats(
        [ferv],
        [],
        [legacy('g20a', 'Fervedouro Bela', 2, 'agua', 'g20'), legacy('g20b', 'Fervedouro Bela', 4, 'fila', 'g20')],
      );
      assert.equal(by('ferv').currentOccupancy, 6);
    },
  );
});

// ── E. Reentrada no mesmo dia ────────────────────────────────────────────────

describe('E · reentrada', () => {
  const cach = place('cach', 'Cachoeira X', 'cachoeira', 25);

  it(
    'G4 · grupo que sai para almoçar e volta: 1 visitante único, 2 usos do recurso',
    { todo: 'G4: não há id de grupo persistente nem distinção visitantes únicos × usos' },
    () => {
      const first = { ...pv('cach', 5, 'exited'), group_name: 'G-010' };
      const again = { ...pv('cach', 5, 'visiting'), group_name: 'G-010' };
      const { by } = stats([cach], [first, again]);
      // Pressão no recurso (usos) pode ser 10; visitantes únicos do dia devem ser 5.
      assert.equal(by('cach').todayPax, 5);
    },
  );
});
