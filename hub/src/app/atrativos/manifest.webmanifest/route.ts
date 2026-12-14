import { buildTouristManifest } from '@/lib/tourist-twa';

/**
 * /atrativos/manifest.webmanifest — manifesto do app do turista (#268).
 *
 * Ligado só no layout de /atrativos. O resto do hub (painel, /tv, /fila)
 * continua com o `site.webmanifest` do layout raiz.
 */
export const dynamic = 'force-static';

export function GET(): Response {
  return new Response(JSON.stringify(buildTouristManifest()), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
