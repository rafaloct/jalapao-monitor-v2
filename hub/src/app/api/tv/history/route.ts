/**
 * GET /api/tv/history — histórico de chegadas dos últimos 30 dias (BRT) para
 * as cenas de origem e fluxo do telão (/tv), lido pelo servidor.
 */

import { NextResponse } from 'next/server';
import { fetchActivePlaces } from '@/lib/places-service';
import { fetchArrivalHistory } from '@/lib/tv-history';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    const places = await fetchActivePlaces({ strict: true });
    const arrivals = await fetchArrivalHistory(
      places.map((p) => ({ id: p.id, name: p.name })),
    );
    return NextResponse.json(
      { generatedAt: new Date().toISOString(), arrivals },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json(
      { error: 'tv_history_unavailable', arrivals: [] },
      { status: 503, headers: NO_STORE },
    );
  }
}
