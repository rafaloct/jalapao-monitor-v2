/* Service worker do app do turista "Atrativos do Jalapão" (issue #268).
 *
 * Registrado por AtrativosServiceWorker com escopo `/atrativos`.
 * Um único papel: quando uma navegação dentro do escopo falha por falta de
 * rede, devolve a página `/atrativos/offline`, guardada na instalação, no
 * lugar do erro do Chrome. Pedidos que não são navegação (API de situação,
 * imagens, scripts) seguem direto para a rede, sem `respondWith`.
 */

const CACHE_PREFIX = 'jalapao-atrativos-offline-';
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const OFFLINE_URL = '/atrativos/offline';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate') return;
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL, { cacheName: CACHE_NAME });
      return cached || Response.error();
    }),
  );
});
