/**
 * GET /api/fila/locais — fervedouros ativos para o select do lookup `/fila`.
 * Resposta: `{ places: { name, hasQueueToday }[] }` — só nomes públicos de
 * atrativo e o status do monitor (já registrou visita hoje, BRT via tz.ts).
 * Sem nenhum local, devolve lista vazia com 200: a UI mostra a mensagem de
 * vazio, que é diferente de falha de conexão (503).
 */

import { NextResponse } from 'next/server';
import pb from '@/lib/pb';
import { todayBRTRange } from '@/lib/tz';
import { buildFilaLocais, selectFilaPlaces } from '@/lib/fila-locais';
import { fetchActivePlaces } from '@/lib/places-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [start, end] = todayBRTRange();
    const [active, visits] = await Promise.all([
      fetchActivePlaces({ strict: true }),
      pb.collection('visits').getFullList<{ atrativo: string }>({
        filter: `arrival_time >= "${start}" && arrival_time <= "${end}"`,
        fields: 'atrativo',
      }),
    ]);
    const { names, demo } = selectFilaPlaces(active);
    const places = buildFilaLocais(names, visits.map((v) => v.atrativo).filter(Boolean), demo);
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
