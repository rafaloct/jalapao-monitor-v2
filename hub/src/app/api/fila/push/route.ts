/**
 * Inscrição de Web Push da fila do turista (issue #324).
 *
 * - `GET`    → `{ enabled, publicKey }`: a página só oferece push real
 *              quando o servidor tem VAPID + conta de serviço configurados.
 * - `POST`   → grava/atualiza a inscrição (endpoint + chaves + token
 *              hasheado) via conta de serviço. Sem push configurado,
 *              responde `{ enabled: false }` sem erro — degrada para o
 *              alerta local atual da página.
 * - `DELETE` → remove a inscrição pelo endpoint. Idempotente: desativar
 *              duas vezes, ou sem push configurado, continua sucesso.
 *
 * Nenhuma resposta expõe inscrição de terceiros nem o token em claro.
 */

import { NextResponse } from 'next/server';

import {
  hashEndpoint,
  parseSubscriptionInput,
  pocketbasePushStore,
  pushEnabled,
} from '@/lib/push-queue';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const NO_STORE = { 'Cache-Control': 'no-store' };

function clientKey(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

function rateLimited(req: Request): NextResponse | null {
  const verdict = limiter.hit(clientKey(req), Date.now());
  if (verdict.allowed) return null;
  return NextResponse.json(
    { enabled: false, error: 'rate_limited' },
    { status: 429, headers: { ...NO_STORE, 'Retry-After': String(verdict.retryAfterS) } },
  );
}

export async function GET() {
  const vapid = pushEnabled(process.env);
  return NextResponse.json(
    { enabled: !!vapid, publicKey: vapid?.publicKey ?? null },
    { headers: NO_STORE },
  );
}

export async function POST(req: Request) {
  const limited = rateLimited(req);
  if (limited) return limited;

  const vapid = pushEnabled(process.env);
  if (!vapid) {
    return NextResponse.json({ enabled: false, subscribed: false }, { headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ enabled: true, error: 'invalid_body' }, { status: 400, headers: NO_STORE });
  }

  const input = parseSubscriptionInput(body);
  if (!input) {
    return NextResponse.json(
      { enabled: true, error: 'invalid_subscription' },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    await pocketbasePushStore.upsertSubscription(input);
  } catch {
    // PocketBase fora ou collection ainda não migrada: a página mantém o
    // alerta local e avisa o turista com texto honesto.
    return NextResponse.json(
      { enabled: true, subscribed: false, error: 'push_unavailable' },
      { status: 503, headers: NO_STORE },
    );
  }

  return NextResponse.json({ enabled: true, subscribed: true }, { headers: NO_STORE });
}

export async function DELETE(req: Request) {
  const limited = rateLimited(req);
  if (limited) return limited;

  let endpoint = '';
  try {
    const body = (await req.json()) as { endpoint?: unknown };
    endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  } catch {
    endpoint = '';
  }
  if (!endpoint) {
    return NextResponse.json({ enabled: !!pushEnabled(process.env), unsubscribed: true }, { headers: NO_STORE });
  }

  try {
    await pocketbasePushStore.deleteByEndpointHash(hashEndpoint(endpoint));
  } catch {
    // Desativar nunca pode virar erro para o turista: o navegador também
    // cancela a inscrição localmente, e um resíduo no servidor é limpo
    // quando o serviço de push responder 404/410.
  }
  return NextResponse.json(
    { enabled: !!pushEnabled(process.env), unsubscribed: true },
    { headers: NO_STORE },
  );
}
