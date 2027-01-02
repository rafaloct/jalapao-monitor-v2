import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  isQueueVisitEvent,
  startQueuePushWatcher,
  SseFrameParser,
  type WatcherFetcher,
} from '../src/lib/push-watcher';

/**
 * PUSH-02 (#324) — watcher realtime com PocketBase 100% falso (fetch
 * injetado, frames SSE sintéticos). Cobre: assinatura visits/* com token da
 * conta de serviço, varredura de reconciliação na conexão, debounce de
 * rajada, evento irrelevante/malformado ignorado, reconexão com backoff e
 * stop() sem reconectar.
 */

const PB_CONNECT = 'event: PB_CONNECT\ndata: {"clientId":"fake-client-1"}\n\n';
const VISIT_UPDATE =
  'event: visits/*\ndata: {"action":"update","record":{"id":"v1","status":"agua"}}\n\n';

function sseResponse(chunks: string[], keepOpen = false): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!keepOpen) controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Espera acontecer, em vez de um tempo fixo: numa máquina ocupada 60 ms não
 * bastavam e a conferência vinha antes da varredura. Depois espera mais uma
 * janela, para uma varredura a mais ainda ser pega.
 */
async function settled(happened: () => boolean): Promise<void> {
  const limit = Date.now() + 5_000;
  while (!happened() && Date.now() < limit) await tick(5);
  await tick(60);
}

describe('PUSH-02 · parser SSE e filtro de evento', () => {
  it('monta frames partidos entre chunks e ignora keepalive', () => {
    const parser = new SseFrameParser();
    assert.deepEqual(parser.push(': keepalive\n\nevent: visits/*\nda'), []);
    const frames = parser.push('ta: {"action":"update"}\n\n');
    assert.deepEqual(frames, [{ event: 'visits/*', data: '{"action":"update"}' }]);
  });

  it('só visits create/update/delete é relevante; resto é ignorado', () => {
    assert.equal(isQueueVisitEvent({ event: 'visits/*', data: '{"action":"update"}' }), true);
    assert.equal(isQueueVisitEvent({ event: 'visits/*', data: '{"action":"delete"}' }), true);
    assert.equal(isQueueVisitEvent({ event: 'places/*', data: '{"action":"update"}' }), false);
    assert.equal(isQueueVisitEvent({ event: 'visits/*', data: 'não-json' }), false);
    assert.equal(isQueueVisitEvent({ event: 'PB_CONNECT', data: '{"clientId":"x"}' }), false);
  });
});

describe('PUSH-02 · watcher realtime (PocketBase falso)', () => {
  it('assina visits/* com token, reconcilia na conexão e coalesce rajada', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    let dispatches = 0;
    const fetcher: WatcherFetcher = async (url, init) => {
      requests.push({ url, init });
      if (init.method === 'POST') return new Response(null, { status: 204 });
      return sseResponse([PB_CONNECT, VISIT_UPDATE, VISIT_UPDATE, VISIT_UPDATE], true);
    };

    const watcher = startQueuePushWatcher({
      pbBaseUrl: 'http://pb-falso.invalid:8090/',
      getAuthToken: async () => 'token-falso',
      onQueueChange: async () => {
        dispatches += 1;
      },
      fetcher,
      debounceMs: 10,
      sleep: async () => {},
      log: () => {},
    });
    await settled(() => dispatches > 0);
    watcher.stop();
    await watcher.done;

    const post = requests.find((r) => r.init.method === 'POST');
    assert.ok(post, 'deveria assinar via POST /api/realtime');
    assert.equal(post.url, 'http://pb-falso.invalid:8090/api/realtime');
    assert.deepEqual(JSON.parse(String(post.init.body)), {
      clientId: 'fake-client-1',
      subscriptions: ['visits/*'],
    });
    assert.equal(
      (post.init.headers as Record<string, string>).Authorization,
      'token-falso',
    );
    // Reconciliação da conexão + 3 updates na mesma janela = 1 varredura.
    assert.equal(dispatches, 1);
  });

  it('evento irrelevante não aciona varredura além da reconciliação', async () => {
    let dispatches = 0;
    const fetcher: WatcherFetcher = async (_url, init) => {
      if (init.method === 'POST') return new Response(null, { status: 204 });
      return sseResponse(
        [PB_CONNECT, 'event: places/*\ndata: {"action":"update"}\n\n'],
        true,
      );
    };
    const watcher = startQueuePushWatcher({
      pbBaseUrl: 'http://pb-falso.invalid:8090',
      getAuthToken: async () => null,
      onQueueChange: async () => {
        dispatches += 1;
      },
      fetcher,
      debounceMs: 10,
      sleep: async () => {},
      log: () => {},
    });
    await settled(() => dispatches > 0);
    watcher.stop();
    await watcher.done;
    assert.equal(dispatches, 1); // só a reconciliação do PB_CONNECT
  });

  it('reconecta com backoff quando a conexão cai e para no stop()', async () => {
    let connects = 0;
    const backoffs: number[] = [];
    const fetcher: WatcherFetcher = async (_url, init) => {
      if (init.method === 'POST') return new Response(null, { status: 204 });
      connects += 1;
      if (connects === 1) throw new Error('conexão recusada (falso)');
      return sseResponse([PB_CONNECT], true);
    };
    const watcher = startQueuePushWatcher({
      pbBaseUrl: 'http://pb-falso.invalid:8090',
      getAuthToken: async () => 'token-falso',
      onQueueChange: async () => {},
      fetcher,
      debounceMs: 10,
      initialBackoffMs: 100,
      maxBackoffMs: 250,
      sleep: async (ms) => {
        backoffs.push(ms);
      },
      log: () => {},
    });
    await settled(() => connects > 1);
    watcher.stop();
    await watcher.done;
    assert.equal(connects, 2);
    assert.deepEqual(backoffs, [100]);
  });

  it('falha da varredura acionada não derruba o watcher', async () => {
    const logs: string[] = [];
    const fetcher: WatcherFetcher = async (_url, init) => {
      if (init.method === 'POST') return new Response(null, { status: 204 });
      return sseResponse([PB_CONNECT], true);
    };
    const watcher = startQueuePushWatcher({
      pbBaseUrl: 'http://pb-falso.invalid:8090',
      getAuthToken: async () => 'token-falso',
      onQueueChange: async () => {
        throw new Error('varredura falsa falhou');
      },
      fetcher,
      debounceMs: 10,
      sleep: async () => {},
      log: (message) => logs.push(message),
    });
    await settled(() => logs.some((l) => l.includes('varredura acionada falhou')));
    watcher.stop();
    await watcher.done;
    assert.ok(logs.some((l) => l.includes('varredura acionada falhou')));
  });
});
