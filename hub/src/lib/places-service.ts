import pb from './pb';
import { dedupePlacesByName } from './place-dedup';
import { rethrowIfUnavailable, type FetchOpts } from './fetch-opts';
export { rethrowIfUnavailable, type FetchOpts } from './fetch-opts';
import type {
  CapacityLevel,
  CommunityApprovalRecord,
  CommunityAssociation,
  ManualAdjustmentEvent,
  NormativeCapacity,
  Place,
  PlaceVisit,
  PlaceWithStats,
  Reservation,
} from './types';
import { toPublicGroupCode } from './ephemeral-code';
import {
  COMMUNITY_ASSOCIATIONS,
  buildCommunityApprovalPayload,
  communityApprovalBadgeLabel,
  communityAssociationShortLabel,
  filterPublicSafePlaces,
  findCommunityAssociation,
  isCadasturExemptAssociation,
  requiresCommunityApproval,
  validatePendingToActiveTransition,
  type CommunityApprovalBundle,
  type CommunityApprovalInput,
  type ClpiTransitionBlockReason,
  type ClpiTransitionValidation,
} from './clpi-governance';
import {
  AWS_WORM_ALIGNMENT,
  COMMUNITY_VAULT_POLICY,
  COMMUNITY_VAULT_POLICY_VERSION,
  buildWormObjectKey,
  isPublicLayerForbiddenAsset,
  sanitizeCommunityGeoJsonForPublicLayer,
  validateVaultAssetManifestEntry,
  type GeoJsonFeatureCollection,
  type PublicGeoJsonProjectionResult,
  type WormObjectLocation,
} from './community-vault';
import {
  fetchNormativeCapacities,
  resolveEffectiveCapacity,
  capacityStatusLabel,
} from './normative-capacity';
import {
  MAX_REDIRECT_DAILY_QUOTA_RATIO,
  MAX_REDIRECT_INSTANTANEOUS_RATIO,
  MAX_REDIRECT_ROAD_KM,
  MAX_REDIRECT_TRAVEL_MIN,
  blockReasonLabel,
  evaluateRedirectCandidate,
  formatRedirectAction,
  resolveCommunityApprovalStatus,
  selectEcologicalRedirect,
  type EcologicalRedirectOptions,
  type EcologicalRedirectSelection,
  type RedirectCandidateEvaluation,
  type RedirectRecommendation,
} from './ecological-redirect';
import { todayBRT, dateBRTRange, hourBRT, dateBRTStr, lastNDaysBRT } from './tz';

export {
  fetchNormativeCapacities,
  resolveEffectiveCapacity,
  capacityStatusLabel,
  toPublicGroupCode,
  COMMUNITY_ASSOCIATIONS,
  buildCommunityApprovalPayload,
  communityApprovalBadgeLabel,
  communityAssociationShortLabel,
  filterPublicSafePlaces,
  findCommunityAssociation,
  isCadasturExemptAssociation,
  requiresCommunityApproval,
  validatePendingToActiveTransition,
  AWS_WORM_ALIGNMENT,
  COMMUNITY_VAULT_POLICY,
  COMMUNITY_VAULT_POLICY_VERSION,
  buildWormObjectKey,
  isPublicLayerForbiddenAsset,
  sanitizeCommunityGeoJsonForPublicLayer,
  validateVaultAssetManifestEntry,
  MAX_REDIRECT_DAILY_QUOTA_RATIO,
  MAX_REDIRECT_INSTANTANEOUS_RATIO,
  MAX_REDIRECT_ROAD_KM,
  MAX_REDIRECT_TRAVEL_MIN,
  blockReasonLabel,
  evaluateRedirectCandidate,
  resolveCommunityApprovalStatus,
  selectEcologicalRedirect,
};
export type {
  CommunityApprovalBundle,
  CommunityApprovalInput,
  ClpiTransitionBlockReason,
  ClpiTransitionValidation,
  GeoJsonFeatureCollection,
  PublicGeoJsonProjectionResult,
  WormObjectLocation,
  EcologicalRedirectOptions,
  EcologicalRedirectSelection,
  RedirectCandidateEvaluation,
  RedirectRecommendation,
};

