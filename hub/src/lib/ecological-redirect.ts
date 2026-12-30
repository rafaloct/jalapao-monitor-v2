import { normalizePlaceSlug } from './normative-capacity';
import {
  JALAPAO_ROAD_SEGMENTS,
  resolveRoadTravel,
  roadSurfaceShortLabel,
  type RoadSegment,
  type RoadTravelEstimate,
} from './jalapao-roads';
import type {
  CommunityApprovalStatus,
  ManagingAuthority,
  Place,
  PlaceWithStats,
  RedirectBlockReason,
} from './types';

/**
 * Trava ecológica e ética de redirecionamento do Hub (AUD-4 · Anexo XII).
 *
 * Previne concentração algorítmica e redirecionamentos operacionalmente inviáveis
 * impondo 4 travas cumulativas obrigatórias:
 *  1. Status operacional estritamente `active`.
 *  2. Cota diária restante respeitando o teto ético de 80% (`dailyQuotaRatio <= 0.80`).
 *  3. Aprovação comunitária (CLPI) válida quando aplicável ou exigida (Lei 15.180/2025).
 *  4. Distância e tempo real de deslocamento em estrada 4x4 dentro do corredor viável.
 */
export const MAX_REDIRECT_DAILY_QUOTA_RATIO = 0.8;
export const MAX_REDIRECT_INSTANTANEOUS_RATIO = 0.7;
export const MAX_REDIRECT_ROAD_KM = 35;
export const MAX_REDIRECT_TRAVEL_MIN = 60;

/**
 * Slugs de territórios comunitários/quilombolas reconhecidos no Jalapão
 * (ASCOFAGAITA, Povoado do Prata, Mumbuca, Rio Novo, Carrapato, Boa Esperança)
 * que exigem aprovação comunitária explícita (CLPI) antes de receber redirecionamento.
 */
const COMMUNITY_TERRITORY_TOKENS = [
  'ascofagaita',
  'mumbuca',
  'povoado-do-prata',
  'prata',
  'rio-novo',
  'carrapato',
  'boa-esperanca',
  'quilombo',
  'quilombola',
  'comunitario',
  'comunitaria',
];

export interface EcologicalRedirectOptions {
  /** Teto máximo de fração da cota diária permitido para receber redirecionamento (padrão 0.80). */
  maxDailyQuotaRatio?: number;
  /** Teto máximo de ocupação instantânea para o destino ser considerado livre (padrão 0.70). */
  maxInstantaneousRatio?: number;
  /** Distância rodoviária máxima viável em estrada 4x4 (padrão 35 km). */
  maxDistanceKm?: number;
  /** Tempo máximo de deslocamento 4x4 viável (padrão 60 min). */
  maxTravelMinutes?: number;
  /** Tamanho do grupo a redirecionar (quando informado, verifica se cota restante comporta). */
  requestedPax?: number;
  /** Quando true, exige aprovação comunitária explícita (`approved`) para TODOS os atrativos. */
  requireCommunityApprovalForAll?: boolean;
  /** Segmentos viários customizados (útil para testes ou futuras atualizações). */
  roadSegments?: RoadSegment[];
}

export interface RedirectCandidateEvaluation {
  candidate: PlaceWithStats;
  eligible: boolean;
  reasons: RedirectBlockReason[];
  dailyQuotaRatio: number | null;
  remainingDailyQuota: number | null;
  communityApprovalStatus: CommunityApprovalStatus;
  travel: RoadTravelEstimate | null;
  /** Menor pontuação = melhor alternativa anti-concentração (`null` se bloqueado). */
  score: number | null;
}

export interface RedirectRecommendation {
  target: PlaceWithStats;
  roadDistanceKm: number;
  travelTimeMin: number;
  roadSurface: RoadTravelEstimate['surface'];
  routeSource: RoadTravelEstimate['routeSource'];
  dailyQuotaRatio: number | null;
  remainingDailyQuota: number | null;
  communityApprovalStatus: CommunityApprovalStatus;
  score: number;
}

export interface EcologicalRedirectSelection {
  selected: RedirectRecommendation | null;
  eligible: RedirectCandidateEvaluation[];
  blocked: RedirectCandidateEvaluation[];
  guardSummary: string | null;
}

