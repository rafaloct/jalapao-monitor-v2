import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDailyCoverageRows,
  buildResearchVisitRows,
  coverageToCsv,
  summarizeDayCoverage,
  visitsToCsv,
} from '../src/lib/research-export';
import type { DeviceStatusRecord } from '../src/lib/device-status';
import type { LegacyVisit } from '../src/lib/places-service';
import type { Place, PlaceVisit, Reservation } from '../src/lib/types';

function makePlace(over: Partial<Place> = {}): Place {
  return {
    id: over.id ?? 'plc_1',
    name: over.name ?? 'Fervedouro do Ceiça',
    type: over.type ?? 'fervedouro',
    latitude: -10.4,
    longitude: -46.5,
    capacity_total: over.capacity_total ?? 10,
    owner_name: 'Operador',
    contact_phone: '',
    status: over.status ?? 'active',
    description: '',
    operating_hours: '08:00-17:00',
    created_at_v2: '2026-12-01 10:00:00.000Z',
    approved_at: '2026-12-01 10:00:00.000Z',
    ...over,
  };
}

describe('research-export · limpeza de pesquisa e cobertura por posto/dia (#206)', () => {
  const ceica = makePlace({ id: 'plc_ceica', name: 'Fervedouro do Ceiça', type: 'fervedouro', capacity_total: 10 });
  const formiga = makePlace({ id: 'plc_formiga', name: 'Cachoeira da Formiga', type: 'cachoeira', capacity_total: 25 });
  const dunas = makePlace({ id: 'plc_dunas', name: 'Dunas do Jalapão', type: 'praia_fluvial', capacity_total: 100 });
  const restrito = makePlace({
    id: 'plc_restrito',
    name: 'Comunidade Privada',
    type: 'atrativo_cultural',
    capacity_total: 20,
    public_layer_visibility: 'restricted_community',
  });

  const legacy: LegacyVisit[] = [
    {
      id: 'g1',
      group_id: 'g1',
      atrativo: 'Nome Antigo do Ceiça',
      place_id: 'plc_ceica',
      tablet_id: 'TAB-01',
      pax_qty: 4,
      status: 'concluido',
      arrival_time: '2026-12-15 13:00:00.000Z', // 10:00 BRT
      entry_time: '2026-12-15 13:10:00.000Z',
      exit_time: '2026-12-15 13:30:00.000Z', // 20 min banho (não 30)
      capacity_limit: 10,
      group_name: 'G-001',
    },
    {
      id: 'g_removido',
      group_id: 'g_removido',
      atrativo: 'Fervedouro do Ceiça',
      place_id: 'plc_ceica',
      tablet_id: 'TAB-01',
      pax_qty: 9,
      status: 'removido' as unknown as LegacyVisit['status'],
      arrival_time: '2026-12-15 14:00:00.000Z',
      entry_time: null,
      exit_time: null,
      capacity_limit: 10,
    },
  ];

  const placeVisits: PlaceVisit[] = [
    // Espelho de g1: deve ser descartado (sem contagem dupla)
    {
      id: 'g1',
      place_id: 'plc_ceica',
      pax_qty: 4,
      arrival_time: '2026-12-15 13:00:00.000Z',
      exit_time: '2026-12-15 13:30:00.000Z',
      status: 'exited',
      tablet_id: 'TAB-01',
      notes: null,
      group_name: 'G-001',
    },
    // Visita em local restrito CLPI: deve ser removida do CSV público
    {
      id: 'pv_rest',
      place_id: 'plc_restrito',
      pax_qty: 6,
      arrival_time: '2026-12-15 15:00:00.000Z',
      exit_time: '2026-12-15 15:40:00.000Z',
      status: 'exited',
      tablet_id: 'TAB-09',
      notes: null,
      group_name: 'G-099',
    },
  ];

  const deviceStatus: DeviceStatusRecord[] = [
    {
      id: 'ds1',
      tablet_id: 'TAB-01',
      place_id: 'plc_ceica',
      account_kind: 'posto',
      posto_label: 'posto-01',
      token_valid: true,
      pending_count: 2,
      oldest_pending_at: '2026-12-15 13:35:00.000Z',
      updated: '2026-12-15 18:00:00.000Z',
    },
    {
      id: 'ds2',
      tablet_id: 'TAB-02',
      place_id: 'plc_formiga',
      account_kind: 'posto',
      posto_label: 'posto-02',
      token_valid: true,
      pending_count: 0,
      updated: '2026-12-15 18:05:00.000Z',
    },
  ];

  it('deduplica espelho, ignora removido e restrito CLPI, resolve place_id e usa entry_time na duração', () => {
    const rows = buildResearchVisitRows({
      placeVisits,
      reservations: [],
      legacyVisits: legacy,
      rawPlaces: [ceica, formiga, dunas, restrito],
      estimatedIds: new Set(['g1']),
      deviceStatus,
    });

    assert.equal(rows.length, 1);
    assert.equal(rows[0].local, 'Fervedouro do Ceiça');
    assert.equal(rows[0].colecao, 'visits');
    assert.equal(rows[0].duracao_min, '20');
    assert.equal(rows[0].saida_estimada, 'sim');
    assert.equal(rows[0].cobertura_dia, 'pendencias_no_tablet');

    const csv = visitsToCsv(rows);
    assert.ok(csv.includes('Cobertura_Dia,Sintetico'));
    assert.ok(csv.split('\n')[1].endsWith(',nao'));
    assert.ok(!csv.includes('Comunidade Privada'));
  });

  it('separa com_registros / parcial_pendencias / posto_ativo_sem_movimento (0) / sem_cobertura (vazio)', () => {
    const coverage = buildDailyCoverageRows({
      startDate: '2026-12-15',
      endDate: '2026-12-15',
      placeVisits,
      reservations: [] as Reservation[],
      legacyVisits: legacy,
      rawPlaces: [ceica, formiga, dunas, restrito],
      deviceStatus,
      now: new Date('2026-12-15T18:10:00Z'),
    });

    // restrito não entra
    assert.equal(coverage.length, 3);
    const byLocal = new Map(coverage.map((r) => [r.local, r]));

    assert.equal(byLocal.get('Fervedouro do Ceiça')?.cobertura, 'parcial_pendencias');
    assert.equal(byLocal.get('Fervedouro do Ceiça')?.visitantes, 4);
    assert.equal(byLocal.get('Fervedouro do Ceiça')?.pendencias_tablet, 2);

    assert.equal(byLocal.get('Cachoeira da Formiga')?.cobertura, 'posto_ativo_sem_movimento');
    assert.equal(byLocal.get('Cachoeira da Formiga')?.visitantes, 0);
    assert.equal(byLocal.get('Cachoeira da Formiga')?.tablets_ativos, 1);

    assert.equal(byLocal.get('Dunas do Jalapão')?.cobertura, 'sem_cobertura');
    assert.equal(byLocal.get('Dunas do Jalapão')?.visitantes, null);

    const csv = coverageToCsv(coverage);
    const dunasLine = csv.split('\n').find((l) => l.includes('Dunas do Jalapão')) ?? '';
    assert.ok(dunasLine.includes(',sem_cobertura,0,0,,0,0'), dunasLine);
  });

  it('summarizeDayCoverage calcula cobertos, zero medido e lacunas para o painel', () => {
    const summary = summarizeDayCoverage({
      places: [ceica, formiga, dunas],
      visits: [
        {
          id: 'legacy_g1',
          place_id: 'plc_ceica',
          pax_qty: 4,
          arrival_time: '2026-12-15 13:00:00.000Z',
          exit_time: null,
          status: 'visiting',
          tablet_id: 'TAB-01',
          notes: null,
        },
      ],
      reservations: [],
      deviceStatus,
      dateBrt: '2026-12-15',
      now: new Date('2026-12-15T18:10:00Z'),
    });

    assert.equal(summary.totalPlaces, 3);
    assert.equal(summary.withRecordsPlaces, 1);
    assert.equal(summary.coveredPlaces, 2);
    assert.equal(summary.activeZeroPlaces, 1);
    assert.equal(summary.gapPlaces, 1);
    assert.equal(summary.activeTablets, 2);
    assert.equal(summary.pendingTablets, 1);
    assert.equal(summary.coveredPlaceIds.has('plc_dunas'), false);
  });

  it('registro de local de teste sai rotulado, nunca misturado ao real', () => {
    const rawPlaces = [
      { id: 'plc_real', name: 'Fervedouro do Ceiça', type: 'fervedouro', status: 'active', capacity_total: 10 },
      { id: 'plc_sint', name: 'Fervedouro Sintetico OP', type: 'fervedouro', status: 'active', capacity_total: 10 },
    ] as unknown as Place[];
    const visit = (id: string, place_id: string) =>
      ({ id, place_id, pax_qty: 2, arrival_time: '2026-12-15 13:00:00.000Z', status: 'exited', tablet_id: '' }) as unknown as PlaceVisit;
    const params = {
      placeVisits: [visit('v1', 'plc_real'), visit('v2', 'plc_sint')],
      reservations: [], legacyVisits: [], rawPlaces,
    };
    const rows = buildResearchVisitRows({ ...params, estimatedIds: new Set<string>() });
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.local, r.sintetico])), {
      'Fervedouro do Ceiça': 'nao',
      'Fervedouro Sintetico OP': 'sim',
    });
    const coverage = buildDailyCoverageRows({ ...params, startDate: '2026-12-15', endDate: '2026-12-15', deviceStatus: [] });
    assert.deepEqual(coverage.map((r) => r.sintetico), ['nao', 'sim']);
    assert.ok(coverageToCsv(coverage).split('\n')[0].endsWith(',Sintetico'));
  });
});