// ── Legacy visits (fervedouro/cachoeira — coleção 'visits') ──────────────────

export interface LegacyVisit {
  id: string;
  group_id: string;
  atrativo: string;
  place_id?: string | null;
  tablet_id: string;
  pax_qty: number;
  status: 'fila' | 'agua' | 'concluido';
  arrival_time: string;
  entry_time: string | null;
  exit_time: string | null;
  capacity_limit: number;
  group_name?: string | null;
}


export async function fetchTodayLegacyVisits(
  dateFilter?: string,
  opts: FetchOpts = {},
): Promise<LegacyVisit[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    return await pb.collection('visits').getFullList<LegacyVisit>({
      filter: `arrival_time >= "${start}" && arrival_time <= "${end}" && status != "removido"`,
      sort: '-arrival_time',
    });
  } catch (err) {
    rethrowIfUnavailable(err, opts);
    return [];
  }
}

export async function fetchWeeklyLegacyVisits(): Promise<LegacyVisit[]> {
  try {
    return await pb.collection('visits').getFullList<LegacyVisit>({
      filter: `${weekRangeFilter('arrival_time')} && status != "removido"`,
      sort: 'arrival_time',
    });
  } catch {
    return [];
  }
}

/**
 * Converte LegacyVisit[] em PlaceVisit[] resolvendo place_id pelo nome.
 * Só inclui registros onde atrativo bate (case-insensitive) com um place ativo.
 */
/**
 * A tela de fervedouro (app) grava o grupo no legado `visits` e, ao entrar na
 * água, um espelho em `place_visits` com o MESMO id do grupo. Somar as duas
 * fontes contava o grupo duas vezes (e o espelho vinha com hora deslocada).
 * Mantém o legado (hora certa + estado da fila) e descarta o espelho.
 */
export function dropMirroredPlaceVisits<T extends { id: string }>(
  placeVisits: T[],
  legacy: ReadonlyArray<{ id: string; group_id?: string | null }>,
): T[] {
  if (!legacy.length) return placeVisits;
  const ids = new Set<string>();
  for (const v of legacy) {
    ids.add(v.id);
    if (v.group_id) ids.add(v.group_id);
  }
  return placeVisits.filter((pv) => !ids.has(pv.id));
}

/**
 * Visitas do dia prontas para as contas (painel, telão, mapa, fila e páginas
 * públicas): `place_visits` sem o espelho do fervedouro + legado convertido.
 * Única montagem — antes havia cinco cópias e a das páginas públicas não
 * descartava o espelho, contando cada grupo do fervedouro duas vezes.
 */
export function mergeDayVisits(
  placeVisits: PlaceVisit[],
  legacy: LegacyVisit[],
  places: Place[],
): { today: PlaceVisit[]; active: PlaceVisit[] } {
  const pv = dropMirroredPlaceVisits(placeVisits, legacy);
  const legacyAsVisits = convertLegacyVisits(legacy, places);
  return {
    today: [...pv, ...legacyAsVisits],
    active: [...filterActiveVisits(pv), ...legacyAsVisits.filter((v) => v.status === 'visiting')],
  };
}

export function convertLegacyVisits(
  legacyVisits: LegacyVisit[],
  places: Place[],
): PlaceVisit[] {
  const byId = new Set(places.map((p) => p.id));
  const nameToId = new Map(places.map((p) => [p.name.toLowerCase().trim(), p.id]));
  return legacyVisits
    .map((v): PlaceVisit | null => {
      // MULTI-01: grupo retirado da fila não é visitante.
      if ((v.status as string) === 'removido') return null;
      const rawPlaceId = v.place_id?.trim();
      const placeId =
        rawPlaceId && byId.has(rawPlaceId)
          ? rawPlaceId
          : nameToId.get(v.atrativo.toLowerCase().trim());
      if (!placeId) return null;
      return {
        id: `legacy_${v.id}`,
        place_id: placeId,
        pax_qty: v.pax_qty,
        arrival_time: v.arrival_time,
        entry_time: v.entry_time,
        exit_time: v.exit_time,
        status: v.status === 'agua' ? 'visiting' : v.status === 'fila' ? 'queued' : 'exited',
        tablet_id: v.tablet_id,
        notes: null,
        group_name: toPublicGroupCode(v.group_name, v.group_id || v.id),
        origin_city: null,
      };
    })
    .filter((v): v is PlaceVisit => v !== null);
}

