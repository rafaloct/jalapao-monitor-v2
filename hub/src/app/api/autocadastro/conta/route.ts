/**
 * `POST /api/autocadastro/conta` — cria a conta do dono (e-mail/senha) e
 * já abre sessão (cookie httpOnly, mesmo padrão do login PAY-7b).
 *
 * Cadastro com Google é o caminho preferido na página
 * `/cadastro-atrativo` (OAuth2 do PocketBase, quando o provedor estiver
 * habilitado no PB); esta rota é o fallback para quem não usa Google.
 * Conta nasce sem role e sem place_id — vínculo só na aprovação.
 */

import { NextRequest, NextResponse } from 'next/server';
import PocketBase from 'pocketbase';
import { AUTH_COOKIE, buildSession, encodeSession, validateLoginInput } from '@/lib/auth';
import { PB_URL } from '@/lib/pb';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 });

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  if (!limiter.hit(ip, Date.now()).allowed) {
    return NextResponse.json({ error: 'Muitas tentativas. Aguarde um minuto.' }, { status: 429 });
  }
  let body: { email?: unknown; password?: unknown; name?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }
  const inputError = validateLoginInput(body.email, body.password);
  if (inputError) return NextResponse.json({ error: inputError }, { status: 400 });
  if (String(body.password).length < 8) {
    return NextResponse.json({ error: 'Senha com pelo menos 8 caracteres.' }, { status: 400 });
  }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';

  const pb = new PocketBase(PB_URL);
  pb.autoCancellation(false);
  try {
    await pb.collection('users').create({
      email: body.email,
      password: body.password,
      passwordConfirm: body.password,
      name,
    });
  } catch {
    // Não distinguir e-mail já cadastrado de outro erro (enumeração).
    return NextResponse.json(
      { error: 'Não foi possível criar a conta. Se já tem conta, faça login.' },
      { status: 400 },
    );
  }
  try {
    const auth = await pb
      .collection('users')
      .authWithPassword(body.email as string, body.password as string);
    const session = buildSession(pb.authStore.token, auth.record, Math.floor(Date.now() / 1000));
    const res = NextResponse.json({ user: session.model }, { status: 201 });
    res.cookies.set(AUTH_COOKIE, encodeSession(session), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 12,
      path: '/',
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Conta criada. Faça login para continuar.' }, { status: 201 });
  }
}
