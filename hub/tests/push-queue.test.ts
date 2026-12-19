import { describe, it } from 'node:test';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

import {
  buildPushPayload,
  createWebPushSender,
  deliveryEventKey,
  dispatchQueuePushes,
  dispatchSecretMatches,
  hashQueueToken,
  isAllowedPushEndpoint,
  parseSubscriptionInput,
  pushEnabled,
  queuePushEventFor,
  vapidConfigFromEnv,
  type PushSender,
  type PushStore,
  type QueuePushEventKind,
  type StoredPushSubscription,
} from '../src/lib/push-queue';
import type { QueueVisitRecord } from '../src/lib/queue-position';

/**
 * PUSH-01 (#324) — chaves e endpoints 100% falsos. Cobre: degradação sem
 * VAPID, validação da inscrição (allowlist anti-SSRF), payload sem dado
 * pessoal, idempotência por evento e limpeza de inscrição expirada sem
 * derrubar os demais envios.
 */

const b64url = (bytes: number, fill = 7) =>
  Buffer.alloc(bytes, fill).toString('base64url');

const FAKE_VAPID = {
  VAPID_PUBLIC_KEY: b64url(65, 4),
  VAPID_PRIVATE_KEY: b64url(32, 9),
  VAPID_SUBJECT: 'mailto:operacao@example.invalid',
};
const FAKE_SERVICE = {
  PB_SERVICE_EMAIL: 'hub-servico@example.invalid',
  PB_SERVICE_PASSWORD: 'fake-password-for-tests',
};
const TOKEN = 'a'.repeat(24);
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/fake-endpoint-123';

function subscriptionBody(overrides: Record<string, unknown> = {}) {
  return {
    token: TOKEN,
    lang: 'pt',
    subscription: {
      endpoint: ENDPOINT,
      keys: { p256dh: b64url(65, 3), auth: b64url(16, 5) },
    },
    ...overrides,
  };
}

describe('PUSH-01 · configuração VAPID e degradação', () => {
  it('sem chaves, push fica desligado (comportamento atual)', () => {
    assert.equal(vapidConfigFromEnv({}), null);
    assert.equal(pushEnabled({}), null);
    assert.equal(pushEnabled({ ...FAKE_SERVICE }), null);
  });

  it('chave malformada ou subject inválido desliga em vez de quebrar', () => {
    assert.equal(vapidConfigFromEnv({ ...FAKE_VAPID, VAPID_PUBLIC_KEY: 'curta' }), null);
    assert.equal(vapidConfigFromEnv({ ...FAKE_VAPID, VAPID_PRIVATE_KEY: b64url(31) }), null);
    assert.equal(vapidConfigFromEnv({ ...FAKE_VAPID, VAPID_SUBJECT: 'operacao' }), null);
    assert.equal(vapidConfigFromEnv({ ...FAKE_VAPID, VAPID_SUBJECT: '' }), null);
  });

  it('com VAPID completo mas sem conta de serviço, continua desligado', () => {
    assert.ok(vapidConfigFromEnv(FAKE_VAPID));
    assert.equal(pushEnabled(FAKE_VAPID), null);
    assert.ok(pushEnabled({ ...FAKE_VAPID, ...FAKE_SERVICE }));
  });
});