// Desabilita auto-cancellation para evitar que queries paralelas ao mesmo
// collection se cancelem mutuamente no Promise.all do PlacesTab.
pb.autoCancellation(false);

/** PocketBase retorna datas com espaço em vez de T — normaliza para ISO 8601 */
export function parsePbDate(s: string | null | undefined): Date {
  if (!s) return new Date(NaN);
  return new Date(s.replace(' ', 'T'));
}

export function getCapacityLevel(
  ratio: number,
  dailyQuotaRatio: number | null = null,
): CapacityLevel {
  if (ratio >= 1.0 || (dailyQuotaRatio !== null && dailyQuotaRatio >= 1.0)) {
    return 'critical';
  }
  if (ratio >= 0.7 || (dailyQuotaRatio !== null && dailyQuotaRatio > MAX_REDIRECT_DAILY_QUOTA_RATIO)) {
    return 'warn';
  }
  return 'ok';
}

/** Códigos da diretiva: a tela pública traduz por eles (`tv-i18n.ts`), nunca pelo texto. */
export type DirectiveBadgeCode =
  | 'no_capacity'
  | 'quota_exhausted'
  | 'limit_reached'
  | 'quota_high'
  | 'capacity_high'
  | 'free';
export type DirectiveActionCode =
  | 'register_capacity'
  | 'redirect'
  | 'hold_guarded'
  | 'hold'
  | 'quota_guard'
  | 'next_cycle'
  | 'control_entry'
  | 'allow';

export interface OperationalDirective {
  level: CapacityLevel;
  badgeCode: DirectiveBadgeCode;
  actionCode: DirectiveActionCode;
  badge: string;
  action: string;
  ruleLabel: string;
  /** Alternativa aprovada pela trava ecológica (nula se nenhuma alternativa passar nos 4 critérios). */
  redirect?: RedirectRecommendation | null;
  /** Quantidade de alternativas do mesmo tipo descartadas pela trava ecológica. */
  blockedAlternativesCount?: number;
  /** Resumo auditável dos motivos de bloqueio aplicados pela trava ecológica. */
  guardSummary?: string | null;
}

/**
 * Regra explícita de orientação operacional com trava ecológica anti-concentração
 * (Neubig 2024; Putjorn 2025 SAFER; Anexo XII — AUD-4).
 *
 * Opera 100% sobre limites normativos/operacionais, cota diária restante (<= 80%),
 * distância/tempo real de estrada 4x4, status `active` e aprovação comunitária (CLPI).
 * Nunca redireciona para atrativo > 80% da cota diária ou sem status `active`.
 */
