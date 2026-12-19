/* Service worker do app do turista "Atrativos do Jalapão" (#268).
 * Escopo /atrativos. Navegações visitadas usam stale-while-revalidate:
 * mostra a última cópia imediatamente e atualiza em background; sem cópia,
 * tenta rede e cai para /atrativos/offline. API/imagens/scripts não são
 * interceptados, para situação ao vivo nunca vir de cache por este worker.
 */
const CACHE_PREFIX = 'jalapao-atrativos-';
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const OFFLINE_URL = '/atrativos/offline';
const PAGE_LIMIT = 50;

async function trim(cache) {
  const keys = await cache.keys();
  const pages = keys.filter((r) => new URL(r.url).pathname !== OFFLINE_URL);
  const overflow = pages.length - PAGE_LIMIT;
  if (overflow > 0) await Promise.all(pages.slice(0, overflow).map((r) => cache.delete(r)));
}
async function putPage(cache, request, response) {
  if (!response.ok) return;
  await cache.put(request, response);
  await trim(cache);
}
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/atrativos')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const network = fetch(request).then(async (response) => {
      if (url.pathname !== OFFLINE_URL) event.waitUntil(putPage(cache, request, response.clone()).catch(() => {}));
      return response;
    });
    if (cached) {
      event.waitUntil(network.catch(() => {}));
      return cached;
    }
    try { return await network; } catch {
      return (await cache.match(OFFLINE_URL)) || Response.error();
    }
  })());
});
