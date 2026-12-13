import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type { PlaceWithStats } from '../src/lib/types';
import {
  resolveNearbyPlaces,
  buildNearbyEnvelope,
  passesHardFilter,
  deriveEntryWindow,
  minutesSinceMidnightBRT,
  MAX_DISCOVERY_ROAD_KM,
  MAX_DISCOVERY_TRAVEL_MIN,
} from '../src/lib/nearby-places';
import { getCapacityLevel } from '../src/lib/places-service';

/**
 * Aceite PROX-01 — salvaguardas verificáveis P1–P10 da spec
 * `docs/contracts/nearby-attractions.md` §8.
 */

function makePlace(overrides: Partial<PlaceWithStats> = {}): PlaceWithStats {
  const capacityTotal = overrides.capacity_total ?? 10;
  const currentOccupancy = overrides.currentOccupancy ?? 2;
  const occupancyRatio =
    overrides.occupancyRatio ?? (capacityTotal > 0 ? currentOccupancy / capacityTotal : 0);
  const capacityDaily = overrides.capacityDaily !== undefined ? overrides.capacityDaily : 100;
  const todayPax = overrides.todayPax ?? 30;
  const dailyQuotaRatio =
    overrides.dailyQuotaRatio !== undefined
      ? overrides.dailyQuotaRatio
      : capacityDaily && capacityDaily > 0
        ? todayPax / capacityDaily
        : null;

  return {
    id: overrides.id ?? 'plc_default',
    name: overrides.name ?? 'Fervedouro da Ceiça',
    type: overrides.type ?? 'fervedouro',
    latitude: overrides.latitude ?? -10.545,
    longitude: overrides.longitude ?? -46.421,
    capacity_total: capacityTotal,
    owner_name: 'Operador Local',
    contact_phone: '',
    status: overrides.status ?? 'active',
    description: '',
    operating_hours: overrides.operating_hours ?? '08:00-17:00',
    created_at_v2: '2026-01-01T12:00:00.000Z',
    approved_at: '2026-01-02T12:00:00.000Z',
    community_approval_status: overrides.community_approval_status,
    community_approved_by: overrides.community_approved_by,
    community_approved_at: overrides.community_approved_at,
    requires_community_approval: overrides.requires_community_approval,
    public_layer_visibility: overrides.public_layer_visibility,
    currentOccupancy,
    peopleOnSite: currentOccupancy,
    occupancyRatio,
    todayPax,
    todayVisitsCount: overrides.todayVisitsCount ?? 5,
    avgDurationMinutes: 20,
    avgDurationSamples: 0,
    dailyTurnover: capacityTotal > 0 ? todayPax / capacityTotal : 0,
    capacityLevel: overrides.capacityLevel ?? getCapacityLevel(occupancyRatio, dailyQuotaRatio),
    capacityDaily,
    dailyQuotaRatio,
    capacityShifts: overrides.capacityShifts ?? [],
    capacitySourceNorm: null,
    capacityStatus: 'estimativa_operacional',
    managingAuthority: overrides.managingAuthority ?? 'privado',
    communityApprovalStatus: overrides.communityApprovalStatus ?? 'not_required',
    capacityVersion: 1,
    maxPaxPerGuide: 10,
  };
}