export function getOperationalDirective(
  place: PlaceWithStats,
  candidatesOrAlternative?: PlaceWithStats | PlaceWithStats[] | null,
  options?: EcologicalRedirectOptions,
): OperationalDirective {
  const candidates: PlaceWithStats[] = Array.isArray(candidatesOrAlternative)
    ? candidatesOrAlternative
    : candidatesOrAlternative
      ? [candidatesOrAlternative]
      : [];

  const dailyQuotaExhausted =
    place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1.0;
  const dailyQuotaHigh =
    place.dailyQuotaRatio !== null &&
    place.dailyQuotaRatio > MAX_REDIRECT_DAILY_QUOTA_RATIO;
  const instantaneousFull = place.occupancyRatio !== null && place.occupancyRatio >= 1.0;

  // Sem capacidade cadastrada a razão de ocupação é 0 por construção, não
  // por estar vazio: dizer "fluxo livre" seria afirmar o que não se mediu.
  if (place.capacity_total <= 0 && !dailyQuotaExhausted && !dailyQuotaHigh) {
    return {
      level: 'warn',
      badgeCode: 'no_capacity',
      actionCode: 'register_capacity',
      badge: 'Sem capacidade cadastrada',
      action: 'Cadastrar a capacidade do local — sem ela não há limite para orientar entradas',
      ruleLabel: 'Regra: sem capacidade cadastrada, a lotação não é avaliada',
      redirect: null,
      blockedAlternativesCount: 0,
      guardSummary: null,
    };
  }

  if (instantaneousFull || dailyQuotaExhausted) {
    const selection = selectEcologicalRedirect(place, candidates, options);
    const sameTypeBlocked = selection.blocked.filter(
      (b) =>
        !b.reasons.includes('same_place') &&
        !b.reasons.includes('incompatible_type') &&
        !b.reasons.includes('control_barrier_excluded'),
    );

    const action = selection.selected
      ? formatRedirectAction(selection.selected)
      : sameTypeBlocked.length > 0
        ? 'Reter novas entradas — nenhuma alternativa passou na trava ecológica'
        : 'Reter novas entradas até liberar vagas';

    const actionCode = selection.selected ? 'redirect' : sameTypeBlocked.length > 0 ? 'hold_guarded' : 'hold';
    const badge = dailyQuotaExhausted ? 'Cota diária esgotada' : 'Limite atingido';
    const triggerRule = dailyQuotaExhausted
      ? 'cota diária ≥ 100%'
      : 'lotação ≥ 100% da capacidade';

    return {
      level: 'critical',
      badgeCode: dailyQuotaExhausted ? 'quota_exhausted' : 'limit_reached',
      actionCode,
      badge,
      action,
      ruleLabel: `Regra: ${triggerRule} · trava ecológica (active, cota ≤ 80%, CLPI, 4x4)`,
      redirect: selection.selected,
      blockedAlternativesCount: sameTypeBlocked.length,
      guardSummary: selection.guardSummary,
    };
  }

  if (place.occupancyRatio !== null && place.occupancyRatio >= 0.7 || dailyQuotaHigh) {
    const onlyQuota = dailyQuotaHigh && (place.occupancyRatio === null || place.occupancyRatio < 0.7);
    const badge = onlyQuota ? 'Cota diária >80%' : 'Capacidade alta';
    const action = dailyQuotaHigh
      ? 'Trava ecológica ativa (>80% da cota diária) — não receber redirecionamento e cadenciar entradas'
      : place.type === 'fervedouro'
        ? 'Organizar próximo ciclo e monitorar tempo na água'
        : 'Controlar entrada de novos grupos';
    const ruleLabel = dailyQuotaHigh
      ? 'Regra: cota diária > 80% (bloqueado para redirecionamento · Anexo XII)'
      : 'Regra: ocupação entre 70% e 99%';

    return {
      level: 'warn',
      badgeCode: onlyQuota ? 'quota_high' : 'capacity_high',
      actionCode: dailyQuotaHigh ? 'quota_guard' : place.type === 'fervedouro' ? 'next_cycle' : 'control_entry',
      badge,
      action,
      ruleLabel,
      redirect: null,
      blockedAlternativesCount: 0,
      guardSummary: null,
    };
  }

  return {
    level: 'ok',
    badgeCode: 'free',
    actionCode: 'allow',
    badge: 'Fluxo livre',
    action: 'Entrada liberada dentro da capacidade física',
    ruleLabel: 'Regra: ocupação abaixo de 70% e cota diária dentro da margem',
    redirect: null,
    blockedAlternativesCount: 0,
    guardSummary: null,
  };
}

/**
 * Atrativos ativos. Por padrão, erro de rede vira lista vazia. Com
 * `{ strict: true }` o erro sobe: quem mostra "sem conexão" (o telão)
 * precisa distinguir "servidor fora" de "nenhum atrativo ativo".
 */
export async function fetchActivePlaces(opts: FetchOpts = {}): Promise<Place[]> {
  try {
    const records = await pb.collection('places').getFullList<Place>({
      filter: 'status = "active"',
      sort: 'name',
    });
    // Defesa em profundidade (AUD-5 / CLPI): exclui residencias privadas,
    // pontos comunitarios restritos e registros sob veto comunitario.
    return dedupePlacesByName(filterPublicSafePlaces(records));
  } catch (err) {
    rethrowIfUnavailable(err, opts);
    return [];
  }
}

