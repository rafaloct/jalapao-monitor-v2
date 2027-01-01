import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { climaProvavel, loadClimaSnapshot } from '../src/lib/clima-data';

const fetchReal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchReal;
});

describe('reserva de espaço do clima', () => {
  it('reserva antes da primeira consulta; não reserva depois de fontes vazias', async () => {
    assert.equal(climaProvavel(), true);
    globalThis.fetch = (async () => {
      throw new Error('fora do ar');
    }) as typeof fetch;
    const snap = await loadClimaSnapshot();
    assert.equal(snap.previsoes.length + snap.avisos.length, 0);
    assert.equal(climaProvavel(), false);
  });
});
