import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE } from '@/lib/auth';
import { painelAccess, proxyTargetPath } from '@/lib/painel-access';

export const dynamic = 'force-dynamic';

const PB_URL = (process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090').replace(/\/$/, '');

/**
 * GET /api/pb/api/collections/<c>/records… — leitura do painel com o token de
 * quem está logado (cookie httpOnly; o token nunca chega ao JavaScript da
 * página). Só leitura de registros; papel de gestão obrigatório.
 */
export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  const access = painelAccess(req.cookies.get(AUTH_COOKIE)?.value, Math.floor(Date.now() / 1000));
  if (access.kind !== 'ok') {
    return NextResponse.json({ error: 'Faça login com uma conta de gestão.' }, { status: access.kind === 'login' ? 401 : 403 });
  }
  const target = proxyTargetPath(params.path ?? [], req.nextUrl.search);
  if (!target) return NextResponse.json({ error: 'Não encontrado.' }, { status: 404 });
  try {
    const res = await fetch(`${PB_URL}${target}`, {
      headers: { Authorization: access.session.token },
      cache: 'no-store',
    });
    return new NextResponse(res.body, {
      status: res.status,
      headers: {
        'content-type': res.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'PocketBase indisponível.' }, { status: 502 });
  }
}
