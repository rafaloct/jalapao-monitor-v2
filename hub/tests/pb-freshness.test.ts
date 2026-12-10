import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import pb from '../src/lib/pb';

/**
 * Regressão do bug de freshness server-side reproduzido em staging
 * (2026-12-10): a posição pública da fila ficava congelada na primeira
 * leitura do dia porque o Next.js 14 cacheava os fetches do SDK no Data
 * Cache em build de produção — mesmo com `dynamic = 'force-dynamic'` na
 * rota. A recomputação gerava `updatedAtIso` fresco sobre dados obsoletos.
 * A guarda exige que todo request do cliente compartilhado carregue
 * `cache: 'no-store'` explícito via `beforeSend`.
 */
describe('pb client — freshness server-side', () => {
  it('configura beforeSend no cliente compartilhado', () => {
    assert.equal(typeof pb.beforeSend, 'function');
  });

  it('beforeSend injeta cache no-store preservando url e opções', async () => {
    const hook = pb.beforeSend;
    assert.ok(hook, 'beforeSend deve estar configurado');
    const result = await hook('http://pb.local/api/collections/visits/records', {
      method: 'GET',
      headers: { 'X-Test': '1' },
    });
    assert.ok(result, 'beforeSend deve retornar url/options');
    assert.equal(result.url, 'http://pb.local/api/collections/visits/records');
    const options = result.options;
    assert.ok(options, 'beforeSend deve preservar as opções do request');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.method, 'GET');
    assert.deepEqual(options.headers, { 'X-Test': '1' });
  });

  it('beforeSend sobrescreve qualquer cache pré-existente', async () => {
    const hook = pb.beforeSend;
    assert.ok(hook);
    const result = await hook('http://pb.local/api/health', {
      cache: 'force-cache',
    });
    assert.equal(result?.options?.cache, 'no-store');
  });
});
