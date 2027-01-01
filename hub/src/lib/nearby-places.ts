/**
 * Motor de proximidade turística "Na região agora" (PROX-01) — spec
 * `docs/contracts/nearby-attractions.md`.
 *
 * Expõe ao turista o cálculo que a trava ecológica AUD-4 já faz internamente:
 * mesma matriz viária (`jalapao-roads.ts`), mesmos filtros duros (CLPI,
 * `barreira_controle`, `status=active`), mesmo motor `resolveRoadTravel`.
 * Descoberta e redirecionamento são dois modos do mesmo motor — aqui com
 * tetos próprios de descoberta (≤60 km/≤90 min) e filtro `same-type` relaxado.
 *
 * Salvaguardas estruturais:
 * - ZERO geo público: `NearbyPlaceView` nunca carrega latitude/longitude,
 *   ids internos de visitas, tablet_id ou tokens (P4).
 * - Âncora é sempre o atrativo (slug), nunca geolocalização do turista (P8).
 * - Listar ≠ recomendar: o painel mostra a região com faixas de fluxo,
 *   sem "vá para X" — anti-concentração por design (§1-3 da spec).
 * - Janelas em BRT (`America/Sao_Paulo`); armazenamento UTC (§1-8).
 */

import {
  resolveCanonicalRoadSlug,
  resolveRoadTravel,
  JALAPAO_ROAD_SEGMENTS,
  type RoadSegment,
  type RoadTravelEstimate,
} from './jalapao-roads';
import {
  JALAPAO_PLACE_CLUSTER_ENTRIES,
  clusterLabel,
  type PlaceClusterEntry,
  type VisitWindowHint,
} from './jalapao-clusters';
import { resolveCommunityApprovalStatus } from './ecological-redirect';
import type { Place, PlaceWithStats } from './types';
import type { SituationLevel } from './public-attractions';
import { PB_URL } from './pb';

// ── Constantes do contrato (§4 — nunca misturar modos) ─────────────────────

/** Teto de estrada do modo descoberta ("combina no mesmo dia-agora"). */
export const MAX_DISCOVERY_ROAD_KM = 60;
/** Teto de tempo 4x4 do modo descoberta. */
export const MAX_DISCOVERY_TRAVEL_MIN = 90;
/** Tetos do modo suggest — herdados da trava AUD-4. */
export const MAX_SUGGEST_ROAD_KM = 35;
export const MAX_SUGGEST_TRAVEL_MIN = 60;
/** Gates AUD-4 do modo suggest: cota ≤80%, ocupação <70%. */
export const MAX_SUGGEST_DAILY_QUOTA_RATIO = 0.8;
export const MAX_SUGGEST_OCCUPANCY_RATIO = 0.7;
/** Tolerância de entrada da IN 02/2024 (min). */
export const ENTRY_TOLERANCE_MIN = 15;

export type NearbyMode = 'discovery' | 'suggest';

export type NearbyOperatingState = 'open' | 'paused' | 'full' | 'closed' | 'unknown';
export type NearbyFlowBand = 'calm' | 'moderate' | 'busy' | 'at_limit' | 'unknown';

/** Projeção pública sanitizada — espelho de `QueuePositionView` (§3 da spec). */
/**
 * URL publica da miniatura do atrativo (IMG-1). O arquivo vive no PocketBase
 * e herda a regra de leitura publica de `places` — mesma disciplina P4:
 * so chega aqui o que ja passou pelo filtro publico de `fetchActivePlaces`.
 * Degradacao honesta: sem foto cadastrada → null, a UI omite a miniatura.
 */
function buildPlaceImageUrl(place: { id: string; image?: string | null }): string | null {
  if (!place.image) return null;
  return `${PB_URL}/api/files/places/${place.id}/${encodeURIComponent(place.image)}?thumb=160x160`;
}

