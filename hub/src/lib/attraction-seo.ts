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
 * - Preço é sempre "referência a confirmar", com data da consulta e
 *   confiança (`ops/places-media/precos-referencia.json`, pesquisa de
 *   12/12/2026). Comunidade e local sem fonte não recebem preço.
 * - Horas e datas via `tz.ts` (BRT).
 */

import type { MetadataRoute } from 'next';

import prices from '../data/place-price-reference.json';
import {
  attractionMetaDescription,
  attractionTitle,
  isPublicAttraction,
  mapLinkFor,
  municipioFor,
  type AttractionVisual,
} from './public-attractions';
import { fmtDateBRDisplay, isoTimeBRT } from './tz';
import type { PlaceWithStats } from './types';

// ── Preço de referência ────────────────────────────────────────────────────

export interface PriceReference {
  status: 'referencia' | 'faixa';
  inteira_centavos: number | null;
  meia_centavos: number | null;
  faixa_centavos: [number, number | null] | null;
  confianca: 'alta' | 'media' | 'baixa' | null;
  /** Data da consulta, YYYY-MM-DD (BRT). */
  consultado_em: string;
}

const PRICES = prices as unknown as Record<string, PriceReference>;

export function priceReferenceFor(placeId: string): PriceReference | null {
  return PRICES[placeId] ?? null;
}

const CONFIANCA_LABEL: Record<string, string> = { alta: 'alta', media: 'média', baixa: 'baixa' };

function priceNote(ref: PriceReference): string {
  const when = fmtDateBRDisplay(ref.consultado_em);
  const conf = ref.confianca ? `, confiança ${CONFIANCA_LABEL[ref.confianca] ?? ref.confianca}` : '';
  return (
    `Valor de pesquisa em fontes públicas${when ? ` consultadas em ${when}` : ''}${conf}. ` +
    'Confirme com o atrativo antes da visita.'
  );
}

/** Preço de referência como `PropertyValue` (TouristAttraction não tem `offers`/`priceRange`). */
export function priceReferenceProperties(ref: PriceReference | null): Record<string, unknown>[] {
  if (!ref) return [];
  const base = { '@type': 'PropertyValue', unitText: 'BRL', description: priceNote(ref) };
  const out: Record<string, unknown>[] = [];
  if (ref.inteira_centavos) {
    out.push({
      ...base,
      propertyID: 'preco_referencia_inteira',
      name: 'Preço de referência da entrada inteira (a confirmar)',
      value: ref.inteira_centavos / 100,
    });
  } else if (ref.faixa_centavos && ref.faixa_centavos[0]) {
    const lo = ref.faixa_centavos[0];
    const hi = ref.faixa_centavos[1] ?? lo;
    out.push({
      ...base,
      propertyID: 'preco_referencia_faixa',
      name: 'Faixa de preço de referência da entrada (a confirmar)',
      minValue: lo / 100,
      maxValue: hi / 100,
    });
  }
  if (out.length > 0 && ref.meia_centavos) {
    out.push({
      ...base,
      propertyID: 'preco_referencia_meia',
      name: 'Preço de referência da meia-entrada (a confirmar)',
      value: ref.meia_centavos / 100,
    });
  }
  return out;
}

// ── Horário de funcionamento ───────────────────────────────────────────────

const HOUR_TOKEN = String.raw`(\d{1,2})(?:[:h](\d{2}))?h?`;
const HOURS_RE = new RegExp(
  `^\\s*${HOUR_TOKEN}\\s*(?:-|–|—|às|as|a|até|ate)\\s*${HOUR_TOKEN}\\s*$`,
  'i',
);

/**
 * `places.operating_hours` ("08:00-18:00", "8h às 17h", "08h-17h30") →
 * horas ISO com offset BRT. Formato não reconhecido, hora inválida ou
 * abertura depois do fechamento → null (omissão honesta, nada inventado).
 */
export function parseOperatingHours(
  raw: string | null | undefined,
): { opens: string; closes: string } | null {
  if (!raw) return null;
  const m = HOURS_RE.exec(raw);
  if (!m) return null;
  const hhmm = (h: string, mm: string | undefined) => `${h.padStart(2, '0')}:${mm ?? '00'}`;
  const opensHm = hhmm(m[1], m[2]);
  const closesHm = hhmm(m[3], m[4]);
  if (opensHm >= closesHm) return null;
  const opens = isoTimeBRT(opensHm);
  const closes = isoTimeBRT(closesHm);
  return opens && closes ? { opens, closes } : null;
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
  opts: { visual: AttractionVisual; siteUrl: string | null },
): Record<string, unknown> | null {
  if (!isPublicAttraction(place)) return null;

  const pageUrl = opts.siteUrl ? `${opts.siteUrl}/atrativos/${encodeURIComponent(place.id)}` : null;
  const municipio = municipioFor(place.id);
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    ...(pageUrl ? { '@id': `${pageUrl}#atrativo`, url: pageUrl } : {}),
    name: attractionTitle(place),
    description: attractionMetaDescription(place),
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

  const hours = parseOperatingHours(place.operating_hours);
  if (hours) {
    ld.openingHoursSpecification = { '@type': 'OpeningHoursSpecification', ...hours };
  }

  if (opts.visual.kind === 'photo') {
    const img = absoluteUrl(opts.visual.url, opts.siteUrl);
    if (img) ld.image = img;
  }

  const priceProps = priceReferenceProperties(priceReferenceFor(place.id));
  if (priceProps.length > 0) ld.additionalProperty = priceProps;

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
        allow: ['/atrativos', '/_next/static/', '/_next/image', '/api/atrativos/', '/favicon.ico'],
        disallow: '/',
      },
    ],
    ...(siteUrl ? { sitemap: `${siteUrl}/sitemap.xml` } : {}),
  };
}
