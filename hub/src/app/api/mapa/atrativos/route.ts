/**
 * GET /api/mapa/atrativos — marcadores públicos do mapa territorial (MAP-01).
 *
 * Projeção deliberadamente mínima (M2 da spec): id opaco, nome, tipo, slug,
 * lat/lon de atrativos elegíveis, faixa de fluxo e estado ao vivo. Atrativos
 * restricted/community-pending/blocked NUNCA aparecem — regressão CLPI é
 * critério de aceite M1. Geometrias de parque/estradas não passam por aqui:
 * são assets estáticos cacheáveis em `/geo/*.geojson`.
 *
 * `Cache-Control: no-store` — faixas de fluxo são dado volátil.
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
import { buildMapProjectionEnvelope } from '@/lib/map-projection';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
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

    const envelope = buildMapProjectionEnvelope(enriched);
    return NextResponse.json(envelope, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'projection_failed', markers: [] },
      { status: 502, headers: NO_STORE },
    );
  }
}
