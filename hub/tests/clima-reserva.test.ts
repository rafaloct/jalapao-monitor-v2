import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { MUNICIPIOS_CLIMA } from '../src/lib/clima';
import { climaProvavel, loadClimaSnapshot } from '../src/lib/clima-data';

const fetchReal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchReal;
  mock.timers.reset();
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

  it('cache só com aviso do INMET deixa de contar quando o aviso expira', async () => {
    // Depois do prazo de nova tentativa do teste anterior.
    const inicio = Date.now() + 10 * 60 * 1000;
    mock.timers.enable({ apis: ['Date'], now: inicio });
    const brt = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
    const aviso = {
      id_aviso: 1,
      descricao: 'Chuvas Intensas',
      inicio: brt(inicio - 3600_000),
      fim: brt(inicio + 3600_000),
      geocodes: MUNICIPIOS_CLIMA[0].ibge,
    };
    globalThis.fetch = (async (url: string) => {
      if (!String(url).includes('inmet')) throw new Error('fora do ar');
      return new Response(JSON.stringify({ hoje: [aviso] }));
    }) as typeof fetch;
    assert.equal((await loadClimaSnapshot()).avisos.length, 1);
    assert.equal(climaProvavel(), true);
    mock.timers.setTime(inicio + 2 * 3600_000);
    assert.equal(climaProvavel(), false);
  });
});