/** Catálogo de associações comunitárias/quilombolas reconhecidas (AUD-5 · isentas de CADASTUR). */
export async function fetchCommunityAssociations(): Promise<CommunityAssociation[]> {
  try {
    const records = await pb
      .collection('community_associations')
      .getFullList<CommunityAssociation>({
        filter: 'is_active = true',
        sort: 'name',
      });
    return records.length > 0 ? records : [...COMMUNITY_ASSOCIATIONS];
  } catch {
    return [...COMMUNITY_ASSOCIATIONS];
  }
}

/** Trilha imutável de deliberações CLPI por atrativo (metadados sem PII/TCLE bruto). */
export async function fetchCommunityApprovals(
  placeId?: string,
): Promise<CommunityApprovalRecord[]> {
  try {
    const options: Record<string, string> = { sort: '-decided_at' };
    if (placeId) {
      options.filter = `place_id = "${placeId.replace(/"/g, '')}"`;
    }
    return await pb
      .collection('community_approvals')
      .getFullList<CommunityApprovalRecord>(options);
  } catch {
    return [];
  }
}

/**
 * Efetiva transição endurecida `pending -> active` exigindo registro imutável
 * em `community_approvals` antes da atualização de `places` (AUD-5 / CLPI).
 */
export async function approvePlaceWithClpi(
  input: CommunityApprovalInput,
): Promise<{ approval: CommunityApprovalRecord; place: Place }> {
  const provisionalBundle = buildCommunityApprovalPayload(input, 'pending_id');
  const { id: _ignored, ...recordPayload } = provisionalBundle.approvalRecord;
  const created = await pb
    .collection('community_approvals')
    .create<CommunityApprovalRecord>(recordPayload);

  const finalBundle = buildCommunityApprovalPayload(input, created.id!);
  const updatedPlace = await pb
    .collection('places')
    .update<Place>(input.place.id, finalBundle.placePatch);

  return { approval: created, place: updatedPlace };
}

/**
 * Busca TODOS os place_visits do dia (ou de uma data específica).
 * Os visitantes ativos são derivados filtrando status="visiting" no resultado —
 * assim evitamos duas queries concorrentes ao mesmo collection.
 */
export async function fetchAllPlaceVisits(
  todayOnly = true,
  dateFilter?: string,
  opts: FetchOpts = {},
): Promise<PlaceVisit[]> {
  try {
    const options: Record<string, string> = { sort: '-arrival_time' };
    if (dateFilter) {
      const [start, end] = dateBRTRange(dateFilter);
      options.filter = `arrival_time >= "${start}" && arrival_time <= "${end}"`;
    } else if (todayOnly) {
      const [start, end] = dateBRTRange(todayBRT());
      options.filter = `arrival_time >= "${start}" && arrival_time <= "${end}"`;
    }
    const records = await pb.collection('place_visits').getFullList<PlaceVisit>(options);
    return records;
  } catch (err) {
    rethrowIfUnavailable(err, opts);
    return [];
  }
}

/**
 * Retorna somente os place_visits com status=visiting a partir dos dados
 * já buscados — não faz uma nova query ao PocketBase.
 */
export function filterActiveVisits(allVisits: PlaceVisit[]): PlaceVisit[] {
  return allVisits.filter((v) => v.status === 'visiting');
}

/** Eventos imutáveis de ajuste manual (AUD-3) filtrados pelo dia em BRT. */
export async function fetchManualAdjustmentEvents(
  dateFilter?: string,
): Promise<ManualAdjustmentEvent[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    return await pb
      .collection('manual_adjustment_events')
      .getFullList<ManualAdjustmentEvent>({
        filter: `occurred_at >= "${start}" && occurred_at <= "${end}"`,
        sort: '-occurred_at',
      });
  } catch {
    // Compatibilidade: servidores ainda sem a migration AUD-3 retornam lista vazia.
    return [];
  }
}

