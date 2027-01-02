/* Service worker das páginas públicas que precisam abrir sem sinal:
 * /atrativos (#268) e /guia. Um arquivo só, registrado uma vez por escopo; os
 * dois registros dividem os mesmos caches.
 *
 * /atrativos: stale-while-revalidate. Mostra a última cópia e atualiza em
 *   background; sem cópia, tenta a rede e cai para /atrativos/offline.
 * /guia: rede primeiro, para versão nova do site e situação nova aparecerem na
 *   hora. A cópia entra quando a rede falha ou passa de GUIDE_WAIT_MS.
 *
 * Arquivos de /_next/static têm hash no nome e nunca mudam: ficam guardados
 * junto, porque sem eles a cópia abriria sem busca e sem o aviso de offline.
 * API não é interceptada: situação de cache nunca chega à página
 * como se fosse ao vivo. Quem guarda o último dado é a própria página, com a
 * hora dele (src/lib/sw-atrativos-cache.ts).
 */
const CACHE_PREFIX = 'jalapao-atrativos-';
const CACHE_NAME = `${CACHE_PREFIX}v2`;
// Fora do prefixo: trocar de idioma apaga páginas, não arquivos.
const STATIC_CACHE = 'jalapao-estaticos-v1';
const STATIC_LIMIT = 200;
const LANG_HEADER = 'x-copia-idioma';
const OFFLINE_URL = '/atrativos/offline';
const GUIDE_URL = '/guia';
// Só a página com dados leva esta marca: o aviso de servidor fora do ar também
// responde 200 e apagaria a última situação conhecida.
const GUIDE_MARK = 'data-copia-offline="guia"';
const GUIDE_WAIT_MS = 4000;
const PAGE_LIMIT = 50;
const STATIC_RE = /(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s<>()?]+\.[a-z0-9]+/g;

const isStatic = (path) => path.startsWith('/_next/static/');
/** Logos do rodapé: mudam sem mudar de nome, então a rede vem primeiro. */
const isBrand = (path) => path.startsWith('/brand/');
const isGuide = (url) => url.pathname === GUIDE_URL;
/** O filtro do guia mora na URL e é lido pela página: todas são a mesma cópia. */
const pageKey = (url) => (isGuide(url) ? GUIDE_URL : url.pathname + url.search);

/** Fichas guardadas pelo guia: uma por atrativo, fora do limite das páginas que o turista visita. */
const isGuideCard = (url) => url.searchParams.get('de') === 'guia';

async function trim(cache) {
  const keys = await cache.keys();
  const pages = keys.filter((r) => {
    const url = new URL(r.url);
    return ![OFFLINE_URL, GUIDE_URL].includes(url.pathname) && !isGuideCard(url);
  });
  const overflow = pages.length - PAGE_LIMIT;
  if (overflow > 0) await Promise.all(pages.slice(0, overflow).map((r) => cache.delete(r)));
}

function staticPaths(html) {
  const found = html.match(STATIC_RE) || [];
  return new Set(found.map((p) => (p.startsWith('/_next/') ? p : `/_next/${p}`)));
}

/** Arquivo sem `immutable` (ex.: `next dev`) pode mudar com o mesmo nome: fica fora. */
function isImmutable(response) {
  return response.ok && (response.headers.get('cache-control') || '').includes('immutable');
}

/** Apaga arquivos de versões antigas que nenhuma página guardada usa mais; `keep` é da que está entrando. */
async function trimStatic(cache, keep) {
  const keys = await cache.keys();
  if (keys.length <= STATIC_LIMIT) return;
  const pages = await caches.open(CACHE_NAME);
  const used = new Set(keep);
  for (const key of await pages.keys()) {
    const page = await pages.match(key);
    if (page) for (const p of staticPaths(await page.text())) used.add(p);
  }
  await Promise.all(keys
    .map((r) => new URL(r.url).pathname)
    .filter((p) => isStatic(p) && !used.has(p))
    .map((p) => cache.delete(p)));
}

/** Guarda os arquivos que faltam; false se algum não pôde ser guardado. */
async function putStatic(paths) {
  const cache = await caches.open(STATIC_CACHE);
  let added = false;
  const results = await Promise.all(
    Array.from(paths, async (path) => {
      if (await cache.match(path)) return true;
      try {
        const response = await fetch(path);
        if (!(isBrand(path) ? response.ok : isImmutable(response))) return false;
        await cache.put(path, response);
        added = true;
        return true;
      } catch {
        return false;
      }
    }),
  );
  if (added) await trimStatic(cache, paths).catch(() => {});
  return results.every(Boolean);
}

/**
 * A cópia leva o idioma dela num cabeçalho: trocar de idioma apaga as antigas
 * enquanto as novas chegam, e sem isso uma ficha velha passaria por pronta.
 */
function withLang(html, response) {
  const headers = new Headers(response.headers);
  // O corpo guardado já está descomprimido.
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.set(LANG_HEADER, (/<html[^>]*\slang="([^"]+)"/.exec(html) || [])[1] || '');
  return new Response(html, { status: response.status, headers });
}

