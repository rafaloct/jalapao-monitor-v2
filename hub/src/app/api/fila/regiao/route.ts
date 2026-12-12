/**
 * GET /api/fila/regiao — atrativos da região no visor do turista (PROX-01).
 *
 * Params:
 *   ?place=<slug|nome|id>   → atrativo âncora (NUNCA coordenada — P8)
 *   &mode=discovery|suggest → discovery (default) lista a região; suggest
 *                             aplica os gates AUD-4 ("para onde agora")
 *
 * Resposta: `NearbyRegionEnvelope` — projeção sanitizada `NearbyPlaceView`
 * (nunca latitude/longitude, ids internos de visitas ou tokens — P4).
 * `Cache-Control: no-store` — dado volátil (mesmo padrão `/api/fila/posicao`).
 */

import { NextResponse } from 'next/server';
import {
  fetchActivePlaces,
  fetchAllPlaceVisits,
  fetchActiveReservations,
  fetchTodayReservations,
  fetchTodayLegacyVisits,
  convertLegacyVisits,
  dropMirroredPlaceVisits,
  filterActiveVisits,
  enrichPlacesWithStats,
  fetchNormativeCapacities,
} from '@/lib/places-service';
import { buildNearbyEnvelope, type NearbyMode } from '@/lib/nearby-places';
import { resolveCanonicalRoadSlug } from '@/lib/jalapao-roads';
import { normalizePlaceSlug } from '@/lib/normative-capacity';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const placeParam = searchParams.get('place');
  const mode: NearbyMode = searchParams.get('mode') === 'suggest' ? 'suggest' : 'discovery';

  if (!placeParam || placeParam.trim().length < 2 || placeParam.length > 120) {
    return NextResponse.json(
      { error: 'place_invalid', places: [] },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const [rawP, normativeCaps, todayPvRaw, activeRes, todayRes, legacy] = await Promise.all([
      fetchActivePlaces(),
      fetchNormativeCapacities(),
      fetchAllPlaceVisits(true),
      fetchActiveReservations(),
      fetchTodayReservations(),
      fetchTodayLegacyVisits(),
    ]);
    const todayPv = dropMirroredPlaceVisits(todayPvRaw, legacy);

    const legacyAsVisits = convertLegacyVisits(legacy, rawP);
    const mergedToday = [...todayPv, ...legacyAsVisits];
    const mergedActive = [...filterActiveVisits(todayPv), ...legacyAsVisits.filter((v) => v.status === 'visiting')];

    const enriched = enrichPlacesWithStats(
      rawP,
      mergedToday,
      mergedActive,
      activeRes,
      todayRes,
      normativeCaps,
    );

    const inputSlug = normalizePlaceSlug(placeParam);
    const inputCanonical = resolveCanonicalRoadSlug(placeParam);
    const anchor = enriched.find(
      (p) =>
        p.id === placeParam.trim() ||
        resolveCanonicalRoadSlug(p.name) === inputCanonical ||
        normalizePlaceSlug(p.name) === inputSlug,
    );

    if (!anchor) {
      return NextResponse.json(
        { error: 'place_not_found', places: [] },
        { status: 404, headers: NO_STORE },
      );
    }

    const envelope = buildNearbyEnvelope(anchor, enriched, { mode });

    // Âncora sem cluster declarado → 404 honesto (spec §5.1: "não existe/sem cluster").
    if (!envelope.region) {
      return NextResponse.json(
        { error: 'place_without_cluster', places: [] },
        { status: 404, headers: NO_STORE },
      );
    }

    return NextResponse.json(envelope, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'lookup_failed', places: [] },
      { status: 502, headers: NO_STORE },
    );
  }
}
