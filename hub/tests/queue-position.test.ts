import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CYCLE_FALLBACK_MINUTES,
  CYCLE_SAMPLE_SIZE,
  computeQueuePosition,
  cycleDurationMinutes,
  estimateRange,
  isValidQueueToken,
  movingMedian,
  normalizeGroupCode,
  resolveQueuePosition,
  type QueueDataSource,
  type QueueVisitRecord,
} from '../src/lib/queue-position';

/**
 * QUEUE-01 — teste de lookup por código (`G-###` + atrativo) exigido pelo
 * aceite da spec `docs/contracts/queue-notification.md`, mais cobertura das
 * regras puras: token opaco, posição por grupo distinto, mediana móvel e
 * faixa de estimativa sem precisão falsa.
 */

function rec(partial: Partial<QueueVisitRecord>): QueueVisitRecord {
  return {
    id: partial.id ?? 'v_1',
    group_id: partial.group_id ?? 'grp_1',
    atrativo: partial.atrativo ?? 'Fervedouro do Ceiça',
    pax_qty: partial.pax_qty ?? 2,
    status: partial.status ?? 'fila',
    arrival_time: partial.arrival_time ?? '2026-11-26 14:00:00.000Z',
    entry_time: partial.entry_time ?? null,
    exit_time: partial.exit_time ?? null,
    group_name: partial.group_name ?? null,
    queue_token: partial.queue_token ?? null,
  };
}

describe('QUEUE-01 · validação de entrada pública', () => {
  it('aceita apenas tokens opacos `^[a-z0-9]{20,40}$`', () => {
    assert.equal(isValidQueueToken('a'.repeat(20)), true);
    assert.equal(isValidQueueToken('b7'.repeat(12)), true);
    assert.equal(isValidQueueToken('G-042'), false);
    assert.equal(isValidQueueToken('a'.repeat(19)), false);
    assert.equal(isValidQueueToken('a'.repeat(41)), false);
    assert.equal(isValidQueueToken('UPPERCASE0123456789012'), false);
    assert.equal(isValidQueueToken('" OR 1=1 --'), false);
    assert.equal(isValidQueueToken(null), false);
  });

  it('normalizeGroupCode aceita G-### e dígitos soltos do formulário', () => {
    assert.equal(normalizeGroupCode(' g-042 '), 'G-042');
    assert.equal(normalizeGroupCode('42'), 'G-042');
    assert.equal(normalizeGroupCode('7'), 'G-007');
    assert.equal(normalizeGroupCode('família veredas'), null);
    assert.equal(normalizeGroupCode(''), null);
    assert.equal(normalizeGroupCode(null), null);
  });
});

describe('QUEUE-01 · posição por grupo distinto', () => {
  it('posição = 1 + grupos distintos à frente; fragmentos não duplicam', () => {
    const day = [
      // grupo A: parte na fila (remainder) + fragmento já na água
      rec({ id: 'a1', group_id: 'A', status: 'fila', pax_qty: 3, arrival_time: '2026-11-26 14:00:00.000Z' }),
      rec({ id: 'a2', group_id: 'A', status: 'agua', pax_qty: 2, arrival_time: '2026-11-26 14:00:00.000Z', entry_time: '2026-11-26 14:10:00.000Z' }),
      rec({ id: 'b1', group_id: 'B', status: 'fila', pax_qty: 4, arrival_time: '2026-11-26 14:05:00.000Z' }),
      rec({ id: 'c1', group_id: 'C', status: 'fila', pax_qty: 2, arrival_time: '2026-11-26 14:10:00.000Z' }),
    ];
    assert.deepEqual(computeQueuePosition(day, 'A'), {
      status: 'queued', position: 1, groupsAhead: 0, paxAhead: 0,
    });
    assert.deepEqual(computeQueuePosition(day, 'C'), {
      status: 'queued', position: 3, groupsAhead: 2, paxAhead: 7,
    });
  });

  it('grupo sem registro `fila` mas com `agua` → visiting; só concluído → exited', () => {
    const day = [
      rec({ id: 'w1', group_id: 'W', status: 'agua', entry_time: '2026-11-26 14:30:00.000Z' }),
      rec({ id: 'x1', group_id: 'X', status: 'concluido', exit_time: '2026-11-26 15:00:00.000Z' }),
      rec({ id: 'q1', group_id: 'Q', status: 'fila' }),
    ];
    assert.equal(computeQueuePosition(day, 'W').status, 'visiting');
    assert.equal(computeQueuePosition(day, 'X').status, 'exited');
    assert.equal(computeQueuePosition(day, 'Q').position, 1);
  });
});

describe('QUEUE-01 · mediana móvel do ciclo e faixa de estimativa', () => {
  it('movingMedian usa mediana para par/ímpar e fallback sem amostra', () => {
    assert.equal(movingMedian([10, 20, 30], 21), 20);
    assert.equal(movingMedian([10, 20, 30, 40], 21), 25);
    assert.equal(movingMedian([], 21), 21);
    assert.equal(movingMedian([NaN, -5], 21), 21);
  });

  it('cycleDurationMinutes rejeita par inválido e mede minutos', () => {
    assert.equal(cycleDurationMinutes({ entry_time: null, exit_time: 'x' }), null);
    assert.equal(
      cycleDurationMinutes({
        entry_time: '2026-11-26 14:00:00.000Z',
        exit_time: '2026-11-26 14:21:00.000Z',
      }),
      21,
    );
    assert.equal(
      cycleDurationMinutes({
        entry_time: '2026-11-26 15:00:00.000Z',
        exit_time: '2026-11-26 14:00:00.000Z',
      }),
      null,
    );
  });

  it('estimateRange nunca devolve precisão falsa (múltiplos de 5 min)', () => {
    const r = estimateRange(2, 21); // base 42 → faixa ~35–55
    assert.equal(r.min % 5, 0);
    assert.equal(r.max % 5, 0);
    assert.equal(r.min, 35);
    assert.equal(r.max, 55);
    const next = estimateRange(0, 21);
    assert.equal(next.min, 0);
    assert.equal(next.max, 10);
  });
});