async function putPage(cache, url, original) {
  if (!original.ok || original.redirected) return;
  const html = await original.text();
  const response = withLang(html, original);
  if (isGuide(url)) {
    // Página incompleta ou sem todos os arquivos não substitui uma cópia boa.
    if (!html.includes(GUIDE_MARK) || !html.includes('</html>')) return;
    if (!(await putStatic(staticPaths(html)))) return;
    await cache.put(GUIDE_URL, response);
    return;
  }
  await cache.put(pageKey(url), response);
  await trim(cache);
  await putStatic(staticPaths(html));
}

/**
 * Sem rede, a ficha do guia (`?de=guia`) e a do turista servem uma pela outra.
 * Com rede não: cada uma tem a sua volta.
 */
async function matchOther(cache, url) {
  const other = new URL(url);
  if (other.searchParams.has('de')) other.searchParams.delete('de');
  else other.searchParams.set('de', 'guia');
  return cache.match(other.pathname + other.search);
}

async function offlinePage(cache) {
  return (await cache.match(OFFLINE_URL)) || Response.error();
}

async function guideResponse(event, cache, url) {
  const cached = await cache.match(GUIDE_URL);
  const network = fetch(event.request);
  const store = (response) => event.waitUntil(putPage(cache, url, response).catch(() => {}));
  if (!cached) {
    try {
      const response = await network;
      store(response.clone());
      return response;
    } catch {
      return offlinePage(cache);
    }
  }
  // Espera o corpo inteiro: com sinal fraco o começo chega e o resto não, e a
  // página ficaria presa em "Carregando" com uma cópia boa guardada.
  const complete = network.then(async (response) => {
    await response.clone().arrayBuffer();
    store(response.clone());
    return response.status >= 500 ? cached : response;
  });
  event.waitUntil(complete.catch(() => {}));
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), GUIDE_WAIT_MS));
  return Promise.race([complete.catch(() => cached), timeout]);
}

async function touristResponse(event, cache, url) {
  // Aberta pelo endereço, com rede, vale a do servidor: a cópia pode estar em outro idioma.
  const cached = url.pathname === OFFLINE_URL ? undefined : await cache.match(pageKey(url));
  if (cached) {
    // Pedido próprio, não o da navegação: respondida a página, o navegador às
    // vezes cancela aquele, e a cópia ficava velha sem ninguém notar.
    event.waitUntil(
      fetch(pageKey(url), { cache: 'no-store' })
        .then((response) => putPage(cache, url, response))
        .catch(() => {}),
    );
    return cached;
  }
  try {
    const response = await fetch(event.request);
    if (url.pathname !== OFFLINE_URL) event.waitUntil(putPage(cache, url, response.clone()).catch(() => {}));
    return response;
  } catch {
    return (await matchOther(cache, url)) || offlinePage(cache);
  }
}

async function staticResponse(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(new URL(request.url).pathname);
  if (cached) return cached;
  const response = await fetch(request);
  if (isImmutable(response)) {
    const copy = response.clone();
    cache.put(new URL(request.url).pathname, copy).catch(() => {});
  }
  return response;
}

async function brandResponse(request) {
  const cache = await caches.open(STATIC_CACHE);
  const path = new URL(request.url).pathname;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(path, response.clone()).catch(() => {});
    return response;
  } catch {
    return (await cache.match(path)) || Response.error();
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(async (cache) => {
      const response = await fetch(new Request(OFFLINE_URL, { cache: 'reload' }));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.clone().text();
      await cache.put(OFFLINE_URL, response);
      await putStatic(staticPaths(html));
    })
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isStatic(url.pathname)) {
    event.respondWith(staticResponse(request));
    return;
  }
  if (isBrand(url.pathname)) {
    event.respondWith(brandResponse(request));
    return;
  }
  if (request.mode !== 'navigate') return;
  if (isGuide(url)) {
    event.respondWith(caches.open(CACHE_NAME).then((cache) => guideResponse(event, cache, url)));
  } else if (url.pathname.startsWith('/atrativos')) {
    event.respondWith(caches.open(CACHE_NAME).then((cache) => touristResponse(event, cache, url)));
  }
});
// A primeira visita e a navegação interna do site não passam pelo `fetch` como
// página inteira: a página aberta pede a própria cópia.
self.addEventListener('message', (event) => {
  const { type, url: href, maxAgeMs, lang, assets } = event.data || {};
  if (type !== 'guardar-pagina' || typeof href !== 'string') return;
  const url = new URL(href, self.location.origin);
  if (url.origin !== self.location.origin || !(isGuide(url) || url.pathname.startsWith('/atrativos'))) return;
  const reply = (ok) => event.ports[0]?.postMessage({ ok });
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const copy = await cache.match(pageKey(url));
    const age = copy ? Date.now() - Date.parse(copy.headers.get('date') || '') : Infinity;
    const valid = age < maxAgeMs && copy.headers.get(LANG_HEADER) === lang;
    if (!valid) await putPage(cache, url, await fetch(pageKey(url), { cache: 'no-store' }));
    // Fontes, logos e partes carregadas depois não aparecem entre os arquivos do HTML.
    if (Array.isArray(assets)) await putStatic(assets.filter((p) => typeof p === 'string' && (isStatic(p) || isBrand(p))));
    reply((await cache.match(pageKey(url)))?.headers.get(LANG_HEADER) === lang);
  })().catch(() => reply(false)));
});
