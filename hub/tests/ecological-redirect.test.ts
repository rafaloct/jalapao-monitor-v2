import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import type { PlaceWithStats } from '../src/lib/types';
import {
  JALAPAO_ROAD_SEGMENTS,
  ROAD_MATRIX_VERSION,
  isValidJalapaoCoordinate,
  resolveRoadTravel,
} from '../src/lib/jalapao-roads';
import {
  MAX_REDIRECT_DAILY_QUOTA_RATIO,
  MAX_REDIRECT_ROAD_KM,
  MAX_REDIRECT_TRAVEL_MIN,
  evaluateRedirectCandidate,
  resolveCommunityApprovalStatus,
  selectEcologicalRedirect,
} from '../src/lib/ecological-redirect';
import {
  enrichPlacesWithStats,
  getCapacityLevel,
  getOperationalDirective,
} from '../src/lib/places-service';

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
  const dailyTurnover =
    overrides.dailyTurnover ?? (capacityTotal > 0 ? todayPax / capacityTotal : 0);

  return {
    id: overrides.id ?? 'plc_default',
    name: overrides.name ?? 'Fervedouro da Ceiça',
    type: overrides.type ?? 'fervedouro',
    latitude: overrides.latitude ?? -10.545,
    longitude: overrides.longitude ?? -46.421,
    capacity_total: capacityTotal,
    owner_name: overrides.owner_name ?? 'Operador Local',
    contact_phone: overrides.contact_phone ?? '',
    status: overrides.status ?? 'active',
    description: overrides.description ?? '',
    operating_hours: overrides.operating_hours ?? '08:00-17:00',
    created_at_v2: overrides.created_at_v2 ?? '2026-01-01T12:00:00.000Z',
    approved_at: overrides.approved_at ?? '2026-01-02T12:00:00.000Z',
    community_approval_status: overrides.community_approval_status,
    community_approved_by: overrides.community_approved_by,
    community_approved_at: overrides.community_approved_at,
    requires_community_approval: overrides.requires_community_approval,
    currentOccupancy,
    peopleOnSite: currentOccupancy,
    occupancyRatio,
    todayPax,
    todayVisitsCount: overrides.todayVisitsCount ?? 5,
    avgDurationMinutes: overrides.avgDurationMinutes ?? 20,
    avgDurationSamples: 0,
    dailyTurnover,
    capacityLevel: overrides.capacityLevel ?? getCapacityLevel(occupancyRatio, dailyQuotaRatio),
    capacityDaily,
    dailyQuotaRatio,
    capacityShifts: overrides.capacityShifts ?? [],
    capacitySourceNorm: overrides.capacitySourceNorm ?? null,
    capacityStatus: overrides.capacityStatus ?? 'estimativa_operacional',
    managingAuthority: overrides.managingAuthority ?? 'privado',
    communityApprovalStatus: overrides.communityApprovalStatus ?? 'not_required',
    capacityVersion: overrides.capacityVersion ?? 1,
    maxPaxPerGuide: overrides.maxPaxPerGuide ?? 10,
  };
}

