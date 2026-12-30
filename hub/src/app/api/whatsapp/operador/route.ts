/**
 * `POST /api/whatsapp/operador` — Agent Bot do Chatwoot → Jalapão Monitor (WA-1).
 *
 * O Chatwoot chama esta rota a cada mensagem na inbox do WhatsApp TrioVia
 * (URL do bot com `?token=<WHATSAPP_BRIDGE_SECRET>`). A rota:
 * - responde 404 quando a ponte não está configurada no ambiente;
 * - recusa (401) sem o segredo certo, comparado em tempo constante;
 * - só aceita a conta e a inbox configuradas;
 * - entrega a decisão a `handleOperatorMessage` (confirmação antes de
 *   gravar, idempotência, auditoria append-only, fallback humano).
 *
 * Sempre 200 para eventos processados ou ignorados, para o Chatwoot não
 * insistir. O corpo da resposta não ecoa texto nem telefone.
 */

import { NextResponse } from 'next/server';

import pb from '@/lib/pb';
import { createRateLimiter } from '@/lib/rate-limit';
import { secretMatches } from '@/lib/whatsapp-operator';
import { handleOperatorMessage } from '@/lib/whatsapp-operator-bridge';
import { whatsappBridgeEnv } from '@/lib/whatsapp-operator-config';
import { createWhatsappBridgeDeps } from '@/lib/whatsapp-operator-store';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const cfg = whatsappBridgeEnv(process.env);
  if (!cfg) return json({ error: 'not_found' }, 404);

  const url = new URL(req.url);
  const given = url.searchParams.get('token') ?? req.headers.get('x-bridge-token');
  if (!secretMatches(given, cfg.secret)) return json({ error: 'unauthorized' }, 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const conv = (body as { conversation?: { id?: unknown } })?.conversation?.id;
  if (!limiter.hit(`conv:${String(conv ?? 'none')}`, Date.now()).allowed) {
    return json({ status: 'ignored', reason: 'rate_limited' }, 200);
  }

  const deps = createWhatsappBridgeDeps(pb, {
    baseUrl: cfg.chatwootUrl,
    accountId: cfg.accountId,
    botToken: cfg.botToken,
  });
  try {
    const result = await handleOperatorMessage(deps, { accountId: cfg.accountId, inboxId: cfg.inboxId }, body);
    return json(result, 200);
  } catch (err) {
    // Sem payload, texto ou telefone no log: só o tipo do erro.
    console.error(`[whatsapp-operador] falha ao processar evento (${err instanceof Error ? err.name : 'erro'})`);
    return json({ status: 'error' }, 500);
  }
}

export async function GET() {
  return json({ error: 'method_not_allowed' }, 405);
}