export interface NearbyPlaceView {
  placeId: string;
  name: string;
  /** URL publica da miniatura 160px (IMG-1) — null quando o atrativo nao tem foto. */
  imageUrl: string | null;
  type: Place['type'];
  region: string;
  roadDistanceKm: number;
  travelTimeMin: number;
  surface: RoadTravelEstimate['surface'];
  routeSource: RoadTravelEstimate['routeSource'];
  operatingState: NearbyOperatingState;
  /** Interno do modo suggest (gates AUD-4). A UI NÃO pinta por ele — usa `situation`. */
  flowBand: NearbyFlowBand;
  /**
   * Mesma situação da lista, do detalhe e do telão (computeSituation).
   * Sem situação calculada pelo chamador → 'sem_registro' (nunca "livre" por omissão).
   */
  situation: SituationLevel;
  /** Distância em linha reta (km, 1 casa). Calculada no servidor: a view nunca leva coordenadas (P4). */
  straightKm: number | null;
  /**
   * A distância/tempo pela estrada só é mostrada quando vem da matriz curada e
   * é coerente (estrada ≥ linha reta). Estimativa por coordenadas ou trecho
   * incoerente → "tempo pela estrada indisponível".
   */
  roadReliable: boolean;
  /** Rótulo legível em português (contrato da API). A tela monta o seu por `lastEntry`/`nightExclusive`. */
  window: string | null;
  /** Fim da entrada de hoje ("17:30", BRT), ou null sem janela declarada. */
  lastEntry: string | null;
  nightExclusive: boolean;
  meta: {
    source_role: 'sistema';
    source_label: 'Cálculo operacional';
    verification_level: 'none';
    updated_at: string;
    update_cadence: 'realtime';
    stale_after: string;
  };
}

export interface NearbyRegionEnvelope {
  region: { cluster_id: string; label: string } | null;
  anchor: {
    placeId: string;
    name: string;
    operatingState: NearbyOperatingState;
    flowBand: NearbyFlowBand;
    situation: SituationLevel;
  };
  places: NearbyPlaceView[];
  generatedAtIso: string;
  updatedAtIso: string;
}

export interface NearbyOptions {
  mode?: NearbyMode;
  now?: Date;
  roadSegments?: RoadSegment[];
  clusterEntries?: PlaceClusterEntry[];
  /** placeId → situação da lista (buildSituationMap). Sem entrada → 'sem_registro'. */
  situations?: Readonly<Record<string, { level: SituationLevel }>>;
}

// ── Distância em linha reta ────────────────────────────────────────────────

/** Haversine em km (1 casa). null sem coordenadas válidas. */
export function straightLineKm(
  a: { latitude?: number | null; longitude?: number | null },
  b: { latitude?: number | null; longitude?: number | null },
): number | null {
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!ok(a.latitude) || !ok(a.longitude) || !ok(b.latitude) || !ok(b.longitude)) return null;
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const q =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(q)) * 10) / 10;
}

/**
 * Estrada só vale quando vem da matriz curada e não é menor que a linha reta
 * (tolerância de 2% para arredondamento). Ex. real: Buritis→Macaúbas, 9,5 km
 * pela matriz contra 12,1 km em linha reta — trecho em revisão, não exibir.
 */
export function isRoadReliable(
  routeSource: RoadTravelEstimate['routeSource'],
  roadKm: number,
  straightKm: number | null,
): boolean {
  if (routeSource !== 'curated_matrix') return false;
  if (straightKm === null) return true;
  return roadKm >= straightKm * 0.98;
}

// ── Helpers BRT ────────────────────────────────────────────────────────────

