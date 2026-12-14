/**
 * Projeção pública de marcadores do mapa territorial (MAP-01) — spec
 * `docs/contracts/park-map.md`.
 *
 * DIFERENÇA ESTRUTURAL para o PROX-01: aqui latitude/longitude SÃO expostas —
 * é o propósito do mapa. A proteção não é mais omissão total de geo, é
 * **proteção por classe de visibilidade** (§1 da spec):
 *
 * - Elegibilidade estática curada: `isCuratedMapPlace` (tier-1 OSM/Wikidata —
 *   conhecimento público consolidado) OU `public_layer_visibility=public_approved`
 *   (governança forward-compatible).
 * - Filtro dinâmico de runtime: `passesPublicGovernanceFilter` — mesma fonte
 *   do PROX-01 (status active, nunca barreira, visibilidade restrita/bloqueada
 *   fora, CLPI pendente/rejeitado fora). O memorial Mumbuca só aparece se a
 *   governança CLPI aprovar — hoje pendente, não aparece.
 * - Turista NUNCA é âncora de geo: o mapa centra no atrativo, jamais no
 *   browser (inalterado — P8 do PROX-01, §1 da spec).
 *
 * O payload é deliberadamente mínimo (M2): id opaco, nome, tipo, lat/lon,
 * slug canônico, faixa de fluxo e estado operacional ao vivo — nada de ids
 * internos de visitas, tablets, tokens ou PII.
 */

import {
  passesPublicGovernanceFilter,
  deriveFlowBand,
  deriveOperatingState,
  deriveEntryWindow,
  minutesSinceMidnightBRT,
  type NearbyFlowBand,
  type NearbyOperatingState,
} from './nearby-places';
import { resolveCanonicalRoadSlug } from './jalapao-roads';
import { JALAPAO_PLACE_CLUSTER_ENTRIES } from './jalapao-clusters';
import { isCuratedMapPlace } from './map-public-places';
import type { Place, PlaceWithStats } from './types';
import type { SituationLevel } from './public-attractions';

export const MAP_PROJECTION_SCHEMA = 'geo.map_projection.v1';

export interface MapMarkerProjection {
  placeId: string;
  slug: string;
  name: string;
  type: Place['type'];
  lat: number;
  lon: number;
  clusterId: string | null;
  flowBand: NearbyFlowBand;
  operatingState: NearbyOperatingState;
  /**
   * Cor e rótulo do marcador: a MESMA situação da lista, do detalhe e do
   * telão (computeSituation). Sem situação calculada → 'sem_registro'.
   */
  situation: SituationLevel;
}

export interface MapProjectionEnvelope {
  schema_version: typeof MAP_PROJECTION_SCHEMA;
  generated_at: string;
  markers: MapMarkerProjection[];
}

/**
 * Elegibilidade de marcador = curadoria tier-1 OU aprovação de governança
 * explícita — e SEMPRE o filtro dinâmico de runtime por cima.
 */
export function isMapMarkerEligible(place: PlaceWithStats): boolean {
  if (!passesPublicGovernanceFilter(place)) return false;
  if (place.public_layer_visibility === 'public_approved') return true;
  const slug = resolveCanonicalRoadSlug(place.name);
  return isCuratedMapPlace(slug);
}

function clusterOf(slug: string): string | null {
  return JALAPAO_PLACE_CLUSTER_ENTRIES.find((e) => e.place_slug === slug)?.cluster_id ?? null;
}

/**
 * Projeta os marcadores públicos a partir dos places enriquecidos — pura,
 * sem IO, testável. `now` injetável para janelas/estados determinísticos.
 */
