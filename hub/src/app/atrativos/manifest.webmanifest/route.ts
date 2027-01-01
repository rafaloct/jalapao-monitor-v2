import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { buildTouristManifest } from '@/lib/tourist-twa';

/**
 * /atrativos/manifest.webmanifest — manifesto do app do turista (#268).
 *
 * Ligado só no layout de /atrativos. O resto do hub (painel, /tv, /fila)
 * continua com o `site.webmanifest` do layout raiz.
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return new Response(JSON.stringify(buildTouristManifest(currentAtrativosLang())), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'private, max-age=3600',
      Vary: 'Accept-Language, Cookie',
    },
  });
}
