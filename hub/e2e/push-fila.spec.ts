import { expect, test } from '@playwright/test';

/**
 * PUSH-01 (#324) — degradação sem VAPID: o ambiente e2e não define chaves,
 * então as rotas de push respondem "desligado" sem erro fatal e a fila
 * segue no comportamento anterior (alerta local com a página aberta).
 * Chaves/endpoints reais nunca entram em teste; o caminho com push ligado
 * é coberto por tests/push-queue.test.ts com falsos.
 */
test.describe('push da fila sem VAPID (degradação)', () => {
  test('GET /api/fila/push informa desligado, sem chave pública', async ({ request }) => {
    const res = await request.get('/api/fila/push');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.enabled).toBe(false);
    expect(body.publicKey).toBeNull();
  });

  test('POST de inscrição não quebra: responde desligado', async ({ request }) => {
    const res = await request.post('/api/fila/push', {
      data: {
        token: 'a'.repeat(24),
        lang: 'pt',
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/fake-e2e',
          keys: {
            p256dh: Buffer.alloc(65, 3).toString('base64url'),
            auth: Buffer.alloc(16, 5).toString('base64url'),
          },
        },
      },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.enabled).toBe(false);
    expect(body.subscribed).toBe(false);
  });

  test('DELETE (desativar) é idempotente mesmo desligado', async ({ request }) => {
    const res = await request.delete('/api/fila/push', {
      data: { endpoint: 'https://fcm.googleapis.com/fcm/send/fake-e2e' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).unsubscribed).toBe(true);
  });

  test('dispatch sem segredo configurado não existe (404)', async ({ request }) => {
    const res = await request.post('/api/fila/push/dispatch');
    expect(res.status()).toBe(404);
  });
});
