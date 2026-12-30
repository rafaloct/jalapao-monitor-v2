import { NextRequest, NextResponse } from 'next/server';
import PocketBase from 'pocketbase';

import {
  AUTH_COOKIE,
  buildSession,
  encodeSession,
  sessionMaxAgeForRole,
  validateMfaInput,
} from '../../../../../lib/auth';

export const dynamic = 'force-dynamic';

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

/**
 * POST /api/auth/login/mfa — segundo fator do login (LGPD-8).
 *
 * Recebe { otpId, code, mfaId } do desafio devolvido por
 * POST /api/auth/login e conclui a autenticação no PocketBase
 * (`authWithOTP` com `mfaId` no corpo — provado contra PB 0.40.6
 * efêmero). Só então a sessão do Hub é emitida, com `iat` do instante
 * da conclusão (base da reautenticação sensível).
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const { otpId, code, mfaId } = (body ?? {}) as {
    otpId?: unknown;
    code?: unknown;
    mfaId?: unknown;
  };
  const inputError = validateMfaInput(otpId, code, mfaId);
  if (inputError) {
    return NextResponse.json({ error: inputError }, { status: 400 });
  }

  const pb = new PocketBase(PB_URL);
  pb.autoCancellation(false);
  try {
    const auth = await pb
      .collection('users')
      .authWithOTP(otpId as string, (code as string).trim(), {
        body: { mfaId: mfaId as string },
      });
    const nowS = Math.floor(Date.now() / 1000);
    const session = buildSession(pb.authStore.token, auth.record, nowS);
    const res = NextResponse.json({ user: session.model });
    res.cookies.set(AUTH_COOKIE, encodeSession(session), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: sessionMaxAgeForRole(session.model.role),
      path: '/',
    });
    return res;
  } catch {
    // Código errado/expirado/desafio vencido: genérico, sem oráculo.
    return NextResponse.json(
      { error: 'Código inválido ou expirado. Faça login de novo.' },
      { status: 401 },
    );
  }
}
