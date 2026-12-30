import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE, isReauthFresh } from '@/lib/auth';
import { contribConfig } from '@/lib/contrib/config';
import {
  MOD_ACTIONS,
  MOD_STATUSES,
  ModError,
  REJECT_REASONS,
  listForModeration,
  moderate,
  type ModAction,
  type ModStatus,
} from '@/lib/contrib/moderation';
import { isRecordId } from '@/lib/contrib/store';
import type { RejectReason } from '@/lib/contrib/rules';
import { painelAccess } from '@/lib/painel-access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function access(req: NextRequest) {
  return painelAccess(req.cookies.get(AUTH_COOKIE)?.value, Math.floor(Date.now() / 1000));
}

/** GET /api/painel/contribuicoes?status=recebida — fila de moderação. */
export async function GET(req: NextRequest) {
  const a = access(req);
  if (a.kind !== 'ok') return NextResponse.json({ code: a.kind }, { status: a.kind === 'login' ? 401 : 403 });
  const st = (req.nextUrl.searchParams.get('status') ?? 'recebida') as ModStatus;
  if (!MOD_STATUSES.includes(st)) return NextResponse.json({ code: 'status' }, { status: 400 });
  try {
    return NextResponse.json(await listForModeration(a.session.token, st), { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ code: 'pocketbase' }, { status: 502 });
  }
}

/** POST /api/painel/contribuicoes — { id, action, reason? } */
export async function POST(req: NextRequest) {
  const a = access(req);
  if (a.kind !== 'ok') return NextResponse.json({ code: a.kind }, { status: a.kind === 'login' ? 401 : 403 });
  // LGPD-8: moderação é ação sensível (publica/recusa foto de visitante).
  // Sessão autenticada há mais de REAUTH_MAX_AGE_S precisa de novo login
  // (senha + MFA quando ativo) antes de moderar; leitura segue na sessão.
  if (!isReauthFresh(a.session, Math.floor(Date.now() / 1000))) {
    return NextResponse.json({ code: 'reautenticacao' }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown; reason?: unknown } | null;
  const id = body?.id;
  const action = body?.action as ModAction;
  const reason = (body?.reason ?? null) as RejectReason | null;
  if (!isRecordId(id) || !MOD_ACTIONS.includes(action) || (reason !== null && !REJECT_REASONS.includes(reason))) {
    return NextResponse.json({ code: 'formulario' }, { status: 400 });
  }
  try {
    const r = await moderate(a.session.token, a.session.model.id, id, action, reason, contribConfig()?.visionApiKey ?? null);
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ModError) return NextResponse.json({ code: e.code }, { status: e.http });
    return NextResponse.json({ code: 'pocketbase' }, { status: 502 });
  }
}
