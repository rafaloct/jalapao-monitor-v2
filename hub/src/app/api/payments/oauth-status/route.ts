import { NextRequest } from 'next/server';

import { guardProxy, proxyFetch } from '../../../../lib/proxy-handler';

export const dynamic = 'force-dynamic';

/** GET /api/payments/oauth-status?place=X — status da conta MP conectada. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const place = sp.get('place');
  const guard = await guardProxy(req, place);
  if (guard.error) return guard.error;

  return proxyFetch(`/oauth/status/${encodeURIComponent(place as string)}`);
}
