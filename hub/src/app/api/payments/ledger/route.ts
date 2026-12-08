import { NextRequest } from 'next/server';

import { buildLedgerQuery } from '../../../../lib/pay-api';
import { guardProxy, proxyFetch } from '../../../../lib/proxy-handler';

export const dynamic = 'force-dynamic';

/** GET /api/payments/ledger?place=X[&since=ISO][&until=ISO] */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const place = sp.get('place');
  const guard = await guardProxy(req, place);
  if (guard.error) return guard.error;

  const query = buildLedgerQuery({
    place: place as string,
    since: sp.get('since') ?? undefined,
    until: sp.get('until') ?? undefined,
  });
  return proxyFetch(`/orders/ledger${query}`);
}
