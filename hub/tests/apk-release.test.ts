import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { fetchApkRelease, parseRelease, releaseSource } from '../src/lib/apk-release';

const LATEST = 'https://github.com/dono/app/releases/latest/download/app.apk';
const SHA = 'ab12'.repeat(16);
const RAW = {
  tag_name: 'app-v2.6.0',
  html_url: 'https://github.com/dono/app/releases/tag/app-v2.6.0',
  published_at: '2026-12-17T17:38:37Z',
  assets: [
    { name: 'app-staging.apk', size: 1, digest: null, browser_download_url: 'https://github.com/dono/app/releases/download/app-v2.6.0/app-staging.apk' },
    { name: 'app.apk', size: 92604737, digest: `sha256:${SHA}`, browser_download_url: 'https://github.com/dono/app/releases/download/app-v2.6.0/app.apk' },
  ],
};

describe('releaseSource — de onde vem o APK configurado', () => {
  it('"latest" e versão fixa apontam para a release certa', () => {
    assert.equal(releaseSource(LATEST)?.apiUrl, 'https://api.github.com/repos/dono/app/releases/latest');
    assert.equal(
      releaseSource('https://github.com/dono/app/releases/download/app-v2.4.0/app.apk')?.apiUrl,
      'https://api.github.com/repos/dono/app/releases/tags/app-v2.4.0',
    );
  });
  it('outro endereço não gera consulta', () => {
    for (const url of [null, 'https://example.org/app.apk', 'http://github.com/dono/app/releases/latest/download/app.apk', 'x']) {
      assert.equal(releaseSource(url), null, String(url));
    }
  });
});

describe('parseRelease', () => {
  const source = { repo: 'dono/app', asset: 'app.apk' };
  it('lê o arquivo de produção, não o de staging', () => {
    const r = parseRelease(RAW, source);
    assert.equal(r?.version, '2.6.0');
    assert.equal(r?.sizeBytes, 92604737);
    assert.equal(r?.sha256, SHA);
    assert.match(r?.downloadUrl ?? '', /app-v2\.6\.0\/app\.apk$/);
  });
  it('resposta incompleta, de outra família de tag ou de outro repositório é descartada', () => {
    assert.equal(parseRelease({ message: 'rate limit' }, source), null);
    assert.equal(parseRelease({ ...RAW, assets: [] }, source), null);
    assert.equal(parseRelease({ ...RAW, tag_name: 'twa-v1.0.1' }, source), null);
    assert.equal(parseRelease(RAW, { repo: 'outro/app', asset: 'app.apk' }), null);
  });
  it('sem digest, a soma fica nula em vez de inventada', () => {
    const assets = [{ ...RAW.assets[1], digest: undefined }];
    assert.equal(parseRelease({ ...RAW, assets }, source)?.sha256, null);
  });
});

describe('fetchApkRelease', () => {
  const real = globalThis.fetch;
  afterEach(() => { globalThis.fetch = real; });

  it('guarda a leitura e sobrevive ao GitHub fora do ar', async () => {
    let calls = 0;
    let up = true;
    globalThis.fetch = (async () => {
      calls += 1;
      if (!up) throw new Error('offline');
      return Response.json(RAW);
    }) as typeof fetch;
    assert.equal((await fetchApkRelease(LATEST, 0))?.version, '2.6.0');
    await fetchApkRelease(LATEST, 60_000);
    assert.equal(calls, 1, 'dentro do prazo não consulta de novo');
    up = false;
    assert.equal((await fetchApkRelease(LATEST, 11 * 60_000))?.version, '2.6.0');
    assert.equal(calls, 2);
  });

  it('nunca respondeu: nulo, e a página mostra só o botão', async () => {
    globalThis.fetch = (async () => new Response('{}', { status: 403 })) as typeof fetch;
    assert.equal(await fetchApkRelease('https://github.com/dono/outro/releases/latest/download/app.apk', 0), null);
  });
});