export function projectMapMarkers(
  places: PlaceWithStats[],
  options: { now?: Date; situations?: Readonly<Record<string, { level: SituationLevel }>> } = {},
): MapMarkerProjection[] {
  const now = options.now ?? new Date();
  const nowMinBRT = minutesSinceMidnightBRT(now);
  const out: MapMarkerProjection[] = [];
  for (const p of places) {
    if (!isMapMarkerEligible(p)) continue;
    if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') continue;
    if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
    const slug = resolveCanonicalRoadSlug(p.name);
    // Estado operacional no próprio atrativo: chegada = agora (travel 0),
    // janela normativa do lugar — mesmo motor do PROX-01, zero divergência.
    const { lastEntryEndMin } = deriveEntryWindow(p);
    out.push({
      placeId: p.id,
      slug,
      name: p.name,
      type: p.type,
      lat: p.latitude,
      lon: p.longitude,
      clusterId: clusterOf(slug),
      flowBand: deriveFlowBand(p),
      operatingState: deriveOperatingState(p, nowMinBRT, 0, lastEntryEndMin),
      situation: options.situations?.[p.id]?.level ?? 'sem_registro',
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function buildMapProjectionEnvelope(
  places: PlaceWithStats[],
  options: { now?: Date; situations?: Readonly<Record<string, { level: SituationLevel }>> } = {},
): MapProjectionEnvelope {
  const now = options.now ?? new Date();
  return {
    schema_version: MAP_PROJECTION_SCHEMA,
    generated_at: now.toISOString(),
    markers: projectMapMarkers(places, options),
  };
}

// ── Hospedagem e gastronomia (camada própria, 2026-12-14) ───────────────────
//
// Pousadas e restaurantes não são atrativos (sem situação ao vivo, fora dos
// totais), mas o turista quer ver o mais perto de si. Decisão do mantenedor:
// todo estabelecimento ativo que passa no filtro de governança aparece; os
// que têm coordenada aproximada (o centro da cidade, repetido em vários
// cadastros) ficam fora do mapa até serem corrigidos — senão viram uma pilha
// num ponto só e o "mais perto" mente.

export const HOSPITALITY_MAP_TYPES = ['pousada', 'restaurante'] as const;
export type HospitalityMapType = (typeof HOSPITALITY_MAP_TYPES)[number];

export interface HospitalityMarker {
  placeId: string;
  name: string;
  type: HospitalityMapType;
  lat: number;
  lon: number;
}

/** Mesma coordenada (≈110 m) em pelo menos este número de cadastros = aproximada. */
export const APPROXIMATE_COORD_MIN_SHARED = 3;

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function hasFiniteCoords(p: Place): p is Place & { latitude: number; longitude: number } {
  return (
    typeof p.latitude === 'number' &&
    typeof p.longitude === 'number' &&
    Number.isFinite(p.latitude) &&
    Number.isFinite(p.longitude) &&
    !(p.latitude === 0 && p.longitude === 0)
  );
}

/** Chaves de coordenada repetidas em vários cadastros (qualquer tipo). */
export function approximateCoordinateKeys(
  places: readonly Place[],
  minShared = APPROXIMATE_COORD_MIN_SHARED,
): Set<string> {
  const counts = new Map<string, number>();
  for (const p of places) {
    if (!hasFiniteCoords(p)) continue;
    const k = coordKey(p.latitude, p.longitude);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const out = new Set<string>();
  counts.forEach((n, k) => {
    if (n >= minShared) out.add(k);
  });
  return out;
}

function isHospitalityType(t: string): t is HospitalityMapType {
  return (HOSPITALITY_MAP_TYPES as readonly string[]).includes(t);
}

/** Pousada/restaurante ativo, público e com coordenada própria. */
export function isHospitalityMarkerEligible(place: Place, approximate: ReadonlySet<string>): boolean {
  if (!isHospitalityType(place.type) || place.status !== 'active') return false;
  if (!passesPublicGovernanceFilter(place)) return false;
  if (!hasFiniteCoords(place)) return false;
  return !approximate.has(coordKey(place.latitude, place.longitude));
}

/** Marcadores da camada "Hospedagem e gastronomia" — pura, sem IO. */
export function projectHospitalityMarkers(places: readonly Place[]): HospitalityMarker[] {
  const approximate = approximateCoordinateKeys(places);
  return places
    .filter((p) => isHospitalityMarkerEligible(p, approximate))
    .map((p) => ({
      placeId: p.id,
      name: p.name,
      type: p.type as HospitalityMapType,
      lat: p.latitude as number,
      lon: p.longitude as number,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Pousadas/restaurantes ativos fora do mapa por coordenada aproximada (para o gestor corrigir). */
export function hospitalityNeedingCoordinates(places: readonly Place[]): Place[] {
  const approximate = approximateCoordinateKeys(places);
  return places
    .filter(
      (p) =>
        isHospitalityType(p.type) &&
        p.status === 'active' &&
        (!hasFiniteCoords(p) || approximate.has(coordKey(p.latitude, p.longitude))),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
