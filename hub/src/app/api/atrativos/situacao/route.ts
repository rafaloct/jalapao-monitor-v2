/**
 * GET /api/atrativos/situacao — "situação agora" das páginas públicas de
 * atrativos. Payload mínimo para sinal fraco: só id → nível/ocupação/limite/
 * fila agregados dos atrativos que passam na governança pública (CLPI).
 * Nunca carrega coordenadas, ids de visitas, tablet ou nomes de grupos.
 */

import { NextResponse } from 'next/server';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { buildSituationMap } from '@/lib/public-attractions';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    const snap = await loadPublicAttractionsSnapshot();
    return NextResponse.json(
      {
        generatedAt: snap.generatedAt.toISOString(),
        situacoes: buildSituationMap(snap.places, snap.todayVisits, undefined, snap.todayReservations),
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json({ error: 'situacao_indisponivel' }, { status: 502, headers: NO_STORE });
  }
}
