/**
 * GET /api/fila/posicao — posição pública de fila do turista (QUEUE-01).
 *
 * Params (um dos dois modos):
 *   ?token=<queue_token>            → dono do QR do ticket
 *   ?code=G-042&place=<atrativo>    → lookup por código efêmero (sem PII)
 *
 * Resposta: `QueuePositionView` (somente campos agregados/sanitizados —
 * nunca tablet_id, ids internos ou rótulos de outros grupos).
 * `Cache-Control: no-store` — posição é dado volátil (polling 15–30 s).
 */

import { NextResponse } from 'next/server';
import { resolveQueuePosition } from '@/lib/queue-position';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  const code = searchParams.get('code');
  const place = searchParams.get('place');

  try {
    const result = await resolveQueuePosition({ token, code, place });
    return NextResponse.json(result, {
      status: result.status === 'not_found' ? 404 : 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { status: 'not_found', error: 'lookup_failed' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