/** Catálogo sintético dos atrativos nomeados da matriz (massa P10). */
function seedCatalog(): PlaceWithStats[] {
  return [
    makePlace({ id: 'ceica', name: 'Fervedouro da Ceiça' }),
    makePlace({ id: 'buritis', name: 'Fervedouro Buritis', latitude: -10.59, longitude: -46.43 }),
    makePlace({ id: 'beijaflor', name: 'Fervedouro Beija-Flor', latitude: -10.62, longitude: -46.44 }),
    makePlace({ id: 'macaubas', name: 'Fervedouro Macaúbas', latitude: -10.63, longitude: -46.46 }),
    makePlace({ id: 'encontro', name: 'Fervedouro Encontro das Águas', latitude: -10.64, longitude: -46.45 }),
    makePlace({ id: 'riosono', name: 'Fervedouro Rio Sono', latitude: -10.63, longitude: -46.44 }),
    makePlace({ id: 'alecrim', name: 'Fervedouro do Alecrim', latitude: -11.08, longitude: -46.58 }),
    makePlace({ id: 'formiga', name: 'Cachoeira da Formiga', type: 'cachoeira', latitude: -10.68, longitude: -46.47 }),
    makePlace({ id: 'dunas', name: 'Dunas do Jalapão', type: 'atrativo_cultural', latitude: -10.4, longitude: -46.5 }),
    makePlace({ id: 'serra', name: 'Serra do Espírito Santo', type: 'atrativo_cultural', latitude: -10.42, longitude: -46.52 }),
    makePlace({ id: 'belavista', name: 'Fervedouro Bela Vista', latitude: -11.1, longitude: -46.6 }),
    makePlace({ id: 'porenquanto', name: 'Fervedouro Por Enquanto', latitude: -11.11, longitude: -46.61 }),
    makePlace({ id: 'encanto', name: 'Fervedouro do Encanto', latitude: -11.15, longitude: -46.65 }),
    makePlace({ id: 'velha', name: 'Cachoeira da Velha', type: 'cachoeira', latitude: -10.3, longitude: -46.9 }),
    makePlace({ id: 'prainha', name: 'Prainha do Rio Novo', type: 'praia_fluvial', latitude: -10.32, longitude: -46.88 }),
  ];
}

const ceica = () => seedCatalog().find((p) => p.id === 'ceica')!;

