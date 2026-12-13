import type { MetadataRoute } from 'next';

import { buildAtrativosSitemap } from '@/lib/attraction-seo';
import { loadPublicAttractionsSnapshot } from '@/lib/public-attractions-data';
import { requestSiteUrl } from '@/lib/site-url';

/** /sitemap.xml — índice e páginas públicas de atrativos (mesma governança da página). */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = requestSiteUrl();
  if (!siteUrl) return [];
  const snap = await loadPublicAttractionsSnapshot();
  return buildAtrativosSitemap(siteUrl, snap.places);
}
