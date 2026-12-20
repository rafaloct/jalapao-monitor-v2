import { NextRequest, NextResponse } from 'next/server';
import PocketBase from 'pocketbase';

import {
  AUTH_COOKIE,
  buildSession,
  encodeSession,
  extractMfaId,
  sessionMaxAgeForRole,
  validateLoginInput,
} from '../../../../lib/auth';

export const dynamic = 'force-dynamic';

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

/**
 * POST /api/auth/login — autentica email/senha contra a collection `users`
 * do PocketBase e grava a sessão em cookie httpOnly (nunca acessível a JS
 * do browser — mitigação XSS).
 *
 * LGPD-8: com MFA ativo no PB para o papel (admin/coordenador/pagamento),
 * a senha correta não emite sessão: o PB responde 401 `{ mfaId }`, aqui
 * disparamos o OTP por e-mail e devolvemos `{ mfaRequired, mfaId, otpId }`
 * para o segundo passo em POST /api/auth/login/mfa. Sem MFA ativo, o
 * fluxo é o de antes (operador e demais papéis não são afetados).
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown };
  const inputError = validateLoginInput(email, password);
  if (inputError) {
    return NextResponse.json({ error: inputError }, { status: 400 });
  }

  const pb = new PocketBase(PB_URL);
  pb.autoCancellation(false);
  try {
    const auth = await pb.collection('users').authWithPassword(email as string, password as string);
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
  } catch (err) {
    // Desafio MFA (LGPD-8): senha certa, falta o segundo fator. Só quem
    // acertou a senha chega aqui, então revelar o desafio não enumera.
    const mfaId = extractMfaId(err);
    if (mfaId) {
      try {
        const { otpId } = await pb.collection('users').requestOTP(email as string);
        return NextResponse.json({ mfaRequired: true, mfaId, otpId });
      } catch {
        return NextResponse.json(
          { error: 'Não foi possível enviar o código de verificação. Tente de novo.' },
          { status: 502 },
        );
      }
    }
    // PB rejeita credencial inválida com 400 — não distinguir usuário
    // inexistente de senha errada (oráculo de enumeração).
    return NextResponse.json({ error: 'Credenciais inválidas.' }, { status: 401 });
  }
}