function isCommunityTerritorySlug(name: string): boolean {
  const slug = normalizePlaceSlug(name);
  return COMMUNITY_TERRITORY_TOKENS.some(
    (token) => slug === token || slug.includes(`-${token}`) || slug.includes(`${token}-`),
  );
}

/**
 * Resolve o estado de aprovação comunitária (CLPI) de um atrativo,
 * compatível tanto com o schema PocketBase atual quanto com os campos de CLPI
 * previstos na AUD-5 (`community_approval_status`, `community_approved_at`,
 * `requires_community_approval`).
 */
export function resolveCommunityApprovalStatus(
  place: Pick<
    Place,
    | 'name'
    | 'type'
    | 'community_approval_status'
    | 'community_association_id'
    | 'community_approval_record_id'
    | 'community_approved_at'
    | 'community_approved_by'
    | 'requires_community_approval'
    | 'public_layer_visibility'
  >,
  managingAuthority?: ManagingAuthority | null,
): CommunityApprovalStatus {
  if (
    place.public_layer_visibility === 'blocked_private_residence' ||
    place.public_layer_visibility === 'restricted_community'
  ) {
    return 'rejected';
  }

  const explicit = place.community_approval_status;
  if (explicit === 'rejected') return 'rejected';
  if (explicit === 'pending') return 'pending';
  if (explicit === 'approved') return 'approved';

  const hasApprovalRecord = Boolean(
    (place.community_approval_record_id && place.community_approval_record_id.trim() !== '') ||
      (place.community_approved_at && place.community_approved_at.trim() !== '') ||
      (place.community_approved_by && place.community_approved_by.trim() !== ''),
  );
  if (hasApprovalRecord) return 'approved';

  const requiresClpi =
    place.requires_community_approval === true ||
    Boolean(place.community_association_id && place.community_association_id.trim() !== '') ||
    managingAuthority === 'comunidade_ascofagaita' ||
    place.type === 'praia_fluvial' ||
    isCommunityTerritorySlug(place.name);

  if (requiresClpi) {
    if (explicit === 'not_required' && place.requires_community_approval !== true) {
      return 'not_required';
    }
    return 'pending';
  }

  return 'not_required';
}

export function blockReasonLabel(reason: RedirectBlockReason): string {
  switch (reason) {
    case 'same_place':
      return 'mesmo atrativo';
    case 'inactive_status':
      return 'sem status active';
    case 'incompatible_type':
      return 'tipo incompatível';
    case 'control_barrier_excluded':
      return 'barreira de controle';
    case 'instantaneous_occupancy_high':
      return 'ocupação ≥70%';
    case 'daily_quota_exceeded':
      return 'cota diária >80%';
    case 'community_approval_pending':
      return 'sem aprovação comunitária (CLPI)';
    case 'community_approval_rejected':
      return 'veto comunitário (CLPI)';
    case 'travel_data_unavailable':
      return 'sem rota/GPS válido';
    case 'distance_exceeded':
      return 'distância 4x4 excessiva';
    case 'travel_time_exceeded':
      return 'tempo 4x4 >60 min';
  }
}

