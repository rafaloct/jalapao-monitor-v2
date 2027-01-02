import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GUIDE_SCOPE } from '../src/lib/sw-atrativos-cache';
import { TWA_OFFLINE_PATH } from '../src/lib/tourist-twa';

const HUB = path.resolve(__dirname, '..', '..', '..');
const read = (f: string) => readFileSync(path.join(HUB, f), 'utf8');
const constant = (source: string, name: string) => new RegExp(`const ${name} = '([^']+)'`).exec(source)?.[1];

/** O worker é JS puro em /public e não importa nada do código: as peças em comum são conferidas aqui. */
describe('service worker das páginas públicas', () => {
  const sw = read('public/sw-atrativos.js');
  const lib = read('src/lib/sw-atrativos-cache.ts');

  it('endereços e prefixo iguais aos do código', () => {
    assert.equal(constant(sw, 'GUIDE_URL'), GUIDE_SCOPE);
    assert.equal(constant(sw, 'OFFLINE_URL'), TWA_OFFLINE_PATH);
    assert.equal(constant(sw, 'CACHE_PREFIX'), constant(lib, 'CACHE_PREFIX'));
    assert.equal(constant(sw, 'LANG_HEADER'), constant(lib, 'LANG_HEADER'));
  });

  it('só a página do guia com dados leva a marca que libera a cópia', () => {
    const mark = constant(sw, 'GUIDE_MARK')!;
    assert.equal(read('src/app/guia/page.tsx').split(mark).length - 1, 1);
    assert.ok(!read('src/app/guia/loading.tsx').includes(mark));
  });

  it('trocar de idioma ou de versão não apaga a última situação nem os arquivos', () => {
    const prefix = constant(sw, 'CACHE_PREFIX')!;
    assert.ok(!constant(sw, 'STATIC_CACHE')!.startsWith(prefix));
    assert.ok(!constant(lib, 'SITUATION_CACHE')!.startsWith(prefix));
  });
});