/**
 * Ids de visitas encerradas como *estimado*: ajustes `saida_nao_registrada`
 * com `target_visit_id`. O ajuste é gravado no dia do encerramento, depois
 * da chegada do grupo, por isso o filtro é "a partir de" [sinceDate] (BRT).
 */
export function estimatedExitVisitIds(
  events: Pick<ManualAdjustmentEvent, 'reason_category' | 'target_visit_id'>[],
): Set<string> {
  const ids = new Set<string>();
  for (const e of events) {
    if (e.reason_category === 'saida_nao_registrada' && e.target_visit_id) {
      ids.add(e.target_visit_id);
    }
  }
  return ids;
}

export async function fetchEstimatedExitVisitIds(sinceDate: string): Promise<Set<string>> {
  try {
    const [start] = dateBRTRange(sinceDate);
    const events = await pb
      .collection('manual_adjustment_events')
      .getFullList<ManualAdjustmentEvent>({
        filter: `reason_category = "saida_nao_registrada" && occurred_at >= "${start}"`,
        fields: 'reason_category,target_visit_id',
      });
    return estimatedExitVisitIds(events);
  } catch {
    return new Set();
  }
}

// ── Reservations (pousadas / restaurantes) ───────────────────────────────────

/** Reservas com check-in feito e grupo ainda no local (status = no_local). */
export async function fetchActiveReservations(opts: FetchOpts = {}): Promise<Reservation[]> {
  try {
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter: 'status = "no_local"',
      sort: '-arrival_time',
    });
    return records;
  } catch (err) {
    rethrowIfUnavailable(err, opts);
    return [];
  }
}

/** Todas as reservas do dia (por scheduled_time ou arrival_time). */
export async function fetchTodayReservations(
  dateFilter?: string,
  opts: FetchOpts = {},
): Promise<Reservation[]> {
  try {
    const [start, end] = dateBRTRange(dateFilter ?? todayBRT());
    const filter =
      `(scheduled_time >= "${start}" && scheduled_time <= "${end}")` +
      ` || (arrival_time >= "${start}" && arrival_time <= "${end}")`;
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter,
      sort: '-scheduled_time',
    });
    return records;
  } catch (err) {
    rethrowIfUnavailable(err, opts);
    return [];
  }
}

// ── Enrichment ───────────────────────────────────────────────────────────────

