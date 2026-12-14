import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE, isSessionActive } from './lib/auth';
import { painelAccess } from './lib/painel-access';

/**
 * PAY-7b — proteção das rotas comerciais. Decisão 099/2026: gestor público
 * sem login NÃO vê dados comerciais. O middleware exige sessão parseável e
 * não expirada; a validação forte do token (contra o PB) acontece server-side
 * nas API routes que efetivamente leem dados.
 */
export function middleware(req: NextRequest) {
  const raw = req.cookies.get(AUTH_COOKIE)?.value;
  const nowS = Math.floor(Date.now() / 1000);
  // Painel da coordenação: login + papel de gestão (ACCESS_MATRIX). Antes
  // ficava aberto a qualquer pessoa, inclusive a exportação CSV.
  if (req.nextUrl.pathname.startsWith('/painel')) {
    const access = painelAccess(raw, nowS);
    if (access.kind === 'ok') return NextResponse.next();
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}${access.kind === 'papel' ? '&motivo=papel' : ''}`;
    return NextResponse.redirect(loginUrl);
  }
  if (isSessionActive(raw, nowS)) {
    return NextResponse.next();
  }
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/pagamentos/:path*', '/painel/:path*'],
};
