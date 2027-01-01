/**
 * App do turista "Atrativos do Jalapão" (TWA de `/atrativos`, issue #268).
 *
 * Duas peças puras, testadas em `tests/tourist-twa.test.ts`:
 * - o Web App Manifest ligado só ao escopo `/atrativos`;
 * - o `/.well-known/assetlinks.json`, montado a partir de variáveis de
 *   ambiente (`TWA_PACKAGE`, `TWA_SHA256_FINGERPRINTS`). Nada de pacote ou
 *   impressão digital fica fixo no código: com as variáveis vazias ou
 *   inválidas a resposta é `[]`.
 *
 * Nenhuma chave privada passa por aqui. A impressão digital SHA-256 é pública
 * por natureza (vai no próprio assetlinks.json); a chave de upload fica fora
 * do repositório, com o mantenedor.
 */

import { ATRATIVOS_I18N, atrativosLocale, type AtrativosLang } from './atrativos-i18n';

export const TWA_SCOPE = '/atrativos';
export const TWA_MANIFEST_PATH = '/atrativos/manifest.webmanifest';
export const TWA_OFFLINE_PATH = '/atrativos/offline';
export const TWA_SERVICE_WORKER_PATH = '/sw-atrativos.js';

/** Pacotes do app de campo (Flutter, MDM). A TWA nunca pode usar estes. */
export const FIELD_APP_PACKAGES: readonly string[] = [
  'br.gov.to.jalapao.jalapao_monitor',
  'br.gov.to.jalapao.jalapao_monitor.staging',
];

export interface WebAppManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: 'any' | 'maskable' | 'monochrome';
}

export interface TouristWebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  orientation: 'portrait';
  theme_color: string;
  background_color: string;
  lang: string;
  dir: 'ltr';
  categories: string[];
  icons: WebAppManifestIcon[];
}

/** Manifesto do app do turista. Valores da §9 de docs/product/PLAY_STORE_LISTING.md. */
export function buildTouristManifest(lang: AtrativosLang = 'pt'): TouristWebAppManifest {
  const t = ATRATIVOS_I18N[lang].meta;
  return {
    id: TWA_SCOPE,
    name: t.appName,
    short_name: 'Jalapão',
    description: t.appDescription,
    start_url: TWA_SCOPE,
    scope: TWA_SCOPE,
    display: 'standalone',
    orientation: 'portrait',
    // Mesmo `themeColor` do viewport de /atrativos.
    theme_color: '#9C4A1E',
    // `jalapao-ground` de tailwind.config.ts.
    background_color: '#FAF6F3',
    lang: atrativosLocale(lang),
    dir: 'ltr',
    categories: ['travel', 'navigation'],
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/android-chrome-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export interface AssetLinkStatement {
  relation: ['delegate_permission/common.handle_all_urls'];
  target: {
    namespace: 'android_app';
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

export interface TwaEnv {
  TWA_PACKAGE?: string;
  TWA_SHA256_FINGERPRINTS?: string;
}

const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

/** Nome de pacote Android válido e diferente do app de campo. */
export function isValidTwaPackage(raw: string | undefined | null): boolean {
  const name = (raw ?? '').trim();
  if (name.length === 0 || name.length > 255) return false;
  if (!PACKAGE_RE.test(name)) return false;
  return !FIELD_APP_PACKAGES.includes(name);
}

/**
 * Normaliza uma impressão digital SHA-256 para o formato do Asset Links
 * (`AA:BB:…`, 32 bytes, maiúsculas). Aceita com ou sem `:`. Devolve `null`
 * se não for um SHA-256 completo.
 */
export function normalizeFingerprint(raw: string): string | null {
  const hex = raw.trim().replace(/:/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) return null;
  return hex.match(/.{2}/g)!.join(':');
}

/** Lista de impressões digitais separadas por vírgula, ponto e vírgula ou espaço. */
export function parseFingerprints(raw: string | undefined | null): string[] {
  const out: string[] = [];
  for (const part of (raw ?? '').split(/[\s,;]+/)) {
    if (!part) continue;
    const fp = normalizeFingerprint(part);
    if (fp && !out.includes(fp)) out.push(fp);
  }
  return out;
}

/**
 * Conteúdo de `/.well-known/assetlinks.json`. Sem pacote válido ou sem
 * nenhuma impressão digital válida, devolve `[]` (resposta válida que não
 * delega nada).
 */
export function buildAssetLinks(env: TwaEnv): AssetLinkStatement[] {
  const pkg = (env.TWA_PACKAGE ?? '').trim();
  if (!isValidTwaPackage(pkg)) return [];
  const fingerprints = parseFingerprints(env.TWA_SHA256_FINGERPRINTS);
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: pkg,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
