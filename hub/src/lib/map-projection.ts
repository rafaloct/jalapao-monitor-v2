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
