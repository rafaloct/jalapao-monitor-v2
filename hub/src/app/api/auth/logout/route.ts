import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE } from '../../../../lib/auth';

export const dynamic = 'force-dynamic';

/** POST /api/auth/logout — expira o cookie e redireciona ao login (form POST). */
export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL('/login', req.url), 303);
  res.cookies.set(AUTH_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
  return res;
}