export function enrichPlacesWithStats(
  places: Place[],
  allTodayVisits: PlaceVisit[],
  activeVisits: PlaceVisit[],
  activeReservations: Reservation[] = [],
  todayReservations: Reservation[] = [],
  normativeCapacities: NormativeCapacity[] = [],
): PlaceWithStats[] {
  return places.map((place) => {
    const effective = resolveEffectiveCapacity(place, normativeCapacities);
    const effectiveCapacity = effective.instantaneousLimit;

    const activeForPlace = activeVisits.filter((v) => v.place_id === place.id);
    const reservationsForPlace = activeReservations.filter((r) => r.place_id === place.id);

    const currentOccupancy =
      activeForPlace.reduce((s, v) => s + v.pax_qty, 0) +
      reservationsForPlace.reduce((s, r) => s + r.pax_qty, 0);

    const todayForPlace = allTodayVisits.filter((v) => v.place_id === place.id);
    const queuedPax = todayForPlace
      .filter((v) => v.status === 'queued')
      .reduce((s, v) => s + v.pax_qty, 0);
    // Reserva só vira visita com o check-in: agendada que não chegou
    // (status "reserva") não entra em "hoje", na cota nem no giro.
    const todayResForPlace = todayReservations.filter(
      (r) =>
        r.place_id === place.id &&
        (r.status === 'no_local' || r.status === 'concluida') &&
        !!r.arrival_time,
    );
    const todayPax =
      todayForPlace.reduce((s, v) => s + v.pax_qty, 0) +
      todayResForPlace.reduce((s, r) => s + r.pax_qty, 0);

    // Reserva com horário estimado tem a saída presumida, não medida:
    // contá-la faria a média confirmar a própria premissa. (Visitas
    // encerradas como estimado são de dias anteriores e não chegam aqui.)
    const completed = todayForPlace.filter((v) => v.exit_time);
    const completedRes = todayResForPlace.filter(
      (r) => r.arrival_time && r.exit_time && !r.is_estimated,
    );
    const durations: number[] = [
      // Permanência no recurso: da entrada efetiva (fervedouro: na água)
      // até a saída — a espera na fila não é permanência.
      ...completed.map(
        (v) =>
          (parsePbDate(v.exit_time!).getTime() -
            parsePbDate(v.entry_time || v.arrival_time).getTime()) /
          60000,
      ),
      ...completedRes.map(
        (r) => (parsePbDate(r.exit_time!).getTime() - parsePbDate(r.arrival_time!).getTime()) / 60000,
      ),
    ].filter((d) => Number.isFinite(d) && d >= 0);

    const avgDurationMinutes =
      durations.length > 0
        ? durations.reduce((s, d) => s + d, 0) / durations.length
        : null;

    const occupancyRatio = effectiveCapacity > 0 ? currentOccupancy / effectiveCapacity : null;
    const dailyTurnover = effectiveCapacity > 0 ? todayPax / effectiveCapacity : null;
    const dailyQuotaRatio =
      effective.dailyQuota && effective.dailyQuota > 0 ? todayPax / effective.dailyQuota : null;

    const communityApprovalStatus = resolveCommunityApprovalStatus(
      place,
      effective.managingAuthority,
    );

    return {
      ...place,
      capacity_total: effectiveCapacity,
      currentOccupancy,
      peopleOnSite: currentOccupancy + queuedPax,
      occupancyRatio,
      todayPax,
      todayVisitsCount: todayForPlace.length + todayResForPlace.length,
      avgDurationMinutes,
      avgDurationSamples: durations.length,
      dailyTurnover,
      capacityLevel:
        occupancyRatio !== null
          ? getCapacityLevel(occupancyRatio, dailyQuotaRatio)
          : getCapacityLevel(0, dailyQuotaRatio) === 'critical'
            ? 'critical'
            : 'warn',
      capacityDaily: effective.dailyQuota,
      dailyQuotaRatio,
      capacityShifts: effective.shifts,
      capacitySourceNorm: effective.sourceNorm,
      capacityStatus: effective.capacityStatus,
      managingAuthority: effective.managingAuthority,
      communityApprovalStatus,
      capacityVersion: effective.version,
      maxPaxPerGuide: effective.maxPaxPerGuide,
    };
  });
}

export interface HourlyFlowPoint {
  hour: string;
  pax: number;
  visits: number;
}

export function buildHourlyFlowData(
  visits: PlaceVisit[],
  filterPlaceId?: string,
  filterType?: string,
  places?: Place[],
  reservations?: Reservation[],
): HourlyFlowPoint[] {
  const hourMap: Record<string, { pax: number; visits: number }> = {};
  for (let h = 6; h <= 20; h++) {
    hourMap[`${String(h).padStart(2, '0')}:00`] = { pax: 0, visits: 0 };
  }

  function matchesFilter(placeId: string): boolean {
    if (filterPlaceId && placeId !== filterPlaceId) return false;
    if (filterType && places) {
      const place = places.find((p) => p.id === placeId);
      if (!place || place.type !== filterType) return false;
    }
    return true;
  }

  function addToHour(timeStr: string | null | undefined, paxQty: number) {
    if (!timeStr) return;
    const hour = hourBRT(parsePbDate(timeStr)); // hora local BRT, não UTC
    if (hour >= 6 && hour <= 20) {
      const key = `${String(hour).padStart(2, '0')}:00`;
      hourMap[key].pax += paxQty;
      hourMap[key].visits += 1;
    }
  }

  for (const v of visits) {
    if (matchesFilter(v.place_id)) addToHour(v.arrival_time, v.pax_qty);
  }

  for (const r of reservations ?? []) {
    if (matchesFilter(r.place_id)) addToHour(r.arrival_time ?? r.scheduled_time, r.pax_qty);
  }

  return Object.entries(hourMap).map(([hour, { pax, visits }]) => ({ hour, pax, visits }));
}

// ── Heatmap Semanal (item 3.3) ────────────────────────────────────────────────

