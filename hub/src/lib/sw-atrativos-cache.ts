import { cameFromGuide } from './portal';
import type { AttractionSituation } from './public-attractions';
import { TWA_OFFLINE_PATH, TWA_SCOPE, TWA_SERVICE_WORKER_PATH } from './tourist-twa';

/** Mesmo prefixo de `public/sw-atrativos.js`. */
const CACHE_PREFIX = 'jalapao-atrativos-';
/** Idioma da cópia (`<html lang>`), gravado pelo worker. */
const LANG_HEADER = 'x-copia-idioma';
export const GUIDE_SCOPE = '/guia';

/** Última situação recebida, sempre com a hora dela. Fora do prefixo: não depende do idioma. */
const SITUATION_CACHE = 'jalapao-situacao-v1';
/** Espera por uma resposta do servidor antes de tratar o sinal como ausente. */
const PROBE_MS = 10_000;
/** Espera pela resposta do worker a cada página pedida. */
const REPLY_MS = 30_000;
const SITUATION_URL = '/api/atrativos/situacao';

export interface KnownSituation {
  generatedAt: string;
  situacoes: Record<string, AttractionSituation>;
}

/** Guarda a situação que acabou de chegar, para a página reaberta sem sinal não voltar a um dado mais velho. */
export async function rememberSituation(known: KnownSituation): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(SITUATION_CACHE);
    await cache.put(SITUATION_URL, new Response(JSON.stringify(known)));
  } catch {
    // Cache indisponível (modo privado, sem espaço): segue só com a memória da página.
  }
}

export async function lastKnownSituation(): Promise<KnownSituation | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SITUATION_CACHE);
    const known = (await (await cache.match(SITUATION_URL))?.json()) as Partial<KnownSituation> | undefined;
    if (!known?.situacoes || !Number.isFinite(Date.parse(known.generatedAt ?? ''))) return null;
    return known as KnownSituation;
  } catch {
    return null;
  }
}

function activeWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  if (registration.active) return Promise.resolve(registration.active);
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return Promise.resolve(null);
  return new Promise((resolve) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve(worker);
      if (worker.state === 'redundant') resolve(registration.active);
    });
  });
}

/**
 * Registra o worker das páginas públicas. O mesmo arquivo atende os dois
 * escopos; `/fila` fica de fora porque tem o worker das notificações.
 */
export async function registerPublicWorker(scope: string): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(TWA_SERVICE_WORKER_PATH, { scope });
  } catch {
    // Sem worker o site funciona igual; só perde a página sem conexão.
    return null;
  }
}

/**
 * Pede ao worker uma cópia da página aberta. Necessário na primeira visita e
 * quando se chega por um link do próprio site: nos dois casos o navegador não
 * faz uma navegação que o worker veja. Cópia mais nova que `maxAgeMs` fica.
 * Devolve se há cópia, no idioma da página, ao final.
 */
export async function keepPageOffline(path: string, maxAgeMs = 60_000): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.onLine) return false;
  const registration = await registerPublicWorker(path.startsWith(TWA_SCOPE) ? TWA_SCOPE : GUIDE_SCOPE);
  const worker = registration && (await activeWorker(registration));
  if (!worker) return false;
  const assets = performance
    .getEntriesByType('resource')
    .map((r) => new URL(r.name))
    .filter((u) => u.origin === window.location.origin && /^\/(_next\/static|brand)\//.test(u.pathname))
    .map((u) => u.pathname);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    // O navegador pode encerrar o worker no meio: sem resposta, conta como não guardada.
    const timer = setTimeout(() => resolve(false), REPLY_MS);
    channel.port1.onmessage = (e: MessageEvent<{ ok?: boolean }>) => {
      clearTimeout(timer);
      resolve(Boolean(e.data?.ok));
    };
    worker.postMessage({ type: 'guardar-pagina', url: path, maxAgeMs, lang: document.documentElement.lang, assets }, [channel.port2]);
  });
}

/**
 * Quantas destas páginas já têm cópia; `null` quando o navegador não guarda
 * nada. Sem sinal vale qualquer idioma: é o que há para abrir.
 */
export async function countSavedPages(paths: readonly string[], anyLang: boolean): Promise<number | null> {
  if (typeof caches === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const found = await Promise.all(paths.map((p) => caches.match(p)));
    return found.filter((r) => r && (anyLang || r.headers.get(LANG_HEADER) === document.documentElement.lang)).length;
  } catch {
    return null;
  }
}

/**
 * Apaga as páginas guardadas pelo service worker do turista. Ele responde
 * primeiro com a cópia guardada: sem isto, a próxima visita abriria no idioma
 * anterior. A página offline é buscada de novo, já no idioma escolhido, e o
 * guia aberto volta a ter cópia.
 *
 * Apaga só as de outro idioma: as novas podem já estar chegando.
 *
 * Só apaga depois que o servidor responde: na estrada o aparelho pode se dizer
 * conectado sem nada passar, e as cópias são tudo o que há para mostrar.
 * Devolve se o servidor respondeu.
 */
export async function dropCachedPages(lang: string): Promise<boolean> {
  if (!navigator.onLine) return false;
  let offlinePage: Response;
  try {
    offlinePage = await fetch(TWA_OFFLINE_PATH, {
      cache: 'reload',
      ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(PROBE_MS) } : {}),
    });
    if (!offlinePage.ok) return false;
  } catch {
    return false;
  }
  if (typeof caches === 'undefined') return true;
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith(CACHE_PREFIX)) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        // As do guia são trocadas uma a uma: até lá, na estrada, a do idioma
        // anterior ainda é melhor que nenhuma.
        const url = new URL(request.url);
        if (url.pathname === GUIDE_SCOPE || cameFromGuide(url.searchParams.get('de') ?? undefined)) continue;
        if ((await cache.match(request))?.headers.get(LANG_HEADER) !== lang) await cache.delete(request);
      }
      await cache.put(TWA_OFFLINE_PATH, offlinePage.clone());
    }
    if (window.location.pathname === GUIDE_SCOPE) await keepPageOffline(GUIDE_SCOPE);
  } catch {
    // Cache indisponível (modo privado): nada a limpar.
  }
  return true;
}