describe('PUSH-01 · validação da inscrição', () => {
  it('aceita inscrição válida de host de push conhecido', () => {
    const parsed = parseSubscriptionInput(subscriptionBody());
    assert.ok(parsed);
    assert.equal(parsed.token, TOKEN);
    assert.equal(parsed.endpoint, ENDPOINT);
    assert.equal(parsed.lang, 'pt');
  });

  it('recusa endpoint fora da allowlist (anti-SSRF) e http', () => {
    assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/x'), true);
    assert.equal(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'), true);
    assert.equal(isAllowedPushEndpoint('https://web.push.apple.com/x'), true);
    assert.equal(isAllowedPushEndpoint('https://evil.example.com/push'), false);
    assert.equal(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.example.com/x'), false);
    assert.equal(isAllowedPushEndpoint('http://fcm.googleapis.com/x'), false);
    assert.equal(
      parseSubscriptionInput(
        subscriptionBody({
          subscription: { endpoint: 'https://169.254.169.254/latest', keys: { p256dh: b64url(65), auth: b64url(16) } },
        }),
      ),
      null,
    );
  });

  it('recusa token inválido e chaves do navegador malformadas', () => {
    assert.equal(parseSubscriptionInput(subscriptionBody({ token: 'G-042' })), null);
    assert.equal(
      parseSubscriptionInput(
        subscriptionBody({
          subscription: { endpoint: ENDPOINT, keys: { p256dh: 'abc', auth: b64url(16) } },
        }),
      ),
      null,
    );
    assert.equal(parseSubscriptionInput(null), null);
    assert.equal(parseSubscriptionInput({}), null);
  });

  it('idioma desconhecido cai para pt', () => {
    assert.equal(parseSubscriptionInput(subscriptionBody({ lang: 'fr' }))?.lang, 'pt');
    assert.equal(parseSubscriptionInput(subscriptionBody({ lang: 'en' }))?.lang, 'en');
  });
});

describe('PUSH-01 · evento, payload e idempotência', () => {
  it('limiares iguais aos do alerta local da página', () => {
    assert.deepEqual(queuePushEventFor('visiting', 0), { kind: 'called', groupsAhead: 0 });
    assert.deepEqual(queuePushEventFor('queued', 0), { kind: 'next', groupsAhead: 0 });
    assert.deepEqual(queuePushEventFor('queued', 2), { kind: 'approaching', groupsAhead: 2 });
    assert.equal(queuePushEventFor('queued', 3), null);
    assert.equal(queuePushEventFor('exited', 0), null);
    assert.equal(queuePushEventFor('unknown', 0), null);
  });

  it('payload não leva dado pessoal e abre a página da fila', () => {
    const payload = JSON.parse(buildPushPayload({ kind: 'called', groupsAhead: 0 }, 'pt', TOKEN));
    assert.equal(payload.url, `/fila/${TOKEN}`);
    assert.ok(!payload.body.includes(TOKEN));
    assert.ok(!/G-\d/.test(payload.body));
    assert.match(payload.body, /chamado/);
  });

  it('event_key é estável por evento/dia e muda entre eventos', () => {
    const hash = hashQueueToken(TOKEN);
    const a = deliveryEventKey('sub1', hash, { kind: 'next', groupsAhead: 0 }, '2026-12-18');
    const b = deliveryEventKey('sub1', hash, { kind: 'next', groupsAhead: 0 }, '2026-12-18');
    const c = deliveryEventKey('sub1', hash, { kind: 'called', groupsAhead: 0 }, '2026-12-18');
    const d = deliveryEventKey('sub1', hash, { kind: 'next', groupsAhead: 0 }, '2026-12-19');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.notEqual(a, d);
    assert.match(a, /^[a-f0-9]{64}$/);
    // O hash não vaza o token.
    assert.ok(!hash.includes(TOKEN));
  });

  it('segredo de dispatch compara em tempo constante e exige valor', () => {
    assert.equal(dispatchSecretMatches('abc', 'abc'), true);
    assert.equal(dispatchSecretMatches('abd', 'abc'), false);
    assert.equal(dispatchSecretMatches(null, 'abc'), false);
    assert.equal(dispatchSecretMatches('abc', undefined), false);
  });
});

// ── Varredura com store/sender falsos ───────────────────────────────────────

class FakeStore implements PushStore {
  subs: StoredPushSubscription[] = [];
  claims = new Set<string>();
  deleted: string[] = [];

  async upsertSubscription() {}
  async deleteByEndpointHash() {}
  async listSubscriptions() {
    return [...this.subs];
  }
  async deleteSubscription(id: string) {
    this.deleted.push(id);
    this.subs = this.subs.filter((s) => s.id !== id);
  }
  async claimDelivery(eventKey: string, _sub: string, _kind: QueuePushEventKind) {
    if (this.claims.has(eventKey)) return false;
    this.claims.add(eventKey);
    return true;
  }
  async releaseDelivery(eventKey: string) {
    this.claims.delete(eventKey);
  }
  async pruneDeliveriesBefore() {}
}

function storedSub(id: string, token: string, created = new Date().toISOString()): StoredPushSubscription {
  return {
    id,
    endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    p256dh: b64url(65, 3),
    auth: b64url(16, 5),
    queueTokenHash: hashQueueToken(token),
    lang: 'pt',
    created,
  };
}

function visit(partial: Partial<QueueVisitRecord>): QueueVisitRecord {
  return {
    id: partial.id ?? 'v1',
    group_id: partial.group_id ?? 'g1',
    atrativo: partial.atrativo ?? 'Fervedouro Falso',
    pax_qty: 2,
    status: partial.status ?? 'fila',
    arrival_time: partial.arrival_time ?? '2026-12-18 12:00:00.000Z',
    entry_time: partial.entry_time ?? null,
    exit_time: null,
    group_name: null,
    queue_token: partial.queue_token ?? TOKEN,
  };
}

describe('PUSH-01 · varredura de envio', () => {
  it('grupo chamado recebe um push; repetir a varredura não duplica', async () => {
    const store = new FakeStore();
    store.subs = [storedSub('sub1', TOKEN)];
    const sent: string[] = [];
    const sender: PushSender = {
      async send(sub, payload) {
        sent.push(`${sub.id}:${payload}`);
      },
    };
    const deps = {
      store,
      sender,
      fetchTodayVisits: async () => [visit({ status: 'agua' })],
    };

    const first = await dispatchQueuePushes(deps);
    assert.equal(first.sent, 1);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].includes(`/fila/${TOKEN}`));

    const second = await dispatchQueuePushes(deps);
    assert.equal(second.sent, 0);
    assert.equal(second.skippedDuplicate, 1);
    assert.equal(sent.length, 1);
  });

  it('inscrição expirada (410) é limpa sem erro para os demais', async () => {
    const token2 = 'b'.repeat(24);
    const store = new FakeStore();
    store.subs = [storedSub('expirada', TOKEN), storedSub('valida', token2)];
    const sent: string[] = [];
    const sender: PushSender = {
      async send(sub) {
        if (sub.id === 'expirada') {
          const err = new Error('gone') as Error & { statusCode: number };
          err.statusCode = 410;
          throw err;
        }
        sent.push(sub.id);
      },
    };
    const result = await dispatchQueuePushes({
      store,
      sender,
      fetchTodayVisits: async () => [
        visit({ id: 'v1', group_id: 'g1', status: 'agua', queue_token: TOKEN }),
        visit({ id: 'v2', group_id: 'g2', status: 'agua', queue_token: token2 }),
      ],
    });
    assert.equal(result.sent, 1);
    assert.deepEqual(sent, ['valida']);
    assert.equal(result.removedExpired, 1);
    assert.deepEqual(store.deleted, ['expirada']);
  });

  it('falha transitória libera o claim para tentar de novo', async () => {
    const store = new FakeStore();
    store.subs = [storedSub('sub1', TOKEN)];
    let attempts = 0;
    const sender: PushSender = {
      async send() {
        attempts += 1;
        if (attempts === 1) {
          const err = new Error('boom') as Error & { statusCode: number };
          err.statusCode = 503;
          throw err;
        }
      },
    };
    const deps = { store, sender, fetchTodayVisits: async () => [visit({ status: 'agua' })] };
    const first = await dispatchQueuePushes(deps);
    assert.equal(first.failed, 1);
    assert.equal(first.sent, 0);
    const second = await dispatchQueuePushes(deps);
    assert.equal(second.sent, 1);
  });

  it('grupo longe na fila não recebe push; resíduo de outro dia é limpo', async () => {
    const store = new FakeStore();
    store.subs = [
      storedSub('longe', TOKEN),
      storedSub('residuo', 'c'.repeat(24), '2020-01-01T00:00:00.000Z'),
    ];
    const sender: PushSender = {
      async send() {
        throw new Error('não deveria enviar');
      },
    };
    // 4 grupos à frente do dono do TOKEN.
    const visits = [
      visit({ id: 'v0', group_id: 'g0', queue_token: 'd'.repeat(24), arrival_time: '2026-12-18 11:00:00.000Z' }),
      visit({ id: 'vx', group_id: 'gx', queue_token: 'e'.repeat(24), arrival_time: '2026-12-18 11:10:00.000Z' }),
      visit({ id: 'vy', group_id: 'gy', queue_token: 'f'.repeat(24), arrival_time: '2026-12-18 11:20:00.000Z' }),
      visit({ id: 'vz', group_id: 'gz', queue_token: 'g'.repeat(24), arrival_time: '2026-12-18 11:30:00.000Z' }),
      visit({ id: 'v1', group_id: 'g1', arrival_time: '2026-12-18 12:00:00.000Z' }),
    ];
    const result = await dispatchQueuePushes({
      store,
      sender,
      fetchTodayVisits: async () => visits,
    });
    assert.equal(result.sent, 0);
    assert.equal(result.failed, 0);
    assert.deepEqual(store.deleted, ['residuo']);
  });
});