// ── Lookup por código (aceite) — resolveQueuePosition com fonte sintética ───

function fakeSource(visits: QueueVisitRecord[], cycles: QueueVisitRecord[] = []): QueueDataSource {
  return {
    async fetchDayVisits(atrativo) {
      return visits.filter(
        (v) => v.atrativo.toLowerCase().includes(atrativo.toLowerCase()),
      );
    },
    async findByToken(token) {
      return visits.find((v) => v.queue_token === token) ?? null;
    },
    async fetchRecentCycles() {
      return cycles;
    },
    async fetchTodayEvents() {
      return [];
    },
  };
}

describe('EVT-1 · programação do dia na página da fila', () => {
  it('view expõe todayEvents sanitizados da fonte e vazio por padrão', async () => {
    const visits = [
      rec({ id: 'g1', group_id: 'grpA', status: 'fila', group_name: 'G-001', arrival_time: '2026-11-26 14:00:00.000Z' }),
    ];
    const src = fakeSource(visits);
    src.fetchTodayEvents = async () => [
      { title: 'Churrasco de hoje', kind: 'refeicao', timeLabel: '12h–14h' },
    ];
    const view = await resolveQueuePosition(
      { code: 'G-001', place: 'Fervedouro' },
      src,
    );
    assert.equal(view.todayEvents.length, 1);
    assert.equal(view.todayEvents[0].title, 'Churrasco de hoje');
    // sanitização: a projeção pública não carrega ids internos
    assert.deepEqual(Object.keys(view.todayEvents[0]).sort(), ['kind', 'timeLabel', 'title']);

    const empty = await resolveQueuePosition({ code: 'G-001', place: 'Fervedouro' }, fakeSource(visits));
    assert.deepEqual(empty.todayEvents, []);
  });
});

describe('QUEUE-01 · lookup por código G-### (aceite)', () => {
  const visits = [
    rec({ id: 'g1', group_id: 'grpA', status: 'fila', group_name: 'G-001', arrival_time: '2026-11-26 14:00:00.000Z' }),
    rec({ id: 'g2', group_id: 'grpB', status: 'fila', group_name: 'G-002', pax_qty: 3, arrival_time: '2026-11-26 14:05:00.000Z' }),
    rec({ id: 'g3', group_id: 'grpC', status: 'fila', group_name: 'G-003', arrival_time: '2026-11-26 14:10:00.000Z' }),
  ];

  it('encontra a posição real por código + atrativo, sem PII de terceiros', async () => {
    const view = await resolveQueuePosition(
      { code: 'g-003', place: 'Fervedouro do Ceiça' },
      fakeSource(visits),
    );
    assert.equal(view.status, 'queued');
    assert.equal(view.position, 3);
    assert.equal(view.groupsAhead, 2);
    assert.equal(view.paxAhead, 5);
    assert.equal(view.code, 'G-003');
    assert.equal(view.cycleMinutes, CYCLE_FALLBACK_MINUTES);
    assert.equal(view.cycleFromFallback, true);
    assert.ok(view.estimateMinMinutes! > 0 && view.estimateMaxMinutes! > view.estimateMinMinutes!);
    // Sanitização: a resposta não carrega identificadores internos.
    const leaked = JSON.stringify(view);
    assert.equal(leaked.includes('tablet'), false);
    assert.equal(leaked.includes('grpB'), false);
  });

  it('não encontra código de outro atrativo nem rótulo livre', async () => {
    const src = fakeSource(visits);
    const outro = await resolveQueuePosition(
      { code: 'G-003', place: 'Cachoeira da Velha' },
      src,
    );
    assert.equal(outro.status, 'not_found');
    const livre = await resolveQueuePosition(
      { code: 'Família Veredas', place: 'Fervedouro do Ceiça' },
      src,
    );
    assert.equal(livre.status, 'not_found');
  });

  it('lookup por token retorna token e posição do dono do QR', async () => {
    const token = 'qtok'.padEnd(24, 'x'); // 24 chars [a-z0-9]
    const withToken = [
      ...visits,
      rec({ id: 'g4', group_id: 'grpD', status: 'fila', group_name: 'G-004', queue_token: token, arrival_time: '2026-11-26 14:15:00.000Z' }),
    ];
    const view = await resolveQueuePosition({ token }, fakeSource(withToken));
    assert.equal(view.status, 'queued');
    assert.equal(view.position, 4);
    assert.equal(view.token, token);
    assert.equal(view.code, 'G-004');
  });

  it('mediana móvel substitui o fallback quando há N ciclos', async () => {
    const cycles = Array.from({ length: CYCLE_SAMPLE_SIZE }, (_, i) =>
      rec({
        id: `c${i}`,
        entry_time: `2026-11-26 10:0${i}:00.000Z`,
        exit_time: `2026-11-26 10:${20 + i}:00.000Z`, // 11–20 min
      }),
    );
    const view = await resolveQueuePosition(
      { code: 'G-001', place: 'Fervedouro do Ceiça' },
      fakeSource(visits, cycles),
    );
    assert.equal(view.cycleFromFallback, false);
    assert.notEqual(view.cycleMinutes, CYCLE_FALLBACK_MINUTES);
  });
});
