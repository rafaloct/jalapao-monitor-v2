import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  LEGACY_PRIVACY_PATH,
  LEGACY_TERMS_PATH,
  PRIVACY_PATH,
  RESEARCH_PARTNER,
  TERMS_PATH,
  TRIOVIA_CNPJ,
  TRIOVIA_LEGAL_NAME,
} from '../src/lib/legal-identity';

/** Raiz do hub a partir do teste compilado (.next/test-dist/tests). */
const HUB_ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => readFileSync(path.join(HUB_ROOT, rel), 'utf8');

describe('identidade legal e rotas de privacidade/termos (#268)', () => {
  it('canônicas vivem dentro do escopo do TWA (/atrativos)', () => {
    assert.equal(PRIVACY_PATH, '/atrativos/privacidade');
    assert.equal(TERMS_PATH, '/atrativos/termos');
    assert.equal(LEGACY_PRIVACY_PATH, '/privacidade');
    assert.equal(LEGACY_TERMS_PATH, '/termos');
  });

  it('responsável é a TrioVia (razão social + CNPJ); UFT/NERUDS é parceira de pesquisa', () => {
    assert.equal(TRIOVIA_LEGAL_NAME, 'ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA');
    assert.equal(TRIOVIA_CNPJ, '70.750.195/0001-72');
    assert.equal(RESEARCH_PARTNER, 'UFT/NERUDS');
  });

  it('next.config redireciona permanentemente as rotas legadas para as canônicas', () => {
    const config = read('next.config.mjs');
    assert.ok(
      config.includes(
        `{ source: '${LEGACY_PRIVACY_PATH}', destination: '${PRIVACY_PATH}', permanent: true }`,
      ),
    );
    assert.ok(
      config.includes(
        `{ source: '${LEGACY_TERMS_PATH}', destination: '${TERMS_PATH}', permanent: true }`,
      ),
    );
  });

  it('rodapé de atrativos exibe responsável, CNPJ e parceira de pesquisa', () => {
    const layout = read('src/app/atrativos/layout.tsx');
    for (const token of [
      'TRIOVIA_LEGAL_NAME',
      'TRIOVIA_CNPJ',
      'RESEARCH_PARTNER',
      'PRIVACY_PATH',
      'TERMS_PATH',
    ]) {
      assert.ok(layout.includes(token), `layout sem ${token}`);
    }
  });

  it('páginas canônicas existem sob /atrativos e citam responsável/parceira', () => {
    for (const rel of [
      'src/app/atrativos/privacidade/page.tsx',
      'src/app/atrativos/termos/page.tsx',
    ]) {
      const page = read(rel);
      assert.ok(page.includes('TRIOVIA_LEGAL_NAME'), `${rel} sem razão social`);
      assert.ok(page.includes('TRIOVIA_CNPJ'), `${rel} sem CNPJ`);
      assert.ok(page.includes('RESEARCH_PARTNER'), `${rel} sem parceira de pesquisa`);
    }
  });
});
