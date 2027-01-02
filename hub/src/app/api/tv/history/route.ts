/**
 * GET /api/tv/history — histórico de chegadas dos últimos 30 dias (BRT) para
 * as cenas de origem e fluxo do telão (/tv), lido pelo servidor.
 */

import { NextResponse } from 'next/server';
import { fetchActivePlaces } from '@/lib/places-service';
import { fetchArrivalHistory } from '@/lib/tv-history';
import { selectTvPlaces } from '@/lib/tv-server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    const { places } = selectTvPlaces(await fetchActivePlaces({ strict: true }));
    const arrivals = await fetchArrivalHistory(
      places.map((p) => ({ id: p.id, name: p.name })),
    );
    const shownIds = new Set(places.map((p) => p.id));
    return NextResponse.json(
      { generatedAt: new Date().toISOString(), arrivals: arrivals.filter((a) => shownIds.has(a.placeId)) },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json(
      { error: 'tv_history_unavailable', arrivals: [] },
      { status: 503, headers: NO_STORE },
    );
  }
}
