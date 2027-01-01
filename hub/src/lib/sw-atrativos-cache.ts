import { TWA_OFFLINE_PATH } from './tourist-twa';

/** Mesmo prefixo de `public/sw-atrativos.js`. */
const CACHE_PREFIX = 'jalapao-atrativos-';

/**
 * Apaga as páginas guardadas pelo service worker do turista. Ele responde
 * primeiro com a cópia guardada: sem isto, a próxima visita abriria no idioma
 * anterior. A página offline é buscada de novo, já no idioma escolhido.
 */
export async function dropCachedPages(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    // Sem rede as cópias são tudo o que há para mostrar: ficam.
    if (!navigator.onLine) return;
    for (const name of await caches.keys()) {
      if (!name.startsWith(CACHE_PREFIX)) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) await cache.delete(request);
      await cache.add(new Request(TWA_OFFLINE_PATH, { cache: 'reload' }));
    }
  } catch {
    // Cache indisponível (modo privado): nada a limpar.
  }
}
