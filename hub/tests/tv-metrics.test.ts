import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { Place, PlaceVisit, PlaceWithStats, Reservation } from '../src/lib/types';
import {
  convertLegacyVisits,
  enrichPlacesWithStats,
  filterActiveVisits,
  type LegacyVisit,
} from '../src/lib/places-service';
import {
  FERVEDOURO_CYCLE_MIN,
  FERVEDOURO_OVERSTAY_MIN,
  buildTvTerritorySnapshot,
  computeLastHourFlow,
  formatSignedFlow,
  resolveFervedouroCycle,
  resolveTvPlace,
  QUEUE_STALE_MIN,
} from '../src/lib/tv-metrics';
import { computeSituation, queueByPlace } from '../src/lib/public-attractions';

const NOW = new Date('2026-11-24T15:00:00.000Z').getTime(); // 12:00 BRT

function isoMinutesAgo(minutesAgo: number): string {
  return new Date(NOW - minutesAgo * 60_000).toISOString().replace('T', ' ');
}

function makePlace(overrides: Partial<Place> = {}): Place {
  return {
    id: overrides.id ?? 'plc_buritis',
    name: overrides.name ?? 'Fervedouro Buritis',
    type: overrides.type ?? 'fervedouro',
    latitude: overrides.latitude ?? -10.54,
    longitude: overrides.longitude ?? -46.42,
    capacity_total: overrides.capacity_total ?? 10,
    owner_name: overrides.owner_name ?? 'Operador Local',
    contact_phone: '',
    status: overrides.status ?? 'active',
    description: '',
    operating_hours: '08:00-17:00',
    created_at_v2: '2026-01-01 12:00:00.000Z',
    approved_at: '2026-01-02 12:00:00.000Z',
  };
}

