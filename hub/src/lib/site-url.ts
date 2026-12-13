import { headers } from 'next/headers';

import { resolveSiteUrl } from './attraction-seo';

/** Origem pública do hub na requisição atual (server-only). Ver `resolveSiteUrl`. */
export function requestSiteUrl(): string | null {
  const h = headers();
  return resolveSiteUrl(
    process.env.HUB_PUBLIC_URL,
    h.get('x-forwarded-proto'),
    h.get('x-forwarded-host') ?? h.get('host'),
  );
}
