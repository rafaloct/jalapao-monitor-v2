/**
 * SEO das páginas públicas de atrativos: JSON-LD schema.org
 * `TouristAttraction`, sitemap.xml e robots.txt.
 *
 * Lógica pura (sem rede, sem `next/headers`), testável em node:test.
 *
 * Salvaguardas — as mesmas da página pública (`public-attractions.ts`):
 * - Só atrativo que passa em `isPublicAttraction` (tipo de visita + CLPI)
 *   ganha JSON-LD ou entra no sitemap.
 * - `geo` só para atrativo da lista curada do mapa público com coordenada
 *   válida (`mapLinkFor(...).exact`); os demais ficam sem coordenada
 *   (contrato `docs/contracts/public-place-content.md` §3).
 * - `image` só quando o visual é foto (`visual.kind === 'photo'`); ícone e
 *   gradiente de fallback nunca viram imagem estruturada.
 * - Só o que a página mostra (diretriz do Google para dados estruturados):
 *   horário sai do mesmo `operatingTimeRanges` da página e do "Fechado
 *   agora"; preço de referência, que a página não mostra, fica de fora.
 * - Horas via `tz.ts` (BRT).
 */

import type { MetadataRoute } from 'next';

import {
  attractionTitle,
  isPublicAttraction,
  mapLinkFor,
  municipioFor,
  hhmmFromMinutes,
  operatingTimeRanges,
  type AttractionVisual,
} from './public-attractions';
import type { AtrativosLang } from './atrativos-i18n';
import { localizedMetaDescription } from './place-content';
import { isoTimeBRT } from './tz';
import type { PlaceWithStats } from './types';
import {
  LEGACY_PRIVACY_PATH,
  LEGACY_TERMS_PATH,
  PRIVACY_PATH,
  TERMS_PATH,
} from './legal-identity';

// ── Horário de funcionamento ───────────────────────────────────────────────

/**
 * Faixas do cadastro como `OpeningHoursSpecification` (horas ISO com offset
 * BRT). Horário desconhecido ou faixa que cruza a meia-noite → nada.
 */
export function openingHoursSpecification(
  raw: string | null | undefined,
): { '@type': 'OpeningHoursSpecification'; opens: string; closes: string }[] {
  const out: { '@type': 'OpeningHoursSpecification'; opens: string; closes: string }[] = [];
  for (const [start, end] of operatingTimeRanges(raw)) {
    if (start >= end) continue;
    const opens = isoTimeBRT(hhmmFromMinutes(start));
    const closes = isoTimeBRT(hhmmFromMinutes(end));
    if (opens && closes) out.push({ '@type': 'OpeningHoursSpecification', opens, closes });
  }
  return out;
}

// ── JSON-LD TouristAttraction ──────────────────────────────────────────────

function absoluteUrl(url: string, siteUrl: string | null): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  if (!siteUrl) return null;
  try {
    return new URL(url, `${siteUrl}/`).toString();
  } catch {
    return null;
  }
}

/**
 * JSON-LD da página `/atrativos/[id]`. Retorna null para local que não é
 * publicável (a página já responde 404 nesse caso).
 */
export function buildTouristAttractionJsonLd(
  place: PlaceWithStats,
  opts: { visual: AttractionVisual; siteUrl: string | null; lang?: AtrativosLang },
): Record<string, unknown> | null {
  if (!isPublicAttraction(place)) return null;

  const pageUrl = opts.siteUrl ? `${opts.siteUrl}/atrativos/${encodeURIComponent(place.id)}` : null;
  const municipio = municipioFor(place.id);
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    ...(pageUrl ? { '@id': `${pageUrl}#atrativo`, url: pageUrl } : {}),
    name: attractionTitle(place),
    description: localizedMetaDescription(place, opts.lang ?? 'pt'),
    address: {
      '@type': 'PostalAddress',
      ...(municipio ? { addressLocality: municipio } : {}),
      addressRegion: 'TO',
      addressCountry: 'BR',
    },
  };

  if (mapLinkFor(place).exact) {
    ld.geo = { '@type': 'GeoCoordinates', latitude: place.latitude, longitude: place.longitude };
  }

  const hours = openingHoursSpecification(place.operating_hours);
  if (hours.length > 0) ld.openingHoursSpecification = hours;

  if (opts.visual.kind === 'photo') {
    const img = absoluteUrl(opts.visual.url, opts.siteUrl);
    if (img) ld.image = img;
  }

  return ld;
}

/** JSON seguro para `<script type="application/ld+json">` (sem `</script>` nem U+2028/9). */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// ── URL pública do hub ─────────────────────────────────────────────────────

const HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

/**
 * Origem pública do hub. `HUB_PUBLIC_URL` (ex.: "https://hub.exemplo.org")
 * tem precedência; sem ela, usa o host da requisição (x-forwarded-* atrás do
 * proxy). Em produção, defina `HUB_PUBLIC_URL` para o sitemap não depender
 * do cabeçalho Host.
 */
export function resolveSiteUrl(
  envUrl: string | null | undefined,
  forwardedProto: string | null | undefined,
  host: string | null | undefined,
): string | null {
  const env = envUrl?.trim();
  if (env && /^https?:\/\/[^/\s]+/i.test(env)) return env.replace(/\/+$/, '');
  const h = host?.split(',')[0]?.trim();
  if (!h || !HOST_RE.test(h)) return null;
  const proto = forwardedProto?.split(',')[0]?.trim().toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(h);
  const scheme = proto === 'http' || proto === 'https' ? proto : isLocal ? 'http' : 'https';
  return `${scheme}://${h}`;
}

// ── sitemap.xml e robots.txt ───────────────────────────────────────────────

/** Índice `/atrativos` + uma URL por atrativo publicável, em ordem estável. */
export function buildAtrativosSitemap(
  siteUrl: string,
  places: readonly PlaceWithStats[],
): MetadataRoute.Sitemap {
  const ids = places
    .filter(isPublicAttraction)
    .map((p) => p.id)
    .sort();
  return [
    { url: `${siteUrl}/atrativos`, changeFrequency: 'hourly', priority: 1 },
    // Privacidade/termos canônicos (#268): URL pública exigida pela Play Store.
    { url: `${siteUrl}${PRIVACY_PATH}`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${siteUrl}${TERMS_PATH}`, changeFrequency: 'monthly', priority: 0.3 },
    ...ids.map((id) => ({
      url: `${siteUrl}/atrativos/${encodeURIComponent(id)}`,
      changeFrequency: 'hourly' as const,
      priority: 0.8,
    })),
  ];
}

/**
 * Só as páginas públicas de atrativos são indexáveis; painel, telão, fila,
 * login, pagamentos e as demais APIs ficam fora. Os assets do Next e a API
 * de situação ao vivo ficam liberados para o robô renderizar a página.
 */
export function buildAtrativosRobots(siteUrl: string | null): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/atrativos',
          '/_next/static/',
          '/_next/image',
          '/api/atrativos/',
          '/favicon.ico',
          // Digital Asset Links da TWA do turista (#268) e a política exigida pela Play:
          // canônicas em /atrativos/... e legadas na raiz (redirect permanente).
          '/.well-known/',
          PRIVACY_PATH,
          TERMS_PATH,
          LEGACY_PRIVACY_PATH,
          LEGACY_TERMS_PATH,
        ],
        disallow: '/',
      },
    ],
    ...(siteUrl ? { sitemap: `${siteUrl}/sitemap.xml` } : {}),
  };
}