describe('AUD-4 · Trava ecológica de redirecionamento do Hub (Anexo XII)', () => {
  it('PROIBE redirecionar para atrativo sem status active (pending, approved, rejected, archived)', () => {
    const origin = makePlace({
      id: 'ceica',
      name: 'Fervedouro da Ceiça',
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });

    for (const status of ['pending', 'approved', 'rejected', 'archived'] as const) {
      const candidate = makePlace({
        id: `buritis_${status}`,
        name: 'Fervedouro Buritis',
        status,
        currentOccupancy: 1,
        occupancyRatio: 0.1,
        todayPax: 10,
        capacityDaily: 100,
      });

      const evalResult = evaluateRedirectCandidate(origin, candidate);
      assert.equal(evalResult.eligible, false, `status=${status} deve ser bloqueado`);
      assert.ok(evalResult.reasons.includes('inactive_status'));

      // Mesmo passando como alternativa direta a getOperationalDirective, a trava bloqueia.
      const directive = getOperationalDirective(origin, candidate);
      assert.equal(directive.redirect, null);
      assert.doesNotMatch(directive.action, /Sugerir /);
      assert.match(directive.guardSummary ?? '', /sem status active/i);
    }
  });

  it('PROIBE redirecionar para atrativo acima de 80% da cota diaria (trava etica Anexo XII)', () => {
    const origin = makePlace({
      id: 'ceica',
      name: 'Fervedouro da Ceiça',
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });

    const over80 = makePlace({
      id: 'buritis',
      name: 'Fervedouro Buritis',
      currentOccupancy: 2,
      occupancyRatio: 0.2,
      todayPax: 81,
      capacityDaily: 100, // 81% > 80%
    });

    const evalOver = evaluateRedirectCandidate(origin, over80);
    assert.equal(evalOver.eligible, false);
    assert.ok(evalOver.reasons.includes('daily_quota_exceeded'));
    assert.equal(evalOver.remainingDailyQuota, 19);

    const directiveOver = getOperationalDirective(origin, [origin, over80]);
    assert.equal(directiveOver.redirect, null);
    assert.doesNotMatch(directiveOver.action, /Sugerir /);
    assert.match(directiveOver.guardSummary ?? '', /cota diária >80%/i);

    // Exatamente 80% com cota restante > 0 ainda é aceito quando requestedPax = 0
    const at80 = makePlace({
      id: 'buritis_80',
      name: 'Fervedouro Buritis',
      currentOccupancy: 2,
      occupancyRatio: 0.2,
      todayPax: 80,
      capacityDaily: 100, // 80.0%
    });
    const evalAt80 = evaluateRedirectCandidate(origin, at80);
    assert.equal(evalAt80.eligible, true);
    assert.equal(evalAt80.remainingDailyQuota, 20);

    // Mas se o grupo a redirecionar (requestedPax=4) empurrar acima de 80%, bloqueia!
    const evalGroupExceeds = evaluateRedirectCandidate(origin, at80, { requestedPax: 4 });
    assert.equal(evalGroupExceeds.eligible, false);
    assert.ok(evalGroupExceeds.reasons.includes('daily_quota_exceeded'));
  });

  it('respeita distancia e tempo real de estrada 4x4 (bloqueia Mateiros <-> Sao Felix, aceita corredor local)', () => {
    const ceica = makePlace({
      id: 'ceica',
      name: 'Fervedouro da Ceiça',
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });

    // Fervedouro do Encanto fica em Sao Felix (~78 km / 145 min em estrada de areia 4x4)
    const encanto = makePlace({
      id: 'encanto',
      name: 'Fervedouro do Encanto',
      currentOccupancy: 0,
      occupancyRatio: 0.0,
      todayPax: 5,
      capacityDaily: 120,
    });

    // Fervedouro Buritis fica no mesmo corredor de Mateiros (~6.5 km / 15 min 4x4)
    const buritis = makePlace({
      id: 'buritis',
      name: 'Fervedouro Buritis',
      currentOccupancy: 3,
      occupancyRatio: 0.3,
      todayPax: 40,
      capacityDaily: 120,
    });

    const evalEncanto = evaluateRedirectCandidate(ceica, encanto);
    assert.equal(evalEncanto.eligible, false);
    assert.ok(evalEncanto.reasons.includes('distance_exceeded'));
    assert.ok(evalEncanto.reasons.includes('travel_time_exceeded'));
    assert.equal(evalEncanto.travel?.roadDistanceKm, 78);
    assert.equal(evalEncanto.travel?.travelTimeMin, 145);

    // Mesmo com Encanto 0% ocupado, diretriz escolhe Buritis (corredor viavel) e inclui km/min 4x4
    const directive = getOperationalDirective(ceica, [ceica, encanto, buritis]);
    assert.ok(directive.redirect !== null && directive.redirect !== undefined);
    assert.equal(directive.redirect?.target.id, 'buritis');
    assert.equal(directive.redirect?.roadDistanceKm, 6.5);
    assert.equal(directive.redirect?.travelTimeMin, 15);
    // O aceite do destino não é registrado: nunca vira ordem (#215).
    assert.match(directive.action, /^Sugerir Fervedouro Buritis, se o destino aceitar /);
    assert.doesNotMatch(directive.action, /Redirecionar para/i);
    assert.match(directive.action, /6,5 km/);
    assert.match(directive.action, /15 min 4x4/);
    assert.match(directive.action, /restam 80/);
  });

  it('bloqueia redirecionamento sem rota catalogada e sem coordenadas GPS validas do Jalapao', () => {
    const origin = makePlace({
      id: 'novo_a',
      name: 'Fervedouro Novo A',
      latitude: -10.55,
      longitude: -46.42,
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });

    const invalidGps = makePlace({
      id: 'novo_b',
      name: 'Fervedouro Novo B',
      latitude: 0,
      longitude: 0,
      currentOccupancy: 1,
      occupancyRatio: 0.1,
    });

    assert.equal(isValidJalapaoCoordinate(0, 0), false);
    assert.equal(isValidJalapaoCoordinate(-10.55, -46.42), true);

    const evalInvalid = evaluateRedirectCandidate(origin, invalidGps);
    assert.equal(evalInvalid.eligible, false);
    assert.ok(evalInvalid.reasons.includes('travel_data_unavailable'));

    // Com coordenadas validas proximas (~8 km em linha reta -> ~11.2 km 4x4 -> ~27 min), libera!
    const validNearby = makePlace({
      id: 'novo_c',
      name: 'Fervedouro Novo C',
      latitude: -10.62,
      longitude: -46.42,
      currentOccupancy: 1,
      occupancyRatio: 0.1,
      capacityDaily: 100,
      todayPax: 20,
    });
    const travel = resolveRoadTravel(origin, validNearby);
    assert.ok(travel !== null);
    assert.equal(travel?.routeSource, 'estimated_4x4_coords');
    assert.ok(travel!.roadDistanceKm <= MAX_REDIRECT_ROAD_KM);
    assert.ok(travel!.travelTimeMin <= MAX_REDIRECT_TRAVEL_MIN);

    const evalValid = evaluateRedirectCandidate(origin, validNearby);
    assert.equal(evalValid.eligible, true);

    // Com coordenadas validas mas muito distantes (~50 km em linha reta -> ~70 km 4x4), bloqueia!
    const validFar = makePlace({
      id: 'novo_d',
      name: 'Fervedouro Novo D',
      latitude: -10.1,
      longitude: -46.42,
      currentOccupancy: 0,
      occupancyRatio: 0.0,
    });
    const evalFar = evaluateRedirectCandidate(origin, validFar);
    assert.equal(evalFar.eligible, false);
    assert.ok(evalFar.reasons.includes('distance_exceeded'));
    assert.ok(evalFar.reasons.includes('travel_time_exceeded'));
  });

  it('exige aprovacao comunitaria (CLPI) para territorios comunitarios/ASCOFAGAITA e respeita veto', () => {
    const originPraia = makePlace({
      id: 'praia_origem',
      name: 'Prainha do Rio Novo',
      type: 'praia_fluvial',
      latitude: -10.35,
      longitude: -46.85,
      currentOccupancy: 30,
      capacity_total: 30,
      occupancyRatio: 1.0,
    });

    // Prainha comunitaria sem aprovacao CLPI registrada -> BLOQUEADA
    const praiaSemClpi = makePlace({
      id: 'prainha_ascofagaita',
      name: 'Prainha ASCOFAGAITA',
      type: 'praia_fluvial',
      latitude: -10.37,
      longitude: -46.84,
      currentOccupancy: 2,
      capacity_total: 20,
      occupancyRatio: 0.1,
      managingAuthority: 'comunidade_ascofagaita',
      todayPax: 10,
      capacityDaily: 100,
    });

    assert.equal(
      resolveCommunityApprovalStatus(praiaSemClpi, praiaSemClpi.managingAuthority),
      'pending',
    );
    const evalPending = evaluateRedirectCandidate(originPraia, praiaSemClpi);
    assert.equal(evalPending.eligible, false);
    assert.ok(evalPending.reasons.includes('community_approval_pending'));

    // Com aprovacao comunitaria registrada -> LIBERADA
    const praiaAprovada = makePlace({
      ...praiaSemClpi,
      id: 'prainha_ascofagaita_ok',
      community_approval_status: 'approved',
      community_approved_by: 'ASCOFAGAITA-ATA-2026-04',
      community_approved_at: '2026-11-20T14:00:00.000Z',
    });
    const evalApproved = evaluateRedirectCandidate(originPraia, praiaAprovada);
    assert.equal(evalApproved.eligible, true);
    assert.equal(evalApproved.communityApprovalStatus, 'approved');

    // Veto comunitario explicito bloqueia mesmo um atrativo privado
    const originFerv = makePlace({
      id: 'ceica',
      name: 'Fervedouro da Ceiça',
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });
    const vetoed = makePlace({
      id: 'buritis_veto',
      name: 'Fervedouro Buritis',
      currentOccupancy: 1,
      occupancyRatio: 0.1,
      community_approval_status: 'rejected',
    });
    const evalVeto = evaluateRedirectCandidate(originFerv, vetoed);
    assert.equal(evalVeto.eligible, false);
    assert.ok(evalVeto.reasons.includes('community_approval_rejected'));
  });

  it('evita concentracao algoritmica no ranking: prefere menor pressao diaria + menor deslocamento 4x4', () => {
    const ceica = makePlace({
      id: 'ceica',
      name: 'Fervedouro da Ceiça',
      currentOccupancy: 10,
      occupancyRatio: 1.0,
    });

    // Macaubas: ocupacao instantanea menor (20%), mas cota diaria em 78% e 30 min 4x4
    const macaubas = makePlace({
      id: 'macaubas',
      name: 'Fervedouro Macaúbas',
      currentOccupancy: 2,
      occupancyRatio: 0.2,
      todayPax: 78,
      capacityDaily: 100,
    });

    // Buritis: ocupacao instantanea 30%, mas cota diaria em 20% e apenas 15 min 4x4
    const buritis = makePlace({
      id: 'buritis',
      name: 'Fervedouro Buritis',
      currentOccupancy: 3,
      occupancyRatio: 0.3,
      todayPax: 20,
      capacityDaily: 100,
    });

    const selection = selectEcologicalRedirect(ceica, [ceica, macaubas, buritis]);
    assert.equal(selection.eligible.length, 2);
    assert.equal(
      selection.selected?.target.id,
      'buritis',
      'Deve priorizar Buritis (menor pressao diaria e mais perto) em vez de concentrar em Macaubas (78% cota)',
    );
  });

  it('nunca redireciona para barreira_controle e aciona diretriz critica quando cota diaria da origem esgota', () => {
    const barreira = makePlace({
      id: 'barreira_1',
      name: 'Posto TTS Formiga',
      type: 'barreira_controle',
      currentOccupancy: 0,
      occupancyRatio: 0,
    });
    const dunas = makePlace({
      id: 'dunas',
      name: 'Dunas do Jalapao',
      type: 'atrativo_cultural',
      currentOccupancy: 40,
      capacity_total: 100,
      occupancyRatio: 0.4,
      todayPax: 600,
      capacityDaily: 600,
      dailyQuotaRatio: 1.0,
    });
    const serra = makePlace({
      id: 'serra',
      name: 'Serra do Espirito Santo',
      type: 'atrativo_cultural',
      currentOccupancy: 20,
      capacity_total: 100,
      occupancyRatio: 0.2,
      todayPax: 100,
      capacityDaily: 250, // 40% da cota diaria, 150 restantes, 18 km / 40 min 4x4
      dailyQuotaRatio: 0.4,
    });

    const evalBarreira = evaluateRedirectCandidate(dunas, barreira);
    assert.equal(evalBarreira.eligible, false);
    assert.ok(evalBarreira.reasons.includes('control_barrier_excluded'));

    const directive = getOperationalDirective(dunas, [dunas, serra, barreira]);
    assert.equal(directive.level, 'critical');
    assert.equal(directive.badge, 'Cota diária esgotada');
    assert.equal(directive.redirect?.target.id, 'serra');
    assert.equal(directive.redirect?.remainingDailyQuota, 150);

    // Origem entre 80% e 99% da cota diária aciona alerta de trava ecológica
    const dunas85 = makePlace({
      ...dunas,
      todayPax: 510,
      dailyQuotaRatio: 510 / 600, // 85%
    });
    const warnDir = getOperationalDirective(dunas85, [dunas85, serra]);
    assert.equal(warnDir.level, 'warn');
    assert.equal(warnDir.badge, 'Cota diária >80%');
    assert.match(warnDir.action, /Trava ecológica ativa/i);
  });

  it('integra com enrichPlacesWithStats populando managingAuthority, communityApprovalStatus e capacityLevel', () => {
    const rawPlaces = [
      {
        id: 'p_dunas',
        name: 'Dunas do Jalapão',
        type: 'atrativo_cultural' as const,
        latitude: -10.635,
        longitude: -46.631,
        capacity_total: 100,
        owner_name: 'PEJ / Naturatins',
        contact_phone: '',
        status: 'active' as const,
        description: '',
        operating_hours: '06:00-18:30',
        created_at_v2: '2026-01-01T12:00:00.000Z',
        approved_at: '2026-01-02T12:00:00.000Z',
      },
      {
        id: 'p_prainha',
        name: 'Prainha do Rio Novo',
        type: 'praia_fluvial' as const,
        latitude: -10.35,
        longitude: -46.85,
        capacity_total: 40,
        owner_name: 'ASCOFAGAITA',
        contact_phone: '',
        status: 'active' as const,
        description: '',
        operating_hours: '08:00-17:00',
        created_at_v2: '2026-01-01T12:00:00.000Z',
        approved_at: '2026-01-02T12:00:00.000Z',
      },
    ];

    const visits = [
      {
        id: 'v1',
        place_id: 'p_dunas',
        pax_qty: 500,
        arrival_time: '2026-11-22 12:00:00.000Z',
        exit_time: '2026-11-22 13:00:00.000Z',
        status: 'exited' as const,
        tablet_id: 'TAB-01',
        notes: null,
      },
    ];

    const enriched = enrichPlacesWithStats(rawPlaces, visits, []);
    const dunas = enriched.find((p) => p.id === 'p_dunas')!;
    const prainha = enriched.find((p) => p.id === 'p_prainha')!;

    assert.equal(dunas.capacityDaily, 600);
    assert.ok(dunas.dailyQuotaRatio !== null && dunas.dailyQuotaRatio > MAX_REDIRECT_DAILY_QUOTA_RATIO);
    assert.equal(dunas.capacityLevel, 'warn');
    assert.equal(dunas.managingAuthority, 'pej_naturatins');

    assert.equal(prainha.communityApprovalStatus, 'pending');
  });

  it('mantem paridade 1:1 entre data/routes/jalapao_road_segments_v1.json e jalapao-roads.ts', () => {
    const jsonPath = path.resolve(
      __dirname,
      '../../../../data/routes/jalapao_road_segments_v1.json',
    );
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as {
      matrix_version: string;
      defaults: {
        max_redirect_daily_quota_ratio: number;
        max_redirect_distance_km: number;
        max_redirect_travel_min: number;
      };
      segments: unknown[];
    };

    assert.equal(raw.matrix_version, ROAD_MATRIX_VERSION);
    assert.equal(raw.defaults.max_redirect_daily_quota_ratio, MAX_REDIRECT_DAILY_QUOTA_RATIO);
    assert.equal(raw.defaults.max_redirect_distance_km, MAX_REDIRECT_ROAD_KM);
    assert.equal(raw.defaults.max_redirect_travel_min, MAX_REDIRECT_TRAVEL_MIN);
    assert.deepEqual(raw.segments, JALAPAO_ROAD_SEGMENTS);
  });
});
