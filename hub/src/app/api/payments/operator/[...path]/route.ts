/**
 * `/api/payments/operator/...` — proxy autenticado do Flutter Web do
 * operador para o pay-api (checkout Pix/externo/acumulado, tickets).
 *
 * Por que existe: o navegador não pode chamar o pay-api direto (sem CORS
 * e a `X-Device-Key` viraria segredo público no bundle). Aqui o Bearer é
 * o token PocketBase da conta do posto, conferido no PB (role/place_id do
 * registro fresco, nunca de claim), a rota é allowlist exata
 * (lib/payments-operator) e a chave é injetada server-side.
 *
 * Fail-closed: sem `PAY_API_DEVICE_KEY` no ambiente do Hub, responde 503
 * — checkout web indisponível é melhor que checkout sem autenticação.
 * Deploy desta rota é gate de produção (não sobe com o merge).
 */

import { NextResponse } from 'next/server';
import { corsHeadersFor } from '@/lib/operator-cors';
import { PAY_API_TIMEOUT_MS, payApiBaseUrl } from '@/lib/pay-api';
import {
  matchOperatorRoute,
  operatorPlaceScope,
  placeInScope,
  type OperatorUser,
} from '@/lib/payments-operator';
import { PB_URL } from '@/lib/pb';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 64 * 1024;

function json(
  req: Request,
  body: unknown,
  status: number,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...corsHeadersFor(req.headers.get('origin'), process.env),
    },
  });
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeadersFor(req.headers.get('origin'), process.env),
  });
}

async function verifyUser(req: Request): Promise<OperatorUser | null> {
  const token = (req.headers.get('authorization') ?? '')
    .replace(/^Bearer\s+/i, '')
    .trim();
  if (!token) return null;
  try {
    const res = await fetch(
      `${PB_URL.replace(/\/$/, '')}/api/collections/users/auth-refresh`,
      {
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      record?: { id?: unknown; role?: unknown; place_id?: unknown };
    };
    if (typeof body.record?.id !== 'string') return null;
    return {
      id: body.record.id,
      role: typeof body.record.role === 'string' ? body.record.role : undefined,
      place_id:
        typeof body.record.place_id === 'string' && body.record.place_id
          ? body.record.place_id
          : undefined,
    };
  } catch {
    return null;
  }
}

async function upstream(
  method: string,
  pathWithQuery: string,
  body: string | undefined,
): Promise<{ status: number; payload: unknown }> {
  const key = process.env.PAY_API_DEVICE_KEY;
  if (!key) return { status: 503, payload: { error: 'payments_unavailable' } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAY_API_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${payApiBaseUrl(process.env)}${pathWithQuery}`,
      {
        method,
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          'X-Device-Key': key,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body,
      },
    );
    const text = await res.text();
    let payload: unknown = { error: 'pay_api_error' };
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      // corpo não-JSON do upstream vira erro genérico, sem ecoar conteúdo
    }
    return { status: res.status, payload };
  } catch {
    return { status: 502, payload: { error: 'pay_api_unreachable' } };
  } finally {
    clearTimeout(timer);
  }
}

async function handle(
  req: Request,
  segments: string[],
): Promise<NextResponse> {
  const route = matchOperatorRoute(req.method, segments);
  if (!route) return json(req, { error: 'not_found' }, 404);

  const user = await verifyUser(req);
  if (!user) return json(req, { error: 'unauthorized' }, 401);
  const scope = operatorPlaceScope(user);
  if (scope === undefined) return json(req, { error: 'forbidden' }, 403);

  const url = new URL(req.url);
  let rawBody: string | undefined;
  let parsed: Record<string, unknown> = {};
  if (req.method === 'POST') {
    rawBody = await req.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return json(req, { error: 'payload_too_large' }, 413);
    }
    try {
      const value = rawBody ? JSON.parse(rawBody) : {};
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      return json(req, { error: 'invalid_json' }, 400);
    }
  }

  // Escopo de place conforme a origem do place na rota.
  if (route.placeFrom === 'body' && !placeInScope(scope, parsed.place_id)) {
    return json(req, { error: 'forbidden_place' }, 403);
  }
  if (
    route.placeFrom === 'query' &&
    !placeInScope(scope, url.searchParams.get('place_id'))
  ) {
    return json(req, { error: 'forbidden_place' }, 403);
  }
  if (route.placeFrom === 'path' && !placeInScope(scope, segments[2])) {
    return json(req, { error: 'forbidden_place' }, 403);
  }
  if (route.placeFrom === 'order_ref' && scope !== null) {
    // Confere o dono da ordem antes de ler/confirmar: busca upstream e
    // compara o place_id — ordem de outro atrativo é 403, sem vazar dados.
    const orderRef = segments[1];
    const probe = await upstream('GET', `/orders/${orderRef}`, undefined);
    if (probe.status !== 200) {
      return json(req, probe.payload, probe.status);
    }
    const placeId = (probe.payload as { place_id?: unknown }).place_id;
    if (!placeInScope(scope, placeId)) {
      return json(req, { error: 'forbidden_place' }, 403);
    }
    if (route.kind === 'get_order') return json(req, probe.payload, 200);
  }
  // verify_ticket: o payload assinado carrega o place; a verificação
  // criptográfica é do pay-api. Operador vinculado só verifica ticket do
  // próprio place quando o payload declara place_id legível; sem ele, o
  // pay-api decide pela assinatura (não há vazamento de dado de outro
  // atrativo além de válido/inválido).
  if (
    route.placeFrom === 'ticket_payload' &&
    scope !== null &&
    typeof parsed.place_id === 'string' &&
    !placeInScope(scope, parsed.place_id)
  ) {
    return json(req, { error: 'forbidden_place' }, 403);
  }

  const query = url.searchParams.toString();
  const result = await upstream(
    req.method,
    `${route.upstreamPath}${query ? `?${query}` : ''}`,
    rawBody,
  );
  return json(req, result.payload, result.status);
}

export async function GET(
  req: Request,
  ctx: { params: { path: string[] } },
) {
  return handle(req, ctx.params.path ?? []);
}

export async function POST(
  req: Request,
  ctx: { params: { path: string[] } },
) {
  return handle(req, ctx.params.path ?? []);
}
