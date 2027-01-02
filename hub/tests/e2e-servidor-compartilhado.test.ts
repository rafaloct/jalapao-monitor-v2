import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * O PocketBase falso é um só para todos os testes de navegador. Quem muda o
 * estado dele sem a marca `@servidor` derruba, às vezes, o teste de outro
 * arquivo que roda ao mesmo tempo (ci/hub, 02/01/2027).
 */
const E2E = path.resolve(__dirname, '..', '..', '..', 'e2e');

/** Blocos de primeiro nível (`test(` ou `test.describe(`) e os aninhados marcados saem antes da busca. */
function unmarkedStateChanges(source: string): string[] {
  const marked = /^( *)test\.describe\('[^']*', \{ tag: '@servidor' \}, \(\) => \{\n[\s\S]*?^\1\}\);$/gm;
  // Funções de apoio só declaram a chamada; o que conta é quem as usa.
  const helpers = /^(?: *)(?:async function \w+|const \w+ = async)[\s\S]*?^ *\}(?:;)?$/gm;
  const rest = source.replace(marked, '').replace(helpers, '');
  return rest.split('\n').filter((l) => /__e2e\/|\bpocketbase\(|\bluz\(/.test(l) && !/^\s*(\/\/|\*)/.test(l));
}

describe('testes de navegador: servidor falso compartilhado', () => {
  for (const file of readdirSync(E2E).filter((f) => f.endsWith('.spec.ts') && !['i18n.spec.ts', 'cadeia.spec.ts'].includes(f))) {
    it(`${file}: quem muda o servidor leva a marca @servidor`, () => {
      assert.deepEqual(unmarkedStateChanges(readFileSync(path.join(E2E, file), 'utf8')), []);
    });
  }
  it('o verificador pega um teste sem a marca', () => {
    assert.equal(unmarkedStateChanges("test('x', async () => {\n  await pocketbase(request, 'down');\n});\n").length, 1);
  });
});
