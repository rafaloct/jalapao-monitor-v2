import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CYCLE_FALLBACK_MINUTES,
  CYCLE_SAMPLE_SIZE,
  computeQueueMovement,
  computeQueuePosition,
  cycleDurationMinutes,
  estimateRange,
  isValidQueueToken,
  movingMedian,
  normalizeGroupCode,
  resolveQueuePosition,
  type QueueDataSource,
  type QueueVisitRecord,
  cycleFromSamples,
  measuredCycles,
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
    // O app gera até G-1000 no dia; o teclado do campo é numérico.
    assert.equal(normalizeGroupCode('1000'), 'G-1000');
    assert.equal(normalizeGroupCode('12345'), null);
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
      positionsAdvanced: 0,
    });
    assert.deepEqual(computeQueuePosition(day, 'C'), {
      status: 'queued', position: 3, groupsAhead: 2, paxAhead: 7,
      // C entrou por último e ninguém à frente saiu ainda → avanço 0 (honesto).
      positionsAdvanced: 0,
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

  it('grupo sem nenhum registro no dia → unknown, nunca "Concluído"', () => {
    const day = [rec({ id: 'q1', group_id: 'Q', status: 'fila' })];
    const p = computeQueuePosition(day, 'ONTEM');
    assert.equal(p.status, 'unknown');
    assert.equal(p.position, null);
    assert.equal(p.positionsAdvanced, null);
  });

  it('grupo só "removido" no dia também não vira Concluído', () => {
    const day = [rec({ id: 'r1', group_id: 'R', status: 'removido' })];
    assert.equal(computeQueuePosition(day, 'R').status, 'unknown');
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

describe('QUEUE-01 · movimento da fila (positionsAdvanced)', () => {
  // Cenário base: eu (T) entro na fila às 14:00 atrás de 5 grupos.
  // F1/F2/F3 entraram na água DEPOIS do meu join (a fila andou); F4/F5
  // continuam à minha frente.
  const filaAndou = [
    rec({ id: 'f1', group_id: 'F1', status: 'agua', arrival_time: '2026-11-26 13:00:00.000Z', entry_time: '2026-11-26 14:10:00.000Z' }),
    rec({ id: 'f2', group_id: 'F2', status: 'agua', arrival_time: '2026-11-26 13:10:00.000Z', entry_time: '2026-11-26 14:20:00.000Z' }),
    rec({ id: 'f3', group_id: 'F3', status: 'concluido', arrival_time: '2026-11-26 13:20:00.000Z', entry_time: '2026-11-26 14:30:00.000Z', exit_time: '2026-11-26 15:00:00.000Z' }),
    rec({ id: 'f4', group_id: 'F4', status: 'fila', arrival_time: '2026-11-26 13:30:00.000Z' }),
    rec({ id: 'f5', group_id: 'F5', status: 'fila', arrival_time: '2026-11-26 13:40:00.000Z' }),
    rec({ id: 't1', group_id: 'T', status: 'fila', arrival_time: '2026-11-26 14:00:00.000Z' }),
  ];

  it('(a) entrou atrás de 5 e está com 2 à frente → positionsAdvanced 3', () => {
    const pos = computeQueuePosition(filaAndou, 'T');
    assert.equal(pos.groupsAhead, 2);
    assert.equal(pos.positionsAdvanced, 3);
    // baseline exposto pela função pura: 5 grupos estavam na fila no join
    assert.deepEqual(computeQueueMovement(filaAndou, 'T'), {
      initialGroupsAhead: 5,
    });
  });

  it('(b) fila parada → positionsAdvanced 0 (não null, não negativo)', () => {
    const parada = [
      rec({ id: 'f1', group_id: 'F1', status: 'fila', arrival_time: '2026-11-26 13:00:00.000Z' }),
      rec({ id: 'f2', group_id: 'F2', status: 'fila', arrival_time: '2026-11-26 13:10:00.000Z' }),
      rec({ id: 't1', group_id: 'T', status: 'fila', arrival_time: '2026-11-26 14:00:00.000Z' }),
    ];
    const pos = computeQueuePosition(parada, 'T');
    assert.equal(pos.groupsAhead, 2);
    assert.equal(pos.positionsAdvanced, 0);
    assert.notEqual(pos.positionsAdvanced, null);
    assert.ok(pos.positionsAdvanced! >= 0);
  });

  it('(d) reentrada no mesmo dia ancora no primeiro arrival', () => {
    const reentrada = [
      // G1 estava à frente quando T entrou às 09:00; entrou na água às 09:30.
      rec({ id: 'g1', group_id: 'G1', status: 'agua', arrival_time: '2026-11-26 08:50:00.000Z', entry_time: '2026-11-26 09:30:00.000Z' }),
      // turno 1 de T: entrou 09:00, água 09:40, saiu 10:00
      rec({ id: 't1', group_id: 'T', status: 'concluido', arrival_time: '2026-11-26 09:00:00.000Z', entry_time: '2026-11-26 09:40:00.000Z', exit_time: '2026-11-26 10:00:00.000Z' }),
      // turno 2 de T: reentrada às 14:00 — o primeiro arrival manda
      rec({ id: 't2', group_id: 'T', status: 'fila', arrival_time: '2026-11-26 14:00:00.000Z' }),
    ];
    const pos = computeQueuePosition(reentrada, 'T');
    // Avanço medido desde as 09:00: G1 estava à frente e não está mais → 1.
    // (Se a âncora fosse a reentrada das 14:00, seria 0 — o teste discrimina.)
    assert.equal(pos.positionsAdvanced, 1);
  });

  it('grupo que saiu ANTES do join não infla o avanço (anti-inflação)', () => {
    const diaInteiro = [
      // Z entrou 08:00, água 08:20, saiu 08:50 — muito antes de T chegar.
      rec({ id: 'z1', group_id: 'Z', status: 'concluido', arrival_time: '2026-11-26 08:00:00.000Z', entry_time: '2026-11-26 08:20:00.000Z', exit_time: '2026-11-26 08:50:00.000Z' }),
      rec({ id: 't1', group_id: 'T', status: 'fila', arrival_time: '2026-11-26 14:00:00.000Z' }),
    ];
    const pos = computeQueuePosition(diaInteiro, 'T');
    // Z nunca ocupou posição à frente de T durante a espera dele → 0, não 1.
    assert.equal(pos.positionsAdvanced, 0);
    assert.deepEqual(computeQueueMovement(diaInteiro, 'T').initialGroupsAhead, 0);
  });

  it('visiting/exited calcula igualmente: avanço = quem estava à frente no join', () => {
    const dia = [
      rec({ id: 'f1', group_id: 'F1', status: 'agua', arrival_time: '2026-11-26 12:50:00.000Z', entry_time: '2026-11-26 13:20:00.000Z' }),
      rec({ id: 'f2', group_id: 'F2', status: 'fila', arrival_time: '2026-11-26 12:55:00.000Z' }),
      // V entrou 13:00 atrás de F1/F2 e já está na água.
      rec({ id: 'v1', group_id: 'V', status: 'agua', arrival_time: '2026-11-26 13:00:00.000Z', entry_time: '2026-11-26 13:30:00.000Z' }),
    ];
    const pos = computeQueuePosition(dia, 'V');
    assert.equal(pos.status, 'visiting');
    assert.equal(pos.positionsAdvanced, 2);
  });

  it('grupo sem registro no dia → positionsAdvanced null (ausência, não zero)', () => {
    const pos = computeQueuePosition(filaAndou, 'INEXISTENTE');
    assert.equal(pos.positionsAdvanced, null);
  });

  it('resolveQueuePosition propaga os campos de movimento para a view pública', async () => {
    const visits = filaAndou.map((v) =>
      v.group_id === 'T' ? { ...v, group_name: 'G-009' } : v,
    );
    const view = await resolveQueuePosition(
      { code: 'G-009', place: 'Fervedouro do Ceiça' },
      fakeSource(visits),
    );
    assert.equal(view.status, 'queued');
    assert.equal(view.positionsAdvanced, 3);
  });

  it('QR de ontem ainda "na fila" e sem registro hoje → unknown, não Concluído', async () => {
    const token = 'a'.repeat(24);
    const ontem = rec({ id: 'y1', group_id: 'Y', status: 'fila', queue_token: token, group_name: 'G-031' });
    const source = { ...fakeSource([]), async findByToken() { return ontem; } };
    // Dentro do teto de 24h (arrival 2026-11-26 14:00Z + 20h).
    const view = await resolveQueuePosition({ token }, source, new Date('2026-11-27T10:00:00Z'));
    assert.equal(view.status, 'unknown');
    assert.equal(view.estimateMinMinutes, null);
  });

  it('QR de ontem com registro concluído → exited (a conclusão está registrada)', async () => {
    const token = 'b'.repeat(24);
    const ontem = rec({ id: 'y2', group_id: 'Y2', status: 'concluido', queue_token: token, group_name: 'G-032' });
    const source = { ...fakeSource([]), async findByToken() { return ontem; } };
    assert.equal(
      (await resolveQueuePosition({ token }, source, new Date('2026-11-27T10:00:00Z'))).status,
      'exited',
    );
  });

  it('LGPD-9: token com mais de 24h não resolve, nem concluído', async () => {
    const token = 'c'.repeat(24);
    const velho = rec({ id: 'y3', group_id: 'Y3', status: 'concluido', queue_token: token, group_name: 'G-033' });
    const source = { ...fakeSource([]), async findByToken() { return velho; } };
    // arrival 2026-11-26 14:00Z; +24h exatas já vence o teto.
    assert.equal(
      (await resolveQueuePosition({ token }, source, new Date('2026-11-27T14:00:00Z'))).status,
      'not_found',
    );
    assert.equal(
      (await resolveQueuePosition({ token }, source, new Date('2026-12-19T14:00:00Z'))).status,
      'not_found',
    );
  });

  it('(c) not_found → positionsAdvanced null na view', async () => {
    const view = await resolveQueuePosition(
      { code: 'G-042', place: 'Fervedouro do Ceiça' },
      fakeSource(filaAndou),
    );
    assert.equal(view.status, 'not_found');
    assert.equal(view.positionsAdvanced, null);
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
    const view = await resolveQueuePosition(
      { token },
      fakeSource(withToken),
      new Date('2026-11-26T15:00:00Z'), // dentro do teto de 24h (LGPD-9)
    );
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
        // Ciclos de 25 min: mediana ≠ fallback unificado de 20 (#371).
        exit_time: `2026-11-26 10:${25 + i}:00.000Z`,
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

describe('QUEUE-01 · ciclo descarta registros implausíveis (teste em produção 12/12)', () => {
  it('ciclos de segundos (entrar/sair no mesmo toque) não viram a estimativa', () => {
    const r = cycleFromSamples([0.04, 0.05, 0.03, 22]);
    assert.equal(r.cycleMinutes, CYCLE_FALLBACK_MINUTES);
    assert.equal(r.fromFallback, true);
  });

  it('grupo esquecido aberto por horas também é descartado', () => {
    const r = cycleFromSamples([18, 20, 22, 600]);
    assert.equal(r.cycleMinutes, 20);
  });

  it('com 3+ ciclos plausíveis usa a mediana real', () => {
    assert.equal(cycleFromSamples([15, 25, 19]).cycleMinutes, 19);
  });
});

describe('ciclos estimados não entram na mediana da fila (#206)', () => {
  it('descarta encerramentos estimados e completa com ciclos medidos', () => {
    const recent = [
      { id: 'est1' },
      { id: 'r1' },
      { id: 'est2' },
      { id: 'r2' },
      { id: 'r3' },
      { id: 'r4' },
    ];
    const out = measuredCycles(recent, new Set(['est1', 'est2']), 3);
    assert.deepEqual(
      out.map((v) => v.id),
      ['r1', 'r2', 'r3'],
    );
  });

  it('só estimados → amostra vazia → fallback, não o ciclo configurado', () => {
    const out = measuredCycles([{ id: 'est1' }, { id: 'est2' }, { id: 'est3' }], new Set(['est1', 'est2', 'est3']), 10);
    assert.equal(out.length, 0);
    assert.equal(cycleFromSamples([]).fromFallback, true);
  });
});
