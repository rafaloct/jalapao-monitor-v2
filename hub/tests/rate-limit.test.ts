import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createRateLimiter } from '../src/lib/rate-limit';

describe('createRateLimiter (H-F01)', () => {
  it('bloqueia a partir do limite dentro da janela e informa retryAfter', () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 60_000 });
    assert.equal(rl.hit('ip', 0).allowed, true);
    assert.equal(rl.hit('ip', 1_000).allowed, true);
    const third = rl.hit('ip', 2_000);
    assert.equal(third.allowed, false);
    assert.equal(third.retryAfterS, 58);
  });

  it('reabre a janela após windowMs e isola chaves diferentes', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1_000 });
    assert.equal(rl.hit('a', 0).allowed, true);
    assert.equal(rl.hit('a', 500).allowed, false);
    assert.equal(rl.hit('b', 500).allowed, true);
    assert.equal(rl.hit('a', 1_000).allowed, true);
  });
});
