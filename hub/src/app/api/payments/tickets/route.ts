import { NextRequest } from 'next/server';

import { buildTicketsQuery } from '../../../../lib/pay-api';
import { guardProxy, proxyFetch } from '../../../../lib/proxy-handler';

export const dynamic = 'force-dynamic';

/** GET /api/payments/tickets?place=X[&order_ref=ord_...][&limit=N] */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const place = sp.get('place');
  const guard = await guardProxy(req, place);
  if (guard.error) return guard.error;

  const limitRaw = sp.get('limit');
  const query = buildTicketsQuery({
    place: place as string,
    order_ref: sp.get('order_ref') ?? undefined,
    limit: limitRaw ? Number(limitRaw) : undefined,
  });
  return proxyFetch(`/tickets${query}`);
}
