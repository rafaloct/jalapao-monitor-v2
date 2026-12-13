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
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { buildSituationMap } from '@/lib/public-attractions';
import { buildMapProjectionEnvelope } from '@/lib/map-projection';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    // Mesma carga e mesma situação da lista (/api/atrativos/situacao): o
    // marcador nunca diz uma coisa e o cartão outra. Carga estrita: servidor
    // fora → 503, nunca marcadores "sem registro" fabricados por falha.
    const snap = await loadPublicAttractionsSnapshot();
    const now = new Date();
    const situations = buildSituationMap(snap.places, snap.todayVisits, now.getTime(), snap.todayReservations);
    const envelope = buildMapProjectionEnvelope(snap.places, { now, situations });
    return NextResponse.json(envelope, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'projection_failed', markers: [] },
      { status: 503, headers: NO_STORE },
    );
  }
}