export function evaluateRedirectCandidate(
  origin: PlaceWithStats,
  candidate: PlaceWithStats,
  options: EcologicalRedirectOptions = {},
): RedirectCandidateEvaluation {
  const maxDailyQuotaRatio = options.maxDailyQuotaRatio ?? MAX_REDIRECT_DAILY_QUOTA_RATIO;
  const maxInstantaneousRatio = options.maxInstantaneousRatio ?? MAX_REDIRECT_INSTANTANEOUS_RATIO;
  const maxDistanceKm = options.maxDistanceKm ?? MAX_REDIRECT_ROAD_KM;
  const maxTravelMinutes = options.maxTravelMinutes ?? MAX_REDIRECT_TRAVEL_MIN;
  const requestedPax = options.requestedPax ?? 0;
  const segments = options.roadSegments ?? JALAPAO_ROAD_SEGMENTS;

  const reasons: RedirectBlockReason[] = [];

  if (candidate.id === origin.id) {
    reasons.push('same_place');
  }

  // Barreira de controle (posto TTS) nunca é destino de redirecionamento turístico.
  if (candidate.type === 'barreira_controle') {
    reasons.push('control_barrier_excluded');
  } else if (candidate.type !== origin.type) {
    reasons.push('incompatible_type');
  }

  // Trava 1 (HARD): PROIBIDO redirecionar para atrativo sem status === 'active'.
  if (candidate.status !== 'active') {
    reasons.push('inactive_status');
  }

  // Trava 2 (HARD): Aprovação comunitária (CLPI / Lei 15.180/2025).
  const communityApprovalStatus = resolveCommunityApprovalStatus(
    candidate,
    candidate.managingAuthority,
  );
  if (communityApprovalStatus === 'rejected') {
    reasons.push('community_approval_rejected');
  } else if (communityApprovalStatus === 'pending') {
    reasons.push('community_approval_pending');
  } else if (
    options.requireCommunityApprovalForAll &&
    communityApprovalStatus !== 'approved'
  ) {
    reasons.push('community_approval_pending');
  }

  // Trava 3A: Lotação instantânea livre (< 70%) e capacidade física válida.
  if (candidate.capacity_total <= 0 || candidate.occupancyRatio === null || candidate.occupancyRatio >= maxInstantaneousRatio) {
    reasons.push('instantaneous_occupancy_high');
  }

  // Trava 3B (HARD — Anexo XII): PROIBIDO redirecionar para atrativo > 80% da cota diária
  // ou sem cota diária restante para absorver o grupo.
  const hasDailyQuota =
    typeof candidate.capacityDaily === 'number' &&
    Number.isFinite(candidate.capacityDaily) &&
    candidate.capacityDaily > 0;

  const dailyQuotaRatio = hasDailyQuota
    ? candidate.dailyQuotaRatio ?? candidate.todayPax / candidate.capacityDaily!
    : null;

  const remainingDailyQuota = hasDailyQuota
    ? Math.max(0, candidate.capacityDaily! - candidate.todayPax)
    : null;

  if (hasDailyQuota && dailyQuotaRatio !== null && remainingDailyQuota !== null) {
    const projectedRatio =
      requestedPax > 0
        ? (candidate.todayPax + requestedPax) / candidate.capacityDaily!
        : dailyQuotaRatio;

    // Tolerância numérica mínima para evitar falso positivo de ponto flutuante em exatamente 0.80.
    const eps = 1e-9;
    if (
      dailyQuotaRatio > maxDailyQuotaRatio + eps ||
      remainingDailyQuota <= 0 ||
      (requestedPax > 0 &&
        (remainingDailyQuota < requestedPax || projectedRatio > maxDailyQuotaRatio + eps))
    ) {
      reasons.push('daily_quota_exceeded');
    }
  }

  // Trava 4 (HARD): Distância e tempo real de deslocamento em estrada 4x4.
  const travel = resolveRoadTravel(origin, candidate, segments);
  if (!travel) {
    reasons.push('travel_data_unavailable');
  } else {
    if (travel.roadDistanceKm > maxDistanceKm) {
      reasons.push('distance_exceeded');
    }
    if (travel.travelTimeMin > maxTravelMinutes) {
      reasons.push('travel_time_exceeded');
    }
  }

  const eligible = reasons.length === 0 && travel !== null;
  let score: number | null = null;

  if (eligible && travel && candidate.occupancyRatio !== null && candidate.dailyTurnover !== null) {
    // Pontuação anti-concentração algorítmica (menor = melhor):
    // prioriza menor consumo de cota/pressão diária (40%), menor tempo 4x4 (35%)
    // e menor lotação instantânea (25%). Sem capacidade não há pontuação.
    const dailyPressure =
      dailyQuotaRatio !== null
        ? Math.min(1, Math.max(0, dailyQuotaRatio))
        : Math.min(1, Math.max(0, candidate.dailyTurnover / 15));
    const travelPressure = Math.min(1, Math.max(0, travel.travelTimeMin / maxTravelMinutes));
    const instantPressure = Math.min(1, Math.max(0, candidate.occupancyRatio));

    score =
      Math.round((0.4 * dailyPressure + 0.35 * travelPressure + 0.25 * instantPressure) * 1000) /
      1000;
  }

  return {
    candidate,
    eligible,
    reasons,
    dailyQuotaRatio,
    remainingDailyQuota,
    communityApprovalStatus,
    travel,
    score,
  };
}

