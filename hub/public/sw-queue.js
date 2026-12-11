/* Service worker da página pública de fila (QUEUE-01).
 *
 * Três papéis:
 * 1. `push` — recebe Web Push quando uma chave VAPID estiver configurada
 *    (backend futuro); exibe a notificação "Faltam X grupos" / "entrou na
 *    água" mesmo com a aba em segundo plano.
 * 2. `notificationclick` — foca/abre a página `/fila/<token>` de origem.
 * 3. `fetch` — cacheia somente tiles raster estáticas do mapa; todo o restante
 *    segue direto para a rede, sem `respondWith`.
 *
 * Notificações disparadas pela própria página aberta (mudança de estado
 * detectada no polling) usam `registration.showNotification` — não exigem
 * servidor de push nem VAPID.
 */

const TILE_CACHE_NAME = 'jalapao-tiles-v1';
const TILE_CACHE_PREFIX = 'jalapao-tiles-';
const TILE_CACHE_LIMIT = 300;
const TILE_HOSTNAME = 'tile.openstreetmap.org';
const TILE_PATH_RE = /^\/\d+\/\d+\/\d+\.png$/;

// Evita uma rajada de revalidações quando várias tiles já cacheadas aparecem
// na mesma renderização. O Set é volátil por natureza: se o navegador encerrar
// o worker, uma vida nova permite nova revalidação em background.
const revalidatedTiles = new Set();

function isTileRequest(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  return (
    url.protocol === 'https:' &&
    url.hostname === TILE_HOSTNAME &&
    TILE_PATH_RE.test(url.pathname)
  );
}

function isCacheableTileResponse(response) {
  // Tiles OSM carregadas por <img> chegam como opaque: o status real não é
  // exposto ao JS, mas o corpo é utilizável pelo navegador e pelo Cache API.
  // Fora esse caso, aceitamos apenas respostas 2xx (`response.ok`).
  return response.type === 'opaque' || response.ok;
}

async function trimTileCache(cache) {
  // Cache.keys() retorna as chaves em ordem de inserção. O FIFO simples de
  // 300 entradas cobre a área/zoom normalmente exibidos no território sem
  // deixar o storage do celular do turista crescer sem limite.
  const keys = await cache.keys();
  const overflow = keys.length - TILE_CACHE_LIMIT;
  if (overflow <= 0) return;
  await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function cacheTile(cache, request, response) {
  if (!isCacheableTileResponse(response)) return;
  await cache.put(request, response);
  await trimTileCache(cache);
}

async function revalidateTile(cache, request) {
  try {
    const response = await fetch(request);
    await cacheTile(cache, request, response);
  } catch {
    // Em Wi-Fi instável, manter a tile antiga é melhor do que falhar o mapa.
  }
}

async function fetchAndCacheTile(event, cache) {
  const response = await fetch(event.request);
  if (isCacheableTileResponse(response)) {
    event.waitUntil(cacheTile(cache, event.request, response.clone()).catch(() => {}));
  }
  return response;
}

async function handleTileFetch(event) {
  const cache = await caches.open(TILE_CACHE_NAME);
  const cached = await cache.match(event.request);

  if (cached) {
    // Stale-while-revalidate: responde imediato e atualiza a tile estática em
    // background. Como as tiles são opaque, não há data/confiabilidade de
    // expiração acessível; limitar a uma revalidação por URL nesta vida do
    // worker evita consumir o Wi-Fi compartilhado a cada pan/zoom.
    if (!revalidatedTiles.has(event.request.url)) {
      revalidatedTiles.add(event.request.url);
      event.waitUntil(revalidateTile(cache, event.request));
    }
    return cached;
  }

  return fetchAndCacheTile(event, cache);
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  const tileCacheCleanup = caches
    .keys()
    .then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name.startsWith(TILE_CACHE_PREFIX) && name !== TILE_CACHE_NAME)
          .map((name) => caches.delete(name)),
      ),
    )
    // A limpeza é otimização secundária: nunca deve impedir a ativação do SW
    // nem atrapalhar o fluxo de notificações já existente.
    .catch(() => {});

  event.waitUntil(Promise.all([self.clients.claim(), tileCacheCleanup]));
});

// Intercepta somente tiles raster do OpenStreetMap usadas pelo Leaflet.
// Todo o restante — inclusive a API de posição/fila, que precisa estar sempre
// fresca — passa direto porque `respondWith` não é chamado para essas rotas.
self.addEventListener('fetch', (event) => {
  if (!isTileRequest(event.request)) return;
  event.respondWith(handleTileFetch(event));
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Jalapão Monitor', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Jalapão Monitor — Fila';
  const options = {
    body: data.body || '',
    tag: data.tag || 'fila-status',
    renotify: true,
    icon: '/favicon.ico',
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/fila') && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
