import { NextRequest, NextResponse } from 'next/server';

import { buildOrdersQuery } from '../../../../lib/pay-api';
import { guardProxy, proxyFetch } from '../../../../lib/proxy-handler';

export const dynamic = 'force-dynamic';

/** GET /api/payments/orders?place=X[&module=cardapio][&status=paid][&method=pix][&limit=N] */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const place = sp.get('place');
  const guard = await guardProxy(req, place);
  if (guard.error) return guard.error;

  const limitRaw = sp.get('limit');
  const offsetRaw = sp.get('offset');
  const query = buildOrdersQuery({
    place: place as string,
    module: sp.get('module') ?? undefined,
    status: sp.get('status') ?? undefined,
    method: sp.get('method') ?? undefined,
    limit: limitRaw ? Number(limitRaw) : undefined,
    offset: offsetRaw ? Number(offsetRaw) : undefined,
  });
  return proxyFetch(`/orders${query}`);
}
