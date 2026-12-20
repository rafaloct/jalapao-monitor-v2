/**
 * `/api/ativacao` — resgate de chave de ativação trial/demo (ACT-1).
 *
 * POST { key, deviceLabel } com `Authorization: Bearer <token PocketBase
 * da conta do atrativo>` → vincula a conta ao place da chave em período
 * de teste e devolve { placeId, plan, trialExpiresAt }.
 *
 * O app da Play Store chama esta rota depois do login: sem MDM, sem
 * instalar nada no local. A chave em claro nunca é guardada nem logada;
 * o lookup é por hash (lib/activation-key) com a conta de serviço do
 * Hub, cuja regra no PocketBase é só leitura de `activation_keys` e
 * escrita de resgate/auditoria (migration 1799100000).
 *
 * Erros são genéricos (`activation_denied`) para não virar oráculo de
 * enumeração; o motivo detalhado vai só para `activation_events`.
 * Rate-limit curto por IP: chave tem 75 bits, mas demo day é presencial
 * e ninguém digita 10 chaves por minuto legitimamente.
 */

import { NextResponse } from 'next/server';
import {
  candidateHashes,
  evaluateRedemption,
  keyPrefix,
  normalizeActivationKey,
  type ActivationKeyRecord,
  type ActivationRedemptionRecord,
} from '@/lib/activation-key';
import pb, { PB_URL } from '@/lib/pb';
import { corsHeadersFor } from '@/lib/operator-cors';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

function clientKey(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

// CORS: o Flutter Web do operador pode viver em triovia.org/app e chamar
// esta rota cross-origin com Authorization (allowlist em operator-cors).
function json(
  req: Request,
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...corsHeadersFor(req.headers.get('origin'), process.env),
      ...extraHeaders,
    },
  });
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeadersFor(req.headers.get('origin'), process.env),
  });
}

interface AuthUser {
  id: string;
  place_id?: string;
}

/** Confirma o token do chamador no PocketBase; nunca confia em claim solto. */
async function verifyUser(req: Request): Promise<AuthUser | null> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const res = await fetch(`${PB_URL.replace(/\/$/, '')}/api/collections/users/auth-refresh`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { record?: { id?: unknown; place_id?: unknown } };
    if (typeof body.record?.id !== 'string') return null;
    return {
      id: body.record.id,
      place_id: typeof body.record.place_id === 'string' ? body.record.place_id : undefined,
    };
  } catch {
    return null;
  }
}

async function audit(event: string, fields: Record<string, string>) {
  try {
    await pb.collection('activation_events').create({ event, ...fields });
  } catch {
    // Auditoria não pode derrubar o resgate; falha fica no log do Hub.
    console.error('[ativacao] falha ao gravar evento de auditoria', event);
  }
}

/** Saúde da rota (alcance/monitor); resgate é só POST autenticado. */
export async function GET(req: Request) {
  return json(req, { status: 'ok', redeem: 'POST com Authorization da conta' }, 200);
}

export async function POST(req: Request) {
  const verdict = limiter.hit(clientKey(req), Date.now());
  if (!verdict.allowed) {
    return json(req, { error: 'rate_limited' }, 429, { 'Retry-After': String(verdict.retryAfterS) });
  }
  const user = await verifyUser(req);
  if (!user) return json(req, { error: 'unauthorized' }, 401);

  let payload: { key?: unknown; deviceLabel?: unknown };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return json(req, { error: 'activation_denied' }, 400);
  }
  const compact = normalizeActivationKey(payload.key);
  const deviceLabel =
    typeof payload.deviceLabel === 'string' && payload.deviceLabel.trim()
      ? payload.deviceLabel.trim().slice(0, 64)
      : 'app';
  if (!compact) {
    await audit('denied', { reason: 'bad_format', user_id: user.id });
    return json(req, { error: 'activation_denied' }, 400);
  }

  const pepper = process.env.ACTIVATION_KEY_PEPPER || null;
  let key: ActivationKeyRecord | null = null;
  try {
    for (const hash of candidateHashes(compact, pepper)) {
      const found = await pb
        .collection('activation_keys')
        .getList<ActivationKeyRecord>(1, 1, { filter: `key_hash = "${hash}"` });
      if (found.items[0]) {
        key = found.items[0];
        break;
      }
    }
  } catch {
    return json(req, { error: 'activation_unavailable' }, 503);
  }

  const now = new Date();
  let redemptions: ActivationRedemptionRecord[] = [];
  if (key) {
    try {
      redemptions = await pb
        .collection('activation_redemptions')
        .getFullList<ActivationRedemptionRecord>({ filter: `key_id = "${key.id}"` });
    } catch {
      return json(req, { error: 'activation_unavailable' }, 503);
    }
  }

  const decision = evaluateRedemption({
    key,
    redemptions,
    userId: user.id,
    userPlaceId: user.place_id,
    deviceLabel,
    now,
  });
  if (!decision.allowed || !key) {
    await audit('denied', {
      key_prefix: keyPrefix(compact),
      key_id: key?.id ?? '',
      place_id: key?.place_id ?? '',
      user_id: user.id,
      reason: decision.allowed ? 'not_found' : decision.reason,
    });
    return json(req, { error: 'activation_denied' }, 400);
  }

  if (!decision.idempotent) {
    try {
      await pb.collection('activation_redemptions').create({
        key_id: key.id,
        user_id: user.id,
        place_id: key.place_id,
        device_label: deviceLabel,
        status: 'active',
        redeemed_at: now.toISOString(),
        trial_expires_at: decision.trialExpiresAt,
        last_seen_at: now.toISOString(),
      });
    } catch {
      // Corrida no índice único (mesmo aparelho resgatando 2×): o
      // resgate já existe; responde como idempotente.
      const again = await pb
        .collection('activation_redemptions')
        .getFullList<ActivationRedemptionRecord>({
          filter: `key_id = "${key.id}" && user_id = "${user.id}" && device_label = "${deviceLabel.replace(/"/g, '')}"`,
        })
        .catch(() => []);
      if (!again[0]) return json(req, { error: 'activation_unavailable' }, 503);
    }
  }
  // Vincula a conta ao place (users.place_id) para as regras por-place
  // reconhecerem o trial. A regra do PocketBase (1799200000) só aceita
  // isto da conta de serviço, só neste campo e só sem vínculo anterior
  // (ou com o mesmo) — nunca captura conta de outro atrativo. Se
  // falhar, o resgate já existe e a repetição idempotente tenta de novo.
  if (user.place_id !== key.place_id) {
    try {
      await pb.collection('users').update(user.id, { place_id: key.place_id });
    } catch {
      return json(req, { error: 'activation_unavailable' }, 503);
    }
  }
  await audit('redeemed', {
    key_prefix: key.key_prefix,
    key_id: key.id,
    place_id: key.place_id,
    user_id: user.id,
    reason: decision.idempotent ? 'idempotent' : '',
  });
  return json(
    req,
    { placeId: key.place_id, plan: key.plan, trialExpiresAt: decision.trialExpiresAt },
    200,
  );
}
