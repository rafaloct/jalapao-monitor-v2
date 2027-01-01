import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstile } from '../src/lib/contrib/turnstile';
import { analyzeImage } from '../src/lib/contrib/vision';

function hangingFetcher(_url: string, init: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const keepAlive = setTimeout(() => reject(new Error('timeout não disparou')), 1000);
    init.signal?.addEventListener('abort', () => {
      clearTimeout(keepAlive);
      reject(init.signal?.reason ?? new Error('aborted'));
    });
  });
}

describe('CTB · timeouts explícitos nas APIs externas (Turnstile e Vision)', () => {
  it('verifyTurnstile envia AbortSignal e retorna false em abort/timeout', async () => {
    let receivedSignal: AbortSignal | null | undefined;
    const ok = await verifyTurnstile(
      'tok-valido',
      '203.0.113.10',
      'sec-teste',
      async (_url, init) => {
        receivedSignal = init.signal;
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      },
    );
    assert.equal(ok, true);
    assert.ok(receivedSignal instanceof AbortSignal);

    const timedOut = await verifyTurnstile('tok-valido', null, 'sec-teste', hangingFetcher, 15);
    assert.equal(timedOut, false);
  });

  it('analyzeImage envia AbortSignal e propaga erro em abort/timeout', async () => {
    let receivedSignal: AbortSignal | null | undefined;
    const res = await analyzeImage(
      new Uint8Array([1, 2, 3]),
      'key-teste',
      async (_url, init) => {
        receivedSignal = init.signal;
        return new Response(
          JSON.stringify({
            responses: [{ safeSearchAnnotation: { adult: 'VERY_UNLIKELY' }, faceAnnotations: [], textAnnotations: [] }],
          }),
          { status: 200 },
        );
      },
    );
    assert.ok(receivedSignal instanceof AbortSignal);
    assert.equal(res.safe.adult, 'VERY_UNLIKELY');

    await assert.rejects(() => analyzeImage(new Uint8Array([1, 2, 3]), 'key-teste', hangingFetcher, 15));
  });
});
