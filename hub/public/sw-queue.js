/* Service worker da página pública de fila (QUEUE-01).
 *
 * Dois papéis:
 * 1. `push` — recebe Web Push quando uma chave VAPID estiver configurada
 *    (backend futuro); exibe a notificação "Faltam X grupos" / "entrou na
 *    água" mesmo com a aba em segundo plano.
 * 2. `notificationclick` — foca/abre a página `/fila/<token>` de origem.
 *
 * Notificações disparadas pela própria página aberta (mudança de estado
 * detectada no polling) usam `registration.showNotification` — não exigem
 * servidor de push nem VAPID.
 */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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