/** Minutos desde meia-noite em America/Sao_Paulo. */
export function minutesSinceMidnightBRT(d: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(s.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

// ── Derivações de estado (interim — §6 da spec) ────────────────────────────

/**
 * Janela de entrada vigente derivada de `capacityShifts` (IN 02/2024).
 * Retorna o fim de entrada mais tarde do dia (min BRT) e o rótulo legível,
 * ou null quando não há janela declarada (omissão honesta).
 */
export function deriveEntryWindow(place: PlaceWithStats): {
  lastEntryEndMin: number | null;
  label: string | null;
} {
  const shifts = place.capacityShifts ?? [];
  let lastEnd: number | null = null;
  for (const s of shifts) {
    const endRaw = s.entry_window?.split('-')[1];
    if (!endRaw) continue;
    const end = parseHHMM(endRaw);
    if (end !== null && (lastEnd === null || end > lastEnd)) lastEnd = end;
  }
  if (lastEnd === null) return { lastEntryEndMin: null, label: null };
  const hh = Math.floor(lastEnd / 60);
  const mm = lastEnd % 60;
  const label = mm === 0 ? `entrada até ${hh}h` : `entrada até ${hh}h${String(mm).padStart(2, '0')}`;
  return { lastEntryEndMin: lastEnd, label };
}

export function deriveOperatingState(
  place: PlaceWithStats,
  nowMinBRT: number,
  travelMin: number,
  lastEntryEndMin: number | null,
): NearbyOperatingState {
  // Cheio: lotação instantânea ou cota diária esgotada.
  if (
    (place.occupancyRatio !== null && place.occupancyRatio >= 1) ||
    (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1)
  ) {
    return 'full';
  }
  // Fechado para entrada: chegada estimada passa do fim da janela + tolerância.
  if (lastEntryEndMin !== null) {
    const arrivalMin = nowMinBRT + travelMin;
    if (arrivalMin > lastEntryEndMin + ENTRY_TOLERANCE_MIN) {
      return 'closed';
    }
  }
  return 'open';
}

export function deriveFlowBand(place: PlaceWithStats): NearbyFlowBand {
  if (
    place.capacityLevel === 'critical' ||
    (place.occupancyRatio !== null && place.occupancyRatio >= 1) ||
    (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 1)
  ) {
    return 'at_limit';
  }
  // Sem capacidade cadastrada não há lotação medida: só a cota diária informa,
  // e o restante não vira "tranquilo" por ausência de dado.
  if (place.occupancyRatio === null) {
    if (place.dailyQuotaRatio !== null && place.dailyQuotaRatio > MAX_SUGGEST_DAILY_QUOTA_RATIO) return 'busy';
    if (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 0.4) return 'moderate';
    return 'unknown';
  }
  if (
    place.capacityLevel === 'warn' ||
    place.occupancyRatio >= MAX_SUGGEST_OCCUPANCY_RATIO ||
    (place.dailyQuotaRatio !== null && place.dailyQuotaRatio > MAX_SUGGEST_DAILY_QUOTA_RATIO)
  ) {
    return 'busy';
  }
  if (place.occupancyRatio >= 0.3 || (place.dailyQuotaRatio !== null && place.dailyQuotaRatio >= 0.4)) {
    return 'moderate';
  }
  return 'calm';
}

// ── Filtro duro (§4 passo 1 — herdado, não reescrito) ──────────────────────

const PUBLIC_VIS_BLOCKLIST = new Set(['restricted_community', 'blocked_private_residence']);

/**
 * Filtro de governança pública sem noção de âncora — compartilhado pelo
 * motor PROX-01 e pela projeção do mapa MAP-01 (mesma fonte, zero divergência).
 */
const SYNTHETIC_NAME_RE =
  /sintetic|\b(?:teste|test|smoke|e2e|dummy|fixture|mock|qa|staging|sandbox)\b|\bmuse\s*20\d{6}\b/i;

/**
 * Oculta registros sintéticos/de teste/homologação das superfícies públicas
 * sem apagar nada do banco (issue #495).
 */
export function isSyntheticPlace(candidate: { id?: string | null; name?: string | null }): boolean {
  const rawName = (candidate.name ?? '').trim();
  if (!rawName) return false;
  const normalized = rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return SYNTHETIC_NAME_RE.test(normalized);
}

export function passesPublicGovernanceFilter(candidate: Place | PlaceWithStats): boolean {
  if (candidate.status !== 'active') return false;
  if (candidate.type === 'barreira_controle') return false;
  if (isSyntheticPlace(candidate)) return false;
  const vis = candidate.public_layer_visibility;
  if (vis && PUBLIC_VIS_BLOCKLIST.has(vis)) return false;
  const managingAuthority =
    'managingAuthority' in candidate ? candidate.managingAuthority : undefined;
  const approval = resolveCommunityApprovalStatus(candidate, managingAuthority);
  if (approval === 'rejected' || approval === 'pending') return false;
  return true;
}

export function passesHardFilter(candidate: PlaceWithStats, anchorId: string): boolean {
  if (candidate.id === anchorId) return false;
  return passesPublicGovernanceFilter(candidate);
}

// ── Motor principal ────────────────────────────────────────────────────────

function clusterEntryFor(
  placeName: string,
  entries: PlaceClusterEntry[],
): PlaceClusterEntry | null {
  const slug = resolveCanonicalRoadSlug(placeName);
  return entries.find((e) => e.place_slug === slug) ?? null;
}

/**
 * Resolve a lista pública de atrativos da região da âncora.
 *
 * Precedência (§4 da spec): filtro duro → cluster → viagem → janela → modo.
 * `discovery`: cross-type, sem gate de cota, teto 60km/90min, ordena por tempo.
 * `suggest`: aplica gates AUD-4 (cota ≤80%, ocupação <70%), teto 35km/60min,
 * ordena pelo score anti-concentração — ainda lista, nunca direciona.
 */
export function resolveNearbyPlaces(
  anchor: PlaceWithStats,
  candidates: PlaceWithStats[],
  options: NearbyOptions = {},
): NearbyPlaceView[] {
  const mode = options.mode ?? 'discovery';
  const now = options.now ?? new Date();
  const segments = options.roadSegments ?? JALAPAO_ROAD_SEGMENTS;
  const entries = options.clusterEntries ?? JALAPAO_PLACE_CLUSTER_ENTRIES;

  const anchorEntry = clusterEntryFor(anchor.name, entries);
  // Âncora sem cluster declarado → omissão honesta (§2.1 regras da tabela).
  if (!anchorEntry) return [];

  const nowMinBRT = minutesSinceMidnightBRT(now);
  const maxKm = mode === 'discovery' ? MAX_DISCOVERY_ROAD_KM : MAX_SUGGEST_ROAD_KM;
  const maxMin = mode === 'discovery' ? MAX_DISCOVERY_TRAVEL_MIN : MAX_SUGGEST_TRAVEL_MIN;

  const nowIso = now.toISOString();
  const staleIso = new Date(now.getTime() + 5 * 60_000).toISOString();

  const out: Array<{ view: NearbyPlaceView; score: number | null }> = [];

  for (const candidate of candidates) {
    if (!passesHardFilter(candidate, anchor.id)) continue;

    const candEntry = clusterEntryFor(candidate.name, entries);
    if (!candEntry) continue; // sem cluster → omissão honesta

    const travel = resolveRoadTravel(anchor, candidate, segments);
    if (!travel) continue;

    const sameCluster = candEntry.cluster_id === anchorEntry.cluster_id;
    if (!sameCluster) {
      // Cross-cluster só com segmento curado direto ligando os clusters (§4 passo 2).
      if (travel.routeSource !== 'curated_matrix') continue;
    }
    if (travel.roadDistanceKm > maxKm || travel.travelTimeMin > maxMin) continue;

    const { lastEntryEndMin, label: windowLabel } = deriveEntryWindow(candidate);
    const nightExclusive = candEntry.visit_window_hint === 'night_exclusive';

    // Modo suggest: gates AUD-4 (a descoberta mostra a faixa, não esconde).
    if (mode === 'suggest') {
      if (
        candidate.capacity_total <= 0 ||
        candidate.occupancyRatio === null ||
        candidate.occupancyRatio >= MAX_SUGGEST_OCCUPANCY_RATIO
      ) continue;
      if (
        candidate.dailyQuotaRatio !== null &&
        candidate.dailyQuotaRatio > MAX_SUGGEST_DAILY_QUOTA_RATIO
      ) continue;
      // night_exclusive nunca é sugestão para não-hóspede (salvaguarda P6).
      if (nightExclusive) continue;
    }

    const operatingState = deriveOperatingState(candidate, nowMinBRT, travel.travelTimeMin, lastEntryEndMin);
    const flowBand = deriveFlowBand(candidate);
    const straightKm = straightLineKm(anchor, candidate);

    // Score anti-concentração da trava (0,4·cota + 0,35·tempo + 0,25·ocupação) — só no suggest.
    let score: number | null = null;
    if (mode === 'suggest') {
      const quota = candidate.dailyQuotaRatio ?? 0;
      const timeNorm = Math.min(1, travel.travelTimeMin / MAX_SUGGEST_TRAVEL_MIN);
      score = 0.4 * quota + 0.35 * timeNorm + 0.25 * (candidate.occupancyRatio ?? 0);
    }

    out.push({
      score,
      view: {
        placeId: candidate.id,
        name: candidate.name,
        imageUrl: buildPlaceImageUrl(candidate),
        type: candidate.type,
        region: clusterLabel(candEntry.cluster_id),
        roadDistanceKm: travel.roadDistanceKm,
        travelTimeMin: travel.travelTimeMin,
        surface: travel.surface,
        routeSource: travel.routeSource,
        operatingState,
        flowBand,
        situation: options.situations?.[candidate.id]?.level ?? 'sem_registro',
        straightKm,
        roadReliable: isRoadReliable(travel.routeSource, travel.roadDistanceKm, straightKm),
        window: nightExclusive ? 'banho noturno — só hóspedes' : windowLabel,
        lastEntry: lastEntryEndMin === null ? null : `${String(Math.floor(lastEntryEndMin / 60)).padStart(2, '0')}:${String(lastEntryEndMin % 60).padStart(2, '0')}`,
        nightExclusive,
        meta: {
          source_role: 'sistema',
          source_label: 'Cálculo operacional',
          verification_level: 'none',
          updated_at: nowIso,
          update_cadence: 'realtime',
          stale_after: staleIso,
        },
      },
    });
  }

  // Ordenação (§4 passo 5): discovery por tempo asc; suggest por score asc.
  out.sort((a, b) => {
    if (mode === 'suggest') {
      return (a.score ?? 99) - (b.score ?? 99);
    }
    const dt = a.view.travelTimeMin - b.view.travelTimeMin;
    if (dt !== 0) return dt;
    const dk = a.view.roadDistanceKm - b.view.roadDistanceKm;
    if (dk !== 0) return dk;
    return a.view.name.localeCompare(b.view.name, 'pt-BR');
  });

  return out.map((o) => o.view);
}

/** Envelope completo do endpoint `/api/fila/regiao` (§3/§5.1 da spec). */
export function buildNearbyEnvelope(
  anchor: PlaceWithStats,
  candidates: PlaceWithStats[],
  options: NearbyOptions = {},
): NearbyRegionEnvelope {
  const now = options.now ?? new Date();
  const entries = options.clusterEntries ?? JALAPAO_PLACE_CLUSTER_ENTRIES;
  const anchorEntry = clusterEntryFor(anchor.name, entries);
  const places = resolveNearbyPlaces(anchor, candidates, options);
  const nowMinBRT = minutesSinceMidnightBRT(now);
  const { lastEntryEndMin } = deriveEntryWindow(anchor);
  const iso = now.toISOString();

  return {
    region: anchorEntry
      ? { cluster_id: anchorEntry.cluster_id, label: clusterLabel(anchorEntry.cluster_id) }
      : null,
    anchor: {
      placeId: anchor.id,
      name: anchor.name,
      operatingState: deriveOperatingState(anchor, nowMinBRT, 0, lastEntryEndMin),
      flowBand: deriveFlowBand(anchor),
      situation: options.situations?.[anchor.id]?.level ?? 'sem_registro',
    },
    places,
    generatedAtIso: iso,
    updatedAtIso: iso,
  };
}
