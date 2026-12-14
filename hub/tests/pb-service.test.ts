import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ServiceTokenCache, serviceCredentialsFromEnv, tokenExpiry, withAuthorization } from '../src/lib/pb-service';

function jwt(exp: number): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64({ exp, type: 'auth' })}.sig`;
}

function fakeFetch(tokens: (string | number)[]) {
  const calls: string[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url} ${init.body}`);
    const next = tokens.shift();
    if (typeof next === 'number') return new Response('{}', { status: next });
    return new Response(JSON.stringify({ token: next }), { status: 200 });
  };
  return { calls, fetcher };
}

describe('conta de serviço do Hub', () => {
  it('sem variáveis: não loga e não muda nada', async () => {
    assert.equal(serviceCredentialsFromEnv({} as unknown as NodeJS.ProcessEnv), null);
    assert.equal(serviceCredentialsFromEnv({ PB_SERVICE_EMAIL: 'a@b', PB_SERVICE_PASSWORD: '' } as unknown as NodeJS.ProcessEnv), null);
    const { calls, fetcher } = fakeFetch([]);
    const cache = new ServiceTokenCache('https://pb.test', null, fetcher);
    assert.equal(await cache.get(), null);
    assert.equal(calls.length, 0);
  });

  it('loga uma vez, reaproveita e renova perto do vencimento', async () => {
    let now = 1_000_000;
    const { calls, fetcher } = fakeFetch([jwt(now + 7200), jwt(now + 9000)]);
    const cache = new ServiceTokenCache('https://pb.test/', { email: 'hub@x.invalid', password: 's' }, fetcher, () => now);
    const t1 = await cache.get();
    assert.equal(await cache.get(), t1);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /^POST https:\/\/pb\.test\/api\/collections\/users\/auth-with-password /);
    now += 3700; // falta menos de 1 h
    const t2 = await cache.get();
    assert.notEqual(t2, t1);
    assert.equal(calls.length, 2);
  });

  it('chamadas simultâneas compartilham o mesmo login', async () => {
    const { calls, fetcher } = fakeFetch([jwt(2_000_000_000)]);
    const cache = new ServiceTokenCache('https://pb.test', { email: 'a@b', password: 's' }, fetcher);
    const [a, b, c] = await Promise.all([cache.get(), cache.get(), cache.get()]);
    assert.equal(calls.length, 1);
    assert.ok(a && a === b && b === c);
  });

  it('login recusado ou servidor fora: segue anônimo e tenta de novo depois', async () => {
    const { calls, fetcher } = fakeFetch([400, jwt(2_000_000_000)]);
    const cache = new ServiceTokenCache('https://pb.test', { email: 'a@b', password: 's' }, fetcher);
    assert.equal(await cache.get(), null);
    assert.ok(await cache.get());
    assert.equal(calls.length, 2);
    const down = new ServiceTokenCache('https://pb.test', { email: 'a@b', password: 's' }, async () => {
      throw new Error('ECONNREFUSED');
    });
    assert.equal(await down.get(), null);
  });

  it('lê o exp do token e não sobrescreve Authorization já presente', () => {
    assert.equal(tokenExpiry(jwt(123)), 123);
    assert.equal(tokenExpiry('lixo'), null);
    assert.deepEqual(withAuthorization(undefined, 'T'), { Authorization: 'T' });
    assert.deepEqual(withAuthorization({ authorization: 'U' }, 'T'), { authorization: 'U' });
    assert.equal(withAuthorization(undefined, null), undefined);
  });
});
