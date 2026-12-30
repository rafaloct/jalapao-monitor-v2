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
import { maybeDispatchQueuePushes } from '@/lib/push-queue';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 120, windowMs: 60_000 });

function clientKey(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

export async function GET(req: Request) {
  const verdict = limiter.hit(clientKey(req), Date.now());
  if (!verdict.allowed) {
    return NextResponse.json(
      { status: 'rate_limited', error: 'rate_limited' },
      {
        status: 429,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': String(verdict.retryAfterS) },
      },
    );
  }

  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  const code = searchParams.get('code');
  const place = searchParams.get('place');

  try {
    const result = await resolveQueuePosition({ token, code, place });
    // Push da fila (#324): disparo oportunista com throttle — não há
    // cron/worker no Hub, então a consulta de posição é o relógio que
    // varre as inscrições do dia. Fire-and-forget: a resposta ao turista
    // nunca espera nem quebra por causa do push; sem VAPID é no-op.
    void maybeDispatchQueuePushes();
    return NextResponse.json(result, {
      status: result.status === 'not_found' ? 404 : 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { status: 'not_found', error: 'lookup_failed' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
