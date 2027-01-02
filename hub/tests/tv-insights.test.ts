import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  hourlyCompare,
  rankWithThreshold,
  summarizeOrigins,
  summarizePressure,
  totalsBy,
  type ArrivalRecord,
  type PressurePlace,
} from '../src/lib/tv-insights';

// 2026-12-12 10:30 BRT = 13:30 UTC
const NOW = Date.UTC(2026, 11, 12, 13, 30);
const H = 3_600_000;

describe('summarizeOrigins — grupos mistos contados por pessoa', () => {
  const arrivals: ArrivalRecord[] = [
    {
      placeId: 'a',
      pax: 10,
      arrivalMs: NOW,
      origins: [
        { kind: 'municipio', code: '1721000', label: 'Palmas – TO', pax: 7 },
        { kind: 'pais', code: 'JP', label: 'Japão', pax: 3 },
      ],
    },
    { placeId: 'a', pax: 6, arrivalMs: NOW, origins: [{ kind: 'uf', code: 'SP', label: 'São Paulo (estado)', pax: 6 }] },
    { placeId: 'b', pax: 4, arrivalMs: NOW, origins: null },
    { placeId: 'b', pax: 2, arrivalMs: NOW, origins: [{ kind: 'municipio', code: '5300108', label: 'Brasília – DF', pax: 2 }] },
  ];
  const s = summarizeOrigins(arrivals, { minPax: 5 });

  it('totais Brasil, exterior, Tocantins e não informado', () => {
    assert.equal(s.informed, 18);
    assert.equal(s.notInformed, 4);
    assert.equal(s.brasil, 15);
    assert.equal(s.exterior, 3);
    assert.equal(s.tocantins, 7);
  });

  it('abaixo do limiar vai para "Outras" (nunca expõe cidade com poucos visitantes)', () => {
    assert.deepEqual(s.cidades, [
      { label: 'Palmas – TO', pax: 7 },
      { label: 'Outras cidades', pax: 2 },
    ]);
    assert.deepEqual(s.paises, [{ label: 'Outros países', pax: 3 }]);
    assert.deepEqual(s.ufs, [
      { label: 'Tocantins', pax: 7 },
      { label: 'São Paulo', pax: 6 },
      { label: 'Outros estados', pax: 2 },
    ]);
  });

  it('limita o ranking ao topo e soma o resto em "Outras"', () => {
    const m = new Map([['A', 9], ['B', 8], ['C', 7]]);
    assert.deepEqual(rankWithThreshold(m, 1, 2), [
      { label: 'A', pax: 9 },
      { label: 'B', pax: 8 },
      { label: 'Outras', pax: 7 },
    ]);
  });
});

describe('hourlyCompare — hora em BRT, hoje × ontem × semana passada', () => {
  const c = hourlyCompare(
    [
      { placeId: 'a', pax: 5, arrivalMs: NOW },
      { placeId: 'a', pax: 2, arrivalMs: NOW - 2 * H },
      { placeId: 'a', pax: 4, arrivalMs: NOW - 24 * H },
      { placeId: 'a', pax: 3, arrivalMs: NOW - 7 * 24 * H },
      { placeId: 'a', pax: 99, arrivalMs: NOW - 3 * 24 * H },
    ],
    NOW,
  );
  it('separa os dias e acha o pico', () => {
    assert.equal(c.today[10], 5);
    assert.equal(c.today[8], 2);
    assert.equal(c.todayTotal, 7);
    assert.equal(c.yesterdayTotal, 4);
    assert.equal(c.lastWeekTotal, 3);
    assert.equal(c.peakHour, 10);
  });
  it('sem chegadas hoje: pico nulo', () => {
    assert.equal(hourlyCompare([], NOW).peakHour, null);
  });
});

describe('summarizePressure', () => {
  const base: PressurePlace = {
    id: '', name: '', type: 'fervedouro', capacity_total: 10, todayPax: 0, dailyTurnover: 0,
    dailyQuotaRatio: null, capacityDaily: null, avgDurationMinutes: null, currentOccupancy: 0,
  };
  const places: PressurePlace[] = [
    { ...base, id: '1', name: 'A', todayPax: 30, dailyTurnover: 3, currentOccupancy: 9, avgDurationMinutes: 20 },
    { ...base, id: '2', name: 'B', todayPax: 10, dailyTurnover: 1, currentOccupancy: 2, avgDurationMinutes: 40, capacityDaily: 50, dailyQuotaRatio: 0.2 },
    { ...base, id: '3', name: 'C', todayPax: 0, dailyTurnover: 0, currentOccupancy: 0 },
  ];
  const s = summarizePressure(places);
  it('mais pressionados por giro, folga pela ocupação agora', () => {
    assert.deepEqual(s.pressed.map((p) => p.id), ['1', '2']);
    assert.deepEqual(s.relaxed.map((p) => p.id), ['3']);
    assert.deepEqual(s.quotas.map((p) => p.id), ['2']);
    assert.equal(s.avgStayMin, 30);
    assert.equal(s.totalToday, 40);
  });
});

describe('summarizePressure · folga só com medição', () => {
  it('sem registro recente não vira "vagas livres"', () => {
    const base: PressurePlace = {
      id: 'x', name: 'X', type: 'fervedouro', capacity_total: 50, todayPax: 0, dailyTurnover: 0,
      dailyQuotaRatio: null, capacityDaily: null, avgDurationMinutes: null, currentOccupancy: 0,
    };
    const s = summarizePressure([
      { ...base, id: 'sem-registro', measured: false },
      { ...base, id: 'livre', capacity_total: 10, measured: true },
    ]);
    assert.deepEqual(s.relaxed.map((p) => p.id), ['livre']);
  });
});

describe('summarizePressure · permanência média (#206)', () => {
  const base: PressurePlace = {
    id: '', name: '', type: 'fervedouro', capacity_total: 10, todayPax: 5, dailyTurnover: 0.5,
    dailyQuotaRatio: null, capacityDaily: null, avgDurationMinutes: null, currentOccupancy: 0,
  };
  it('pondera pelo nº de permanências medidas', () => {
    const s = summarizePressure([
      { ...base, id: 'a', avgDurationMinutes: 20, avgDurationSamples: 3 },
      { ...base, id: 'b', type: 'cachoeira', avgDurationMinutes: 40, avgDurationSamples: 1 },
    ]);
    assert.equal(s.avgStayMin, 25);
  });
  it('pousada e restaurante não entram na média dos atrativos', () => {
    const s = summarizePressure([
      { ...base, id: 'a', avgDurationMinutes: 20, avgDurationSamples: 2 },
      { ...base, id: 'p', type: 'pousada', avgDurationMinutes: 900, avgDurationSamples: 5 },
    ]);
    assert.equal(s.avgStayMin, 20);
  });
});

describe('totalsBy', () => {
  it('soma agora e hoje por chave', () => {
    const r = totalsBy(
      [
        { k: 'x', n: 1, t: 5 },
        { k: 'y', n: 0, t: 9 },
        { k: 'x', n: 2, t: 1 },
      ],
      (i) => i.k,
      (i) => i.n,
      (i) => i.t,
    );
    assert.deepEqual(r, [
      { key: 'y', now: 0, today: 9, places: 1 },
      { key: 'x', now: 3, today: 6, places: 2 },
    ]);
  });
});