describe('TV-1 · Métricas do modo TV Kiosk (fluxo 1h, fila, alertas, privacidade)', () => {
  it('calcula entradas, saídas e fluxo líquido dos últimos 60 minutos ignorando registros mais antigos e reservas canceladas', () => {
    const visits: PlaceVisit[] = [
      {
        id: 'v1',
        place_id: 'plc_buritis',
        pax_qty: 6,
        arrival_time: isoMinutesAgo(25),
        exit_time: null,
        status: 'visiting',
        tablet_id: 'tab-1',
        notes: null,
      },
      {
        id: 'v2',
        place_id: 'plc_buritis',
        pax_qty: 4,
        arrival_time: isoMinutesAgo(95), // fora da janela de 1h
        exit_time: isoMinutesAgo(10),    // saída dentro da janela de 1h
        status: 'exited',
        tablet_id: 'tab-1',
        notes: null,
      },
      {
        id: 'v3',
        place_id: 'plc_buritis',
        pax_qty: 3,
        arrival_time: isoMinutesAgo(150),
        exit_time: isoMinutesAgo(80), // saída fora da janela
        status: 'exited',
        tablet_id: 'tab-1',
        notes: null,
      },
    ];

    const reservations: Reservation[] = [
      {
        id: 'r1',
        place_id: 'plc_buritis',
        pax_qty: 2,
        guest_name: 'Maria Silva',
        contact_phone: null,
        scheduled_time: isoMinutesAgo(30),
        arrival_time: isoMinutesAgo(15),
        exit_time: null,
        status: 'no_local',
        notes: null,
        tablet_id: null,
        is_estimated: false,
      },
      {
        id: 'r_cancel',
        place_id: 'plc_buritis',
        pax_qty: 9,
        guest_name: 'Cancelado',
        contact_phone: null,
        scheduled_time: isoMinutesAgo(10),
        arrival_time: isoMinutesAgo(10),
        exit_time: null,
        status: 'cancelada',
        notes: null,
        tablet_id: null,
        is_estimated: false,
      },
    ];

    const flow = computeLastHourFlow('plc_buritis', visits, reservations, NOW);
    assert.equal(flow.entriesLastHour, 8); // 6 + 2
    assert.equal(flow.exitsLastHour, 4);   // v2
    assert.equal(flow.netFlowLastHour, 4); // +4
    assert.equal(formatSignedFlow(flow.netFlowLastHour), '+4');
    assert.equal(formatSignedFlow(-3), '-3');
    assert.equal(formatSignedFlow(0), '0');
  });

  it('constrói snapshot territorial com fila, dentro, overstay e zero PII (códigos G-###)', () => {
    const places: Place[] = [
      makePlace({ id: 'plc_buritis', name: 'Fervedouro Buritis', type: 'fervedouro', capacity_total: 10 }),
      makePlace({ id: 'plc_macaubas', name: 'Fervedouro Macaúbas', type: 'fervedouro', capacity_total: 10 }),
    ];

    const legacy: LegacyVisit[] = [
      {
        id: 'l_water_1',
        group_id: 'grp_01',
        atrativo: 'Fervedouro Buritis',
        tablet_id: 'tab-1',
        pax_qty: 10,
        status: 'agua',
        arrival_time: isoMinutesAgo(40),
        entry_time: isoMinutesAgo(34), // > 30 min -> overstay crítico
        exit_time: null,
        capacity_limit: 10,
        group_name: 'Familia Oliveira', // PII deve virar G-###
      },
      {
        id: 'l_queue_1',
        group_id: 'grp_02',
        atrativo: 'Fervedouro Buritis',
        tablet_id: 'tab-1',
        pax_qty: 5,
        status: 'fila',
        arrival_time: isoMinutesAgo(24), // espera >= 20 min -> warn
        entry_time: null,
        exit_time: null,
        capacity_limit: 10,
        group_name: 'Joao Santos', // PII deve virar G-###
      },
      {
        id: 'l_ok_1',
        group_id: 'grp_03',
        atrativo: 'Fervedouro Macaúbas',
        tablet_id: 'tab-2',
        pax_qty: 3,
        status: 'agua',
        arrival_time: isoMinutesAgo(15),
        entry_time: isoMinutesAgo(12), // 12 min -> faltam 8 min
        exit_time: null,
        capacity_limit: 10,
        group_name: 'G-042',
      },
    ];

    const converted = convertLegacyVisits(legacy, places);
    const active = filterActiveVisits(converted);
    const stats: PlaceWithStats[] = enrichPlacesWithStats(places, converted, active);

    const snapshot = buildTvTerritorySnapshot(stats, converted, active, [], [], legacy, NOW);

    assert.equal(snapshot.totalOccupancy, 13);
    assert.equal(snapshot.totalCapacity, 20);
    assert.equal(snapshot.occupancyPct, 65);
    assert.equal(snapshot.totalQueuePax, 5);
    assert.equal(snapshot.totalQueueGroups, 1);
    assert.equal(snapshot.criticalCount, 1);
    assert.equal(snapshot.okCount, 1);

    // Crítico vem primeiro na ordenação
    assert.equal(snapshot.places[0].place.id, 'plc_buritis');
    const buritis = snapshot.places[0];
    assert.equal(buritis.insidePax, 10);
    assert.equal(buritis.queuePax, 5);
    assert.equal(buritis.longestStayMin, 34);
    assert.equal(buritis.overstayGroupsCount, 1);
    assert.match(buritis.nextCycleCue ?? '', /troca imediata/i);

    // Garante que nenhum nome pessoal vaze nos grupos exibidos no telão —
    // rótulos livres viram identificador público P-... (HMAC + salt diário, PRIV-01)
    assert.match(buritis.insideGroups[0].code, /^P-[0-9a-f]{10}$/);
    assert.match(buritis.queueGroups[0].code, /^P-[0-9a-f]{10}$/);
    assert.notEqual(buritis.insideGroups[0].code, 'Familia Oliveira');
    assert.notEqual(buritis.queueGroups[0].code, 'Joao Santos');

    // Alertas críticos presentes (lotação + overstay + espera fila)
    const alertIds = buritis.alerts.map((a) => a.id);
    assert.ok(alertIds.includes('instant-capacity-full'));
    assert.ok(alertIds.includes('fervedouro-overstay-critical'));
    assert.ok(alertIds.includes('queue-wait-warn'));

    // Fervedouro Macaúbas (ok) mantém G-042 e calcula próxima troca em 8 min
    const macaubas = snapshot.places[1];
    assert.equal(macaubas.insideGroups[0].code, 'G-042');
    assert.match(macaubas.nextCycleCue ?? '', /8 min/);
    assert.equal(macaubas.alerts[0].severity, 'ok');
  });

  it('resolve ?place=<id> por id exato, case-insensitive ou slug do nome, e retorna null para inválido', () => {
    const places: Place[] = [
      makePlace({ id: 'plc_Formiga_01', name: 'Cachoeira do Formiga', type: 'cachoeira', capacity_total: 25 }),
    ];
    const stats = enrichPlacesWithStats(places, [], []);
    const snapshot = buildTvTerritorySnapshot(stats, [], [], [], [], [], NOW);

    assert.equal(resolveTvPlace(snapshot.places, 'plc_Formiga_01')?.place.id, 'plc_Formiga_01');
    assert.equal(resolveTvPlace(snapshot.places, 'plc_formiga_01')?.place.id, 'plc_Formiga_01');
    assert.equal(resolveTvPlace(snapshot.places, 'cachoeira-do-formiga')?.place.id, 'plc_Formiga_01');
    assert.equal(resolveTvPlace(snapshot.places, 'inexistente'), null);
    assert.equal(resolveTvPlace(snapshot.places, ''), null);
    assert.equal(resolveTvPlace(snapshot.places, null), null);
  });

  it('grupo esquecido na fila não vira "espera de 556 min": sai da espera e vira alerta', () => {
    const places: Place[] = [makePlace({ id: 'plc_encanto', name: 'Fervedouro do Encanto', capacity_total: 10 })];
    const q = (id: string, min: number, pax: number): PlaceVisit => ({
      id, place_id: 'plc_encanto', pax_qty: pax, arrival_time: isoMinutesAgo(min), exit_time: null,
      status: 'queued', tablet_id: 'tab-1', notes: '', group_name: id,
    } as PlaceVisit);
    const visits = [q('G-001', 556, 8), q('G-002', 12, 3)];
    const stats = enrichPlacesWithStats(places, visits, []);
    const [encanto] = buildTvTerritorySnapshot(stats, visits, [], [], [], [], NOW).places;
    assert.equal(encanto.maxQueueWaitMin, 12);
    assert.equal(encanto.queuePax, 3);
    assert.equal(encanto.queueGroupsCount, 1);
    assert.equal(encanto.staleQueueGroupsCount, 1);
    assert.ok(encanto.alerts.some((a) => a.id === 'queue-stale'));
    assert.ok(QUEUE_STALE_MIN < 556);
  });

  it('situação do telão = situação da página pública (W05/W06)', () => {
    const places: Place[] = [
      makePlace({ id: 'plc_ceica', name: 'Fervedouro do Ceiça', capacity_total: 10 }),
      makePlace({ id: 'plc_jalapinha', name: 'Cachoeira da Jalapinha', type: 'cachoeira', capacity_total: 25 }),
      makePlace({ id: 'plc_manha', name: 'Cachoeira da Manhã', type: 'cachoeira', capacity_total: 25 }),
    ];
    const v = (id: string, place: string, status: PlaceVisit['status'], min: number, exitMin: number | null = null) => ({
      id, place_id: place, pax_qty: 4, arrival_time: isoMinutesAgo(min),
      exit_time: exitMin === null ? null : isoMinutesAgo(exitMin),
      status, tablet_id: 'tab-1', notes: '', group_name: id,
    } as PlaceVisit);
    // Ceiça: 4 na água (40%) + 1 grupo na fila; Jalapinha: nada hoje;
    // Manhã: um grupo saiu às 9h (3 h atrás) e ninguém depois.
    const visits = [v('a', 'plc_ceica', 'visiting', 10), v('b', 'plc_ceica', 'queued', 5), v('c', 'plc_manha', 'exited', 240, 180)];
    const active = filterActiveVisits(visits);
    const stats = enrichPlacesWithStats(places, visits, active);
    const snap = buildTvTerritorySnapshot(stats, visits, active, [], [], [], NOW);
    const byId = new Map(snap.places.map((p) => [p.place.id, p]));
    const queues = queueByPlace(visits);
    for (const p of stats) {
      const page = computeSituation(p, queues.get(p.id), {
        lastMs: Math.max(...visits.filter((x) => x.place_id === p.id)
          .flatMap((x) => [x.arrival_time, x.exit_time]).filter(Boolean)
          .map((t) => new Date(String(t).replace(' ', 'T')).getTime()), -Infinity) || undefined,
        nowMs: NOW,
      });
      assert.equal(byId.get(p.id)?.situation.level, page.level, p.name);
    }
    assert.equal(byId.get('plc_ceica')?.situation.level, 'movimentado');
    assert.equal(byId.get('plc_jalapinha')?.situation.level, 'sem_registro');
    assert.equal(byId.get('plc_manha')?.situation.level, 'sem_registro');
  });

  it('resolveFervedouroCycle usa mediana dos últimos ciclos (≥3 válidos) e cai no fallback abaixo disso', () => {
    const visit = (startAgo: number, endAgo: number): PlaceVisit => ({
      id: `v_${startAgo}_${endAgo}`,
      place_id: 'plc_buritis',
      pax_qty: 4,
      arrival_time: isoMinutesAgo(startAgo + 10),
      entry_time: isoMinutesAgo(startAgo),
      exit_time: isoMinutesAgo(endAgo),
      status: 'exited',
      tablet_id: 'tab-1',
      notes: null,
    });

    // < 3 amostras válidas (1 minuto é ignorado como teste) -> fallback 20 / 30
    const few = resolveFervedouroCycle([visit(15, 14), visit(40, 25), visit(80, 65)]);
    assert.equal(few.cycleMinutes, FERVEDOURO_CYCLE_MIN);
    assert.equal(few.overstayMinutes, FERVEDOURO_OVERSTAY_MIN);
    assert.equal(few.fromFallback, true);

    // 4 ciclos válidos [14, 15, 15, 16] -> mediana 15 min, tolerância max(25, 23) = 25 min
    const measured = resolveFervedouroCycle([
      visit(120, 106),
      visit(95, 80),
      visit(70, 54),
      visit(45, 30),
    ]);
    assert.equal(measured.cycleMinutes, 15);
    assert.equal(measured.overstayMinutes, 25);
    assert.equal(measured.fromFallback, false);
    assert.equal(measured.samples, 4);

    // No snapshot, grupo com 18 min na água já dispara alerta sobre o ciclo medido de 15 min
    const ferv = makePlace({ id: 'plc_buritis', type: 'fervedouro', capacity_total: 10 });
    const todayVisits: PlaceVisit[] = [
      visit(120, 106),
      visit(95, 80),
      visit(70, 54),
      visit(45, 30),
      {
        id: 'active_18',
        place_id: 'plc_buritis',
        pax_qty: 4,
        arrival_time: isoMinutesAgo(25),
        entry_time: isoMinutesAgo(18),
        exit_time: null,
        status: 'visiting',
        tablet_id: 'tab-1',
        notes: null,
        group_name: 'G-010',
      },
    ];
    const active = filterActiveVisits(todayVisits);
    const stats = enrichPlacesWithStats([ferv], todayVisits, active);
    const [summary] = buildTvTerritorySnapshot(stats, todayVisits, active, [], [], [], NOW).places;
    assert.equal(summary.cycleMinutes, 15);
    assert.equal(summary.cycleFromFallback, false);
    assert.equal(summary.overstayGroupsCount, 1);
    assert.ok(summary.alerts.some((a) => a.id === 'fervedouro-overstay-warn' && a.title.includes('15 min')));
  });
});