function buildGuardSummary(blocked: RedirectCandidateEvaluation[]): string | null {
  // Resume apenas bloqueios ecológicos/operacionais relevantes de candidatos do mesmo tipo.
  const relevant = blocked.filter(
    (b) =>
      !b.reasons.includes('same_place') &&
      !b.reasons.includes('incompatible_type') &&
      !b.reasons.includes('control_barrier_excluded'),
  );
  if (relevant.length === 0) return null;

  const priorityOrder: RedirectBlockReason[] = [
    'daily_quota_exceeded',
    'inactive_status',
    'community_approval_rejected',
    'community_approval_pending',
    'travel_time_exceeded',
    'distance_exceeded',
    'travel_data_unavailable',
    'instantaneous_occupancy_high',
  ];

  const counts = new Map<RedirectBlockReason, number>();
  for (const item of relevant) {
    const primary =
      priorityOrder.find((r) => item.reasons.includes(r)) ?? item.reasons[0];
    if (primary) {
      counts.set(primary, (counts.get(primary) ?? 0) + 1);
    }
  }

  const parts: string[] = [];
  for (const reason of priorityOrder) {
    const count = counts.get(reason);
    if (count && count > 0) {
      parts.push(`${count} ${blockReasonLabel(reason)}`);
    }
  }

  return parts.length > 0 ? `Trava ecológica bloqueou: ${parts.slice(0, 3).join(' · ')}` : null;
}

export function selectEcologicalRedirect(
  origin: PlaceWithStats,
  candidates: PlaceWithStats[],
  options: EcologicalRedirectOptions = {},
): EcologicalRedirectSelection {
  const evaluations = candidates
    .filter((c) => c.id !== origin.id)
    .map((candidate) => evaluateRedirectCandidate(origin, candidate, options));

  const eligible = evaluations
    .filter((e) => e.eligible && e.travel !== null && e.score !== null)
    .sort((a, b) => {
      if (a.score! !== b.score!) return a.score! - b.score!;
      if (a.travel!.travelTimeMin !== b.travel!.travelTimeMin) {
        return a.travel!.travelTimeMin - b.travel!.travelTimeMin;
      }
      if (a.travel!.roadDistanceKm !== b.travel!.roadDistanceKm) {
        return a.travel!.roadDistanceKm - b.travel!.roadDistanceKm;
      }
      return a.candidate.name.localeCompare(b.candidate.name, 'pt-BR');
    });

  const blocked = evaluations.filter((e) => !e.eligible);
  const top = eligible[0] ?? null;

  const selected: RedirectRecommendation | null =
    top && top.travel && top.score !== null
      ? {
          target: top.candidate,
          roadDistanceKm: top.travel.roadDistanceKm,
          travelTimeMin: top.travel.travelTimeMin,
          roadSurface: top.travel.surface,
          routeSource: top.travel.routeSource,
          dailyQuotaRatio: top.dailyQuotaRatio,
          remainingDailyQuota: top.remainingDailyQuota,
          communityApprovalStatus: top.communityApprovalStatus,
          score: top.score,
        }
      : null;

  return {
    selected,
    eligible,
    blocked,
    guardSummary: buildGuardSummary(blocked),
  };
}

/**
 * As travas acima medem se o destino comporta o grupo, não se ele aceita.
 * O sistema não registra esse aceite: o texto é sugestão e manda confirmar
 * antes, para não transferir pressão a quem não concordou (#215).
 */
export function formatRedirectAction(rec: RedirectRecommendation): string {
  const occPct = rec.target.occupancyRatio === null ? null : Math.round(rec.target.occupancyRatio * 100);
  const occLabel = occPct === null ? '' : `${occPct}% agora · `;
  const distStr = Number.isInteger(rec.roadDistanceKm)
    ? `${rec.roadDistanceKm} km`
    : `${rec.roadDistanceKm.toFixed(1).replace('.', ',')} km`;
  const surface = roadSurfaceShortLabel(rec.roadSurface);
  const routeDetail = `${distStr} / ~${rec.travelTimeMin} min ${surface}`;

  if (rec.dailyQuotaRatio !== null && rec.remainingDailyQuota !== null) {
    const quotaPct = Math.round(rec.dailyQuotaRatio * 100);
    return `Sugerir ${rec.target.name}, se o destino aceitar (${occLabel}cota hoje ${quotaPct}%, restam ${rec.remainingDailyQuota} · ${routeDetail})`;
  }

  return `Sugerir ${rec.target.name}, se o destino aceitar (${occLabel}${routeDetail})`;
}
