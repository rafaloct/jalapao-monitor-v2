/**
 * `/api/autocadastro` — reivindicação/criação de perfil pelo dono (AUT-1).
 *
 * POST autenticado (Bearer do PocketBase; conta criada com Google OAuth
 * quando o provedor estiver habilitado no PB, ou e-mail/senha) →
 * reivindicação `pending` em `place_claims`. Place novo nasce `pending`;
 * perfil existente NÃO muda de dono aqui. A alimentação do perfil, o
 * vínculo conta↔place e a chave trial só vêm na aprovação da gestão
 * (`POST /api/autocadastro/aprovar`) — verificação mínima anti-fraude
 * para a captação poder rodar com campanha sem abrir roubo de perfil.
 *
 * Padrão comercial: checkout acumulado TrioVia (repasse 7/15/30d).
 */

import { NextResponse } from 'next/server';
import {
  evaluateClaim,
  isDuplicateSuspect,
  validateAutocadastro,
} from '@/lib/autocadastro';
import { AUTH_COOKIE, decodeSession } from '@/lib/auth';
import pb, { PB_URL } from '@/lib/pb';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 });

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

interface AuthUser {
  id: string;
  email: string;
  verified: boolean;
  place_id?: string;
}

async function verifyUser(req: Request): Promise<AuthUser | null> {
  // Bearer (app/Google OAuth) ou sessão web em cookie httpOnly (conta
  // criada em /api/autocadastro/conta ou login comum).
  let token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    const cookie = req.headers.get('cookie') ?? '';
    const raw = cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${AUTH_COOKIE}=`))
      ?.slice(AUTH_COOKIE.length + 1);
    token = decodeSession(raw ? decodeURIComponent(raw) : null)?.token ?? '';
  }
  if (!token) return null;
  try {
    const res = await fetch(`${PB_URL.replace(/\/$/, '')}/api/collections/users/auth-refresh`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      record?: { id?: unknown; email?: unknown; verified?: unknown; place_id?: unknown };
    };
    if (typeof body.record?.id !== 'string') return null;
    return {
      id: body.record.id,
      email: typeof body.record.email === 'string' ? body.record.email : '',
      verified: body.record.verified === true,
      place_id: typeof body.record.place_id === 'string' ? body.record.place_id : undefined,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  return json(
    {
      status: 'ok',
      cadastro: 'POST autenticado; Google OAuth quando habilitado no PocketBase, ou e-mail/senha',
      payoutPadrao: 'triovia_checkout (repasse 7/15/30 dias)',
    },
    200,
  );
}

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  if (!limiter.hit(ip, Date.now()).allowed) return json({ error: 'rate_limited' }, 429);
  const user = await verifyUser(req);
  if (!user) return json({ error: 'unauthorized' }, 401);

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }
  const validated = validateAutocadastro(payload);
  if (!validated.ok) return json({ error: validated.error, code: validated.code }, 400);
  const input = validated.value;

  try {
    // Place alvo: existente (reivindicação) ou novo pending (criação).
    let placeId = input.placeId;
    let duplicateSuspect = false;
    if (input.mode === 'claim_existing') {
      const place = await pb.collection('places').getOne(placeId as string).catch(() => null);
      if (!place) return json({ error: 'Atrativo não encontrado.', code: 'place_not_found' }, 404);
    } else {
      const existing = await pb
        .collection('places')
        .getList(1, 200, { fields: 'id,name' })
        .catch(() => ({ items: [] as { name?: string }[] }));
      duplicateSuspect = isDuplicateSuspect(
        input.placeName,
        existing.items.map((p) => String(p.name ?? '')),
      );
    }

    const pending = await pb
      .collection('place_claims')
      .getList(1, 1, {
        filter: `user_id = "${user.id}" && status = "pending"`,
      })
      .catch(() => ({ items: [] as unknown[] }));

    const decision = evaluateClaim({
      emailVerified: user.verified,
      alreadyLinkedToOtherPlace: Boolean(user.place_id && user.place_id !== placeId),
      duplicateSuspect,
      hasPendingClaim: pending.items.length > 0,
    });
    if (!decision.allowed) return json({ error: decision.reason }, 409);

    if (input.mode === 'create_new') {
      const created = await pb.collection('places').create({
        name: input.placeName,
        type: input.placeType,
        latitude: 0,
        longitude: 0,
        capacity_total: 0,
        owner_name: input.ownerName,
        contact_phone: input.whatsapp,
        status: 'pending',
        description: '',
        operating_hours: '',
      });
      placeId = created.id;
    }

    const claim = await pb.collection('place_claims').create({
      user_id: user.id,
      place_id: placeId,
      mode: input.mode,
      status: 'pending',
      owner_name: input.ownerName,
      whatsapp: input.whatsapp,
      declared_role: input.declaredRole,
      flags: decision.flags.join(','),
      payout_method: input.payoutMethod,
      payout_term_days: input.payoutTermDays,
    });

    return json(
      {
        claimId: claim.id,
        placeId,
        status: 'pending',
        payoutMethod: input.payoutMethod,
        payoutTermDays: input.payoutTermDays,
        proximoPasso:
          'Verificação da equipe TrioVia pelo WhatsApp informado; aprovado, você recebe a chave trial e assume a alimentação do perfil.',
      },
      201,
    );
  } catch {
    return json({ error: 'autocadastro_unavailable' }, 503);
  }
}
