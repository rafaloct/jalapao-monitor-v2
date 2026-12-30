/**
 * `/api/conta` — conta pública da estadia (FOL-01 inc. 5, folio.md §9).
 *
 * GET  ?token=<account_token>            → ContaView sanitizada
 * POST { token, action: 'order.place', service, covers, notes?,
 *        idempotencyKey? }               → ContaOrder criado
 * POST { token, action: 'order.cancel', orderRef } → ContaOrder cancelado
 *
 * O token vai no corpo/query porque é a credencial do link pessoal
 * (mesmo padrão de `/api/fila/posicao`); respostas `no-store` e erros
 * genéricos para token inválido/revogado/expirado (anti-enumeração).
 */

import { NextResponse } from 'next/server';
import {
  ContaError,
  cancelContaOrder,
  placeContaOrder,
  resolveConta,
} from '@/lib/conta';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const readLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
const writeLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

function clientKey(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

export async function GET(req: Request) {
  const verdict = readLimiter.hit(clientKey(req), Date.now());
  if (!verdict.allowed) {
    return json({ status: 'rate_limited', error: 'rate_limited' }, 429, {
      'Retry-After': String(verdict.retryAfterS),
    });
  }
  const token = new URL(req.url).searchParams.get('token');
  try {
    const view = await resolveConta(token);
    return json(view, view.status === 'not_found' ? 404 : 200);
  } catch {
    return json({ status: 'not_found', error: 'lookup_failed' }, 503);
  }
}

export async function POST(req: Request) {
  const verdict = writeLimiter.hit(clientKey(req), Date.now());
  if (!verdict.allowed) {
    return json({ error: 'rate_limited' }, 429, {
      'Retry-After': String(verdict.retryAfterS),
    });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'ORDER_SERVICE_INVALID' }, 422);
  }
  const token = typeof body.token === 'string' ? body.token : null;
  try {
    if (body.action === 'order.place') {
      const order = await placeContaOrder(token, {
        service: String(body.service ?? ''),
        covers: Number(body.covers),
        serviceDate: typeof body.serviceDate === 'string' ? body.serviceDate : null,
        notes: typeof body.notes === 'string' ? body.notes : null,
        idempotencyKey:
          typeof body.idempotencyKey === 'string' ? body.idempotencyKey.slice(0, 128) : null,
      });
      return json({ order }, 201);
    }
    if (body.action === 'order.cancel') {
      const order = await cancelContaOrder(token, String(body.orderRef ?? ''));
      return json({ order }, 200);
    }
    return json({ error: 'ORDER_SERVICE_INVALID' }, 422);
  } catch (err) {
    if (err instanceof ContaError) return json({ error: err.code }, err.httpStatus);
    return json({ error: 'lookup_failed' }, 503);
  }
}
