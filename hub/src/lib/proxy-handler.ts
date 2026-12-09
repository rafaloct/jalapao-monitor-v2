import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE } from './auth';
import { PAY_API_TIMEOUT_MS, isValidPlaceKey, payApiBaseUrl } from './pay-api';
import { canAccessPlace } from './payments-rbac';
import { fetchWithTimeout, verifySessionWithPB } from './payments-proxy';

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

/**
 * PAY-7c — fluxo comum das rotas proxy: sessão verificada no PB → RBAC de
 * place → proxy ao pay-api. Retorna NextResponse de erro ou null para seguir.
 */
export async function guardProxy(
  req: NextRequest,
  place: string | null,
): Promise<{ error: NextResponse; status?: never } | { error?: never; userPlace?: string; userRole?: string }> {
  if (!place || !isValidPlaceKey(place)) {
    return { error: NextResponse.json({ error: 'Parâmetro place inválido ou ausente.' }, { status: 400 }) };
  }
  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  const verified = await verifySessionWithPB(cookie, PB_URL);
  if (!verified) {
    return { error: NextResponse.json({ error: 'Sessão inválida ou expirada.' }, { status: 401 }) };
  }
  if (!canAccessPlace(verified.user, place)) {
    return { error: NextResponse.json({ error: 'Sem acesso a este local.' }, { status: 403 }) };
  }
  return { userPlace: verified.user.place_id, userRole: verified.user.role };
}

/** Executa o fetch ao pay-api e repassa status+JSON. */
export async function proxyFetch(pathWithQuery: string): Promise<NextResponse> {
  const base = payApiBaseUrl(process.env as Record<string, string | undefined>);
  const url = `${base}${pathWithQuery}`;
  let upstream: Response;
  try {
    upstream = await fetchWithTimeout(url, PAY_API_TIMEOUT_MS);
  } catch {
    return NextResponse.json({ error: 'pay-api indisponível.' }, { status: 502 });
  }
  let body: unknown;
  try {
    body = await upstream.json();
  } catch {
    return NextResponse.json({ error: 'Resposta inválida do pay-api.' }, { status: 502 });
  }
  return NextResponse.json(body, { status: upstream.status });
}