describe('sender real web-push 4 (regressão #324)', () => {
  it('import nomeado existe em runtime: envio falha por rede, não por undefined', async () => {
    // Chaves P-256 reais geradas no teste (descartáveis, sem uso fora daqui).
    const pair = () => {
      const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const jwk = privateKey.export({ format: 'jwk' }) as { x: string; y: string; d: string };
      const publicKey = Buffer.concat([
        Buffer.from([4]),
        Buffer.from(jwk.x, 'base64url'),
        Buffer.from(jwk.y, 'base64url'),
      ]).toString('base64url');
      return { publicKey, privateKey: jwk.d };
    };
    const vapid = pair();
    const browser = pair();
    const sender = createWebPushSender({
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
      subject: 'mailto:operacao@example.invalid',
    });
    // Porta fechada local: o envio tem de chegar à camada de rede da lib.
    // Com o default import da linha 3.x, isto morria antes com
    // "Cannot read properties of undefined (reading 'sendNotification')".
    await assert.rejects(
      sender.send(
        {
          id: 'sub-teste',
          endpoint: 'https://127.0.0.1:1/push-teste',
          p256dh: browser.publicKey,
          auth: randomBytes(16).toString('base64url'),
          queueTokenHash: 'a'.repeat(64),
          lang: 'pt',
          created: '2026-12-19T00:00:00.000Z',
        },
        '{"title":"teste"}',
      ),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        assert.doesNotMatch(message, /Cannot read properties of undefined|is not a function/);
        return true;
      },
    );
  });
});
