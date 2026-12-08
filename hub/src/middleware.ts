import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE, isSessionActive } from './lib/auth';

/**
 * PAY-7b — proteção das rotas comerciais. Decisão 099/2026: gestor público
 * sem login NÃO vê dados comerciais. O middleware exige sessão parseável e
 * não expirada; a validação forte do token (contra o PB) acontece server-side
 * nas API routes que efetivamente leem dados.
 */
export function middleware(req: NextRequest) {
  const raw = req.cookies.get(AUTH_COOKIE)?.value;
  const nowS = Math.floor(Date.now() / 1000);
  if (isSessionActive(raw, nowS)) {
    return NextResponse.next();
  }
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/pagamentos/:path*'],
};