describe('PROX-01 · Motor de proximidade "Na região agora"', () => {
  it('P1 — âncora Ceiça lista só o cluster Mateiros ≤90min, ordenado por tempo; Bela Vista (72km/135min) fora', () => {
    const catalog = seedCatalog();
    const list = resolveNearbyPlaces(ceica(), catalog, { mode: 'discovery' });
    assert.ok(list.length >= 3, `esperava >=3 candidatos, veio ${list.length}`);

    const names = list.map((v) => v.name);
    assert.ok(!names.includes('Fervedouro Bela Vista'), 'Bela Vista intermunicipal não pode aparecer');
    assert.ok(!names.includes('Fervedouro da Ceiça'), 'âncora nunca lista a si mesma');

    // ordenação por travelTimeMin asc
    for (let i = 1; i < list.length; i++) {
      assert.ok(
        list[i].travelTimeMin >= list[i - 1].travelTimeMin,
        `ordenação quebrada em ${list[i].name}`,
      );
    }
    // todos dentro dos tetos de descoberta
    for (const v of list) {
      assert.ok(v.roadDistanceKm <= MAX_DISCOVERY_ROAD_KM);
      assert.ok(v.travelTimeMin <= MAX_DISCOVERY_TRAVEL_MIN);
    }
    // Buritis é o mais próximo da Ceiça pela matriz (15 min)
    assert.equal(list[0].name, 'Fervedouro Buritis');
    assert.equal(list[0].travelTimeMin, 15);
    assert.equal(list[0].routeSource, 'curated_matrix');
  });

  it('P2 — Cachoeira da Velha nunca aparece a partir de atrativo mateiros (152km/210min)', () => {
    const catalog = seedCatalog();
    for (const anchorId of ['ceica', 'buritis', 'formiga']) {
      const anchor = catalog.find((p) => p.id === anchorId)!;
      const list = resolveNearbyPlaces(anchor, catalog, { mode: 'discovery' });
      assert.ok(
        !list.some((v) => v.name === 'Cachoeira da Velha'),
        `C. da Velha vazou na lista de ${anchor.name}`,
      );
    }
  });

  it('P3 — regressão CLPI: restricted/pending/blocked nunca aparecem', () => {
    const catalog = seedCatalog();
    const restricted = makePlace({
      id: 'comunitario',
      name: 'Fervedouro Buritis', // mesmo slug de cluster, mas visibilidade restrita
      public_layer_visibility: 'restricted_community',
    });
    const blocked = makePlace({
      id: 'privado',
      name: 'Fervedouro Beija-Flor',
      public_layer_visibility: 'blocked_private_residence',
    });
    const pending = makePlace({
      id: 'pendente',
      name: 'Fervedouro Macaúbas',
      requires_community_approval: true,
      community_approval_status: 'pending',
    });
    const rejected = makePlace({
      id: 'rejeitado',
      name: 'Fervedouro Rio Sono',
      requires_community_approval: true,
      community_approval_status: 'rejected',
    });
    for (const bad of [restricted, blocked, pending, rejected]) {
      assert.equal(passesHardFilter(bad, 'ceica'), false, `${bad.id} passou no filtro duro`);
    }
    const list = resolveNearbyPlaces(ceica(), [...catalog, restricted, blocked, pending, rejected]);
    const ids = list.map((v) => v.placeId);
    for (const bad of ['comunitario', 'privado', 'pendente', 'rejeitado']) {
      assert.ok(!ids.includes(bad), `${bad} vazou na lista pública`);
    }
  });

  it('P3b — status não-active nunca aparece', () => {
    const catalog = seedCatalog();
    const inactive = makePlace({ id: 'inativo', name: 'Fervedouro Buritis', status: 'pending' });
    const list = resolveNearbyPlaces(ceica(), [...catalog.filter((p) => p.id !== 'buritis'), inactive]);
    assert.ok(!list.some((v) => v.placeId === 'inativo'));
  });

  it('P4 — payload serializado não contém latitude/longitude/tablet_id/group_id', () => {
    const envelope = buildNearbyEnvelope(ceica(), seedCatalog(), { mode: 'discovery' });
    const json = JSON.stringify(envelope);
    for (const forbidden of ['latitude', 'longitude', 'tablet_id', 'group_id', 'queue_token']) {
      assert.ok(!json.includes(forbidden), `payload contém ${forbidden}`);
    }
    // e contém o que deve: região declarada + estrada + tempo
    assert.ok(json.includes('roadDistanceKm'));
    assert.ok(json.includes('Corredor de fervedouros de Mateiros'));
  });

  it('P5 — Dunas às 17h20 BRT com janela até 17h30: não é sugestão ativa (closed ou ausente)', () => {
    // 17h20 BRT = 20h20 UTC
    const now = new Date('2026-12-08T20:20:00.000Z');
    const dunas = makePlace({
      id: 'dunas',
      name: 'Dunas do Jalapão',
      type: 'atrativo_cultural',
      latitude: -10.4,
      longitude: -46.5,
      capacityShifts: [
        { shift: 'manha', quota: 200, entry_window: '06:00-10:00', max_exit: '11:00' },
        { shift: 'tarde', quota: 400, entry_window: '14:00-17:30', max_exit: '18:30' },
      ],
    });
    // âncora no mesmo cluster (Serra) para a Dunas ser candidata
    const serra = makePlace({
      id: 'serra',
      name: 'Serra do Espírito Santo',
      type: 'atrativo_cultural',
      latitude: -10.42,
      longitude: -46.52,
    });
    const list = resolveNearbyPlaces(serra, [serra, dunas], { mode: 'discovery', now });
    const item = list.find((v) => v.name === 'Dunas do Jalapão');
    if (item) {
      assert.equal(item.operatingState, 'closed', 'Dunas deveria estar closed às 17h20+viagem');
    }
    // no modo suggest nunca aparece
    const suggest = resolveNearbyPlaces(serra, [serra, dunas], { mode: 'suggest', now });
    assert.ok(!suggest.some((v) => v.name === 'Dunas do Jalapão' && v.operatingState !== 'closed'));
  });

  it('P6 — night_exclusive exibe selo "só hóspedes" e sai do modo suggest', () => {
    const belaVista = makePlace({ id: 'belavista', name: 'Fervedouro Bela Vista' });
    const alecrim = makePlace({ id: 'alecrim', name: 'Fervedouro do Alecrim', latitude: -11.08, longitude: -46.58 });
    const encanto = makePlace({ id: 'encanto', name: 'Fervedouro do Encanto' });
    const catalog = [belaVista, alecrim, encanto];

    // âncora Alecrim (cluster sao_felix): Bela Vista é night_exclusive
    const discovery = resolveNearbyPlaces(alecrim, catalog, { mode: 'discovery' });
    const bv = discovery.find((v) => v.name === 'Fervedouro Bela Vista');
    if (bv) {
      assert.equal(bv.nightExclusive, true);
      assert.ok(bv.window?.includes('hóspedes'), `window sem selo: ${bv.window}`);
    }

    const suggest = resolveNearbyPlaces(alecrim, catalog, { mode: 'suggest' });
    assert.ok(
      !suggest.some((v) => v.name === 'Fervedouro Bela Vista'),
      'night_exclusive não pode ser sugestão para não-hóspede',
    );
  });

  it('P8/P9 — barreira_controle nunca listada; motor não conhece geolocalização de browser', () => {
    const catalog = seedCatalog();
    const barreira = makePlace({
      id: 'barreira',
      name: 'Fervedouro Buritis',
      type: 'barreira_controle',
    });
    const list = resolveNearbyPlaces(ceica(), [...catalog.filter((p) => p.id !== 'buritis'), barreira]);
    assert.ok(!list.some((v) => v.type === 'barreira_controle'));

    // P8 estrutural: o módulo do endpoint não referencia geolocation
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'api', 'fila', 'regiao', 'route.ts'),
      'utf-8',
    );
    assert.ok(!routeSrc.includes('geolocation'), 'endpoint não pode usar geolocalização');
  });

  it('P10 — massa: cada cluster com catálogo produz candidatos; envelope íntegro', () => {
    const catalog = seedCatalog();
    // Mateiros a partir da Ceiça
    const env = buildNearbyEnvelope(ceica(), catalog, { mode: 'discovery' });
    assert.equal(env.region?.cluster_id, 'mateiros_fervedouros');
    assert.ok(env.places.length >= 3);
    assert.equal(env.anchor.name, 'Fervedouro da Ceiça');
    assert.ok(env.generatedAtIso.includes('T'));

    // meta staleness 5 min à frente
    const first = env.places[0];
    assert.equal(new Date(first.meta.stale_after).getTime() - new Date(first.meta.updated_at).getTime(), 5 * 60_000);
  });

  it('cross-cluster sem segmento curado não entra (omissão honesta)', () => {
    // Dunas está em mateiros_dunas_pej; não há segmento curado ligando
    // mateiros_fervedouros ↔ mateiros_dunas_pej na matriz v1 → fora da lista.
    const catalog = seedCatalog();
    const list = resolveNearbyPlaces(ceica(), catalog, { mode: 'discovery' });
    assert.ok(
      !list.some((v) => v.name === 'Dunas do Jalapão'),
      'cross-cluster sem segmento curado vazou',
    );
  });

  it('suggest aplica gates AUD-4: cota >80% e ocupação ≥70% ficam fora', () => {
    const anchor = ceica();
    const crowded = makePlace({
      id: 'lotado',
      name: 'Fervedouro Buritis',
      occupancyRatio: 0.75,
      currentOccupancy: 8,
    });
    const quotaFull = makePlace({
      id: 'cotaestourada',
      name: 'Fervedouro Beija-Flor',
      dailyQuotaRatio: 0.85,
      todayPax: 85,
    });
    const ok = makePlace({ id: 'livre', name: 'Fervedouro Macaúbas', occupancyRatio: 0.2, dailyQuotaRatio: 0.3 });
    const list = resolveNearbyPlaces(anchor, [anchor, crowded, quotaFull, ok], { mode: 'suggest' });
    assert.ok(!list.some((v) => v.placeId === 'lotado'), 'ocupação 75% passou no suggest');
    assert.ok(!list.some((v) => v.placeId === 'cotaestourada'), 'cota 85% passou no suggest');
    assert.ok(list.some((v) => v.placeId === 'livre'), 'candidato livre deveria entrar');
  });

  it('âncora sem cluster declarado retorna lista vazia (omissão honesta)', () => {
    const semCluster = makePlace({ id: 'x', name: 'Atrativo Sem Cadastro Na Tabela' });
    const list = resolveNearbyPlaces(semCluster, seedCatalog());
    assert.equal(list.length, 0);
  });

  it('minutesSinceMidnightBRT converte UTC para BRT corretamente', () => {
    // 20h20 UTC = 17h20 BRT (UTC-3, sem horário de verão)
    assert.equal(minutesSinceMidnightBRT(new Date('2026-12-08T20:20:00.000Z')), 17 * 60 + 20);
  });

  it('deriveEntryWindow extrai fim de entrada mais tarde e rótulo legível', () => {
    const p = makePlace({
      capacityShifts: [
        { shift: 'manha', quota: 200, entry_window: '06:00-10:00', max_exit: '11:00' },
        { shift: 'tarde', quota: 400, entry_window: '14:00-17:30', max_exit: '18:30' },
      ],
    });
    const w = deriveEntryWindow(p);
    assert.equal(w.lastEntryEndMin, 17 * 60 + 30);
    assert.equal(w.label, 'entrada até 17h30');
    assert.deepEqual(deriveEntryWindow(makePlace()), { lastEntryEndMin: null, label: null });
  });
});
