/**
 * Versão, tamanho e soma de verificação do APK oferecido em `/baixar`.
 *
 * Lidos da própria GitHub Release que serve o arquivo: nada é digitado à mão,
 * então a página não fica dizendo uma versão e entregando outra. Sem resposta
 * do GitHub a página mostra só o botão, como antes.
 */

export interface ApkRelease {
  /** "2.6.0" */
  version: string;
  publishedAt: Date | null;
  sizeBytes: number;
  /** Hexadecimal minúsculo; `null` quando a release não informa. */
  sha256: string | null;
  /** Endereço do arquivo desta versão exata, não o "latest" que muda depois. */
  downloadUrl: string;
  notesUrl: string;
}

interface ReleaseSource {
  repo: string;
  asset: string;
  apiUrl: string;
}

const LATEST_RE = /^\/([\w.-]+\/[\w.-]+)\/releases\/latest\/download\/([\w.-]+)$/;
const TAGGED_RE = /^\/([\w.-]+\/[\w.-]+)\/releases\/download\/([\w.-]+)\/([\w.-]+)$/;

/** De qual release vem o link configurado; `null` se não for GitHub Releases. */
export function releaseSource(apkUrl: string | null): ReleaseSource | null {
  if (!apkUrl) return null;
  let url: URL;
  try {
    url = new URL(apkUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') return null;
  const latest = LATEST_RE.exec(url.pathname);
  if (latest) {
    const [, repo, asset] = latest;
    return { repo, asset, apiUrl: `https://api.github.com/repos/${repo}/releases/latest` };
  }
  const tagged = TAGGED_RE.exec(url.pathname);
  if (tagged) {
    const [, repo, tag, asset] = tagged;
    return { repo, asset, apiUrl: `https://api.github.com/repos/${repo}/releases/tags/${tag}` };
  }
  return null;
}

interface RawRelease {
  tag_name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  assets?: { name?: unknown; size?: unknown; digest?: unknown; browser_download_url?: unknown }[];
}

/** Só aceita a resposta completa e com endereços do mesmo repositório. */
export function parseRelease(raw: unknown, source: Pick<ReleaseSource, 'repo' | 'asset'>): ApkRelease | null {
  const release = (raw ?? {}) as RawRelease;
  const asset = Array.isArray(release.assets) ? release.assets.find((a) => a?.name === source.asset) : undefined;
  const version = /^(?:app-)?v(\d+\.\d+\.\d+)$/.exec(String(release.tag_name ?? ''))?.[1];
  const base = `https://github.com/${source.repo}/releases/`;
  const downloadUrl = String(asset?.browser_download_url ?? '');
  const notesUrl = String(release.html_url ?? '');
  const sizeBytes = Number(asset?.size);
  if (!version || !downloadUrl.startsWith(base) || !notesUrl.startsWith(base)) return null;
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return null;
  const published = new Date(String(release.published_at ?? ''));
  return {
    version,
    publishedAt: Number.isNaN(published.getTime()) ? null : published,
    sizeBytes,
    sha256: /^sha256:([0-9a-f]{64})$/.exec(String(asset?.digest ?? ''))?.[1] ?? null,
    downloadUrl,
    notesUrl,
  };
}

// A API pública do GitHub limita por IP: no máximo uma consulta a cada 10 min,
// e uma a cada 2 min enquanto ela falha.
const TTL_MS = 10 * 60_000;
const RETRY_MS = 2 * 60_000;
const TIMEOUT_MS = 3000;
const cache = new Map<string, { release: ApkRelease | null; expiresAt: number }>();

export async function fetchApkRelease(apkUrl: string | null, now = Date.now()): Promise<ApkRelease | null> {
  const source = releaseSource(apkUrl);
  if (!source) return null;
  const key = `${source.apiUrl}#${source.asset}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.release;
  let release: ApkRelease | null = null;
  try {
    const res = await fetch(source.apiUrl, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'JalapaoMonitor/1.0' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (res.ok) release = parseRelease(await res.json(), source);
  } catch {
    // Sem GitHub agora: vale a última leitura boa, se houver.
  }
  const value = release ?? hit?.release ?? null;
  cache.set(key, { release: value, expiresAt: now + (release ? TTL_MS : RETRY_MS) });
  return value;
}
