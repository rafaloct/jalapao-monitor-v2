import type { MetadataRoute } from 'next';

import { buildAtrativosRobots } from '@/lib/attraction-seo';
import { requestSiteUrl } from '@/lib/site-url';

/** /robots.txt — só as páginas públicas de atrativos são indexáveis. */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return buildAtrativosRobots(requestSiteUrl());
}