function weekRangeFilter(field: string): string {
  const days = lastNDaysBRT(7);
  const [start] = dateBRTRange(days[0].key);
  const [, end] = dateBRTRange(days[days.length - 1].key);
  return `${field} >= "${start}" && ${field} <= "${end}"`;
}

export async function fetchWeeklyPlaceVisits(): Promise<PlaceVisit[]> {
  try {
    const records = await pb.collection('place_visits').getFullList<PlaceVisit>({
      filter: weekRangeFilter('arrival_time'),
      sort: 'arrival_time',
    });
    return records;
  } catch {
    return [];
  }
}

export async function fetchWeeklyReservations(): Promise<Reservation[]> {
  try {
    const rangeScheduled = weekRangeFilter('scheduled_time');
    const rangeArrival = weekRangeFilter('arrival_time');
    const records = await pb.collection('reservations').getFullList<Reservation>({
      filter: `(${rangeScheduled}) || (${rangeArrival})`,
      sort: 'scheduled_time',
    });
    return records;
  } catch {
    return [];
  }
}

export interface HeatmapData {
  days: string[];
  hours: string[];
  data: Record<string, Record<string, number>>;
  maxPax: number;
}

export function buildWeeklyHeatmap(
  visits: PlaceVisit[],
  filterPlaceId?: string,
  filterType?: string,
  places?: Place[],
  reservations?: Reservation[],
): HeatmapData {
  const brtDays = lastNDaysBRT(7);
  const dayKeys = brtDays.map((d) => d.key);
  const dayLabels = brtDays.map((d) => d.label);

  const hours: string[] = [];
  for (let h = 6; h <= 20; h++) {
    hours.push(`${String(h).padStart(2, '0')}:00`);
  }

  const data: Record<string, Record<string, number>> = {};
  for (const label of dayLabels) {
    data[label] = {};
    for (const h of hours) data[label][h] = 0;
  }

  function matchesFilter(placeId: string): boolean {
    if (filterPlaceId && placeId !== filterPlaceId) return false;
    if (filterType && places) {
      const place = places.find((p) => p.id === placeId);
      if (!place || place.type !== filterType) return false;
    }
    return true;
  }

  let maxPax = 0;

  function addEntry(placeId: string, timeStr: string | null | undefined, paxQty: number) {
    if (!timeStr || !matchesFilter(placeId)) return;
    const d = parsePbDate(timeStr);
    if (isNaN(d.getTime())) return;
    const dayStr = dateBRTStr(d);
    const idx = dayKeys.indexOf(dayStr);
    if (idx === -1) return;
    const hour = hourBRT(d);
    if (hour < 6 || hour > 20) return;
    const hourKey = `${String(hour).padStart(2, '0')}:00`;
    data[dayLabels[idx]][hourKey] += paxQty;
    if (data[dayLabels[idx]][hourKey] > maxPax) maxPax = data[dayLabels[idx]][hourKey];
  }

  for (const v of visits) addEntry(v.place_id, v.arrival_time, v.pax_qty);
  for (const r of reservations ?? []) addEntry(r.place_id, r.arrival_time ?? r.scheduled_time, r.pax_qty);

  return { days: dayLabels, hours, data, maxPax };
}

// ── Origin City Chart ─────────────────────────────────────────────────────────

export interface OriginCityEntry {
  city: string;
  pax: number;
}

export function buildOriginCityData(
  visits: PlaceVisit[],
  reservations: Reservation[] = [],
  legacyVisits: PlaceVisit[] = [],
  topN = 10,
): OriginCityEntry[] {
  const cityMap: Record<string, number> = {};

  function addCity(city: string | null | undefined, pax: number) {
    if (!city || city.trim() === '') return;
    const key = city.trim();
    cityMap[key] = (cityMap[key] ?? 0) + pax;
  }

  for (const v of [...visits, ...legacyVisits]) addCity(v.origin_city, v.pax_qty);
  for (const r of reservations) addCity(r.origin_city, r.pax_qty);

  return Object.entries(cityMap)
    .map(([city, pax]) => ({ city, pax }))
    .sort((a, b) => b.pax - a.pax)
    .slice(0, topN);
}
