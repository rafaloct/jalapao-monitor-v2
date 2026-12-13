/** Falha não é vazio: busca estrita só relança indisponibilidade. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { rethrowIfUnavailable } from '../src/lib/places-service';

describe('rethrowIfUnavailable', () => {
  const err = (status?: number) => Object.assign(new Error('x'), status === undefined ? {} : { status });

  it('rede (status 0), 5xx ou erro sem status sobem quando estrito', () => {
    for (const e of [err(0), err(502), err(503), err()]) {
      assert.throws(() => rethrowIfUnavailable(e, { strict: true }));
    }
  });

  it('coleção ausente (404) ou filtro inválido (400) continuam vazios', () => {
    assert.doesNotThrow(() => rethrowIfUnavailable(err(404), { strict: true }));
    assert.doesNotThrow(() => rethrowIfUnavailable(err(400), { strict: true }));
  });

  it('sem strict, nada sobe (painel interno e demais chamadores)', () => {
    assert.doesNotThrow(() => rethrowIfUnavailable(err(0), {}));
  });
});
