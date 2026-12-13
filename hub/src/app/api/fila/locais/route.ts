/**
 * GET /api/fila/locais — atrativos com atividade de fila hoje (BRT).
 * Alimenta o dropdown do lookup `/fila` por código `G-###`.
 * Resposta: `{ places: string[] }` — só nomes públicos de atrativo.
 */

import { NextResponse } from 'next/server';
import pb from '@/lib/pb';
import { todayBRTRange } from '@/lib/tz';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [start, end] = todayBRTRange();
    const rows = await pb.collection('visits').getFullList<{ atrativo: string }>({
      filter: `arrival_time >= "${start}" && arrival_time <= "${end}"`,
      fields: 'atrativo',
    });
    const places = Array.from(
      new Set(rows.map((r) => r.atrativo).filter(Boolean)),
    ).sort();
    return NextResponse.json(
      { places },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { places: [] },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
