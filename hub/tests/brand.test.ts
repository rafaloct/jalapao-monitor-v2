import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { BRAND_LOGOS, PROJECT_CREDIT } from '../src/lib/brand';

const HUB_ROOT = path.resolve(__dirname, '../../..');
const file = (src: string) => path.join(HUB_ROOT, 'public', src);

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return pages(full);
    return e.name === 'page.tsx' ? [full] : [];
  });
}

describe('marcas do projeto', () => {
  it('todo arquivo existe com o nome exato (Linux diferencia maiúsculas)', () => {
    for (const { src } of Object.values(BRAND_LOGOS)) {
      assert.ok(src.startsWith('/brand/'), `${src} deve ser absoluto: rotas aninhadas quebram caminho relativo`);
      assert.ok(existsSync(file(src)), src);
      assert.ok(readdirSync(path.dirname(file(src))).includes(path.basename(src)), src);
    }
  });

  it('width/height batem com o arquivo (espaço reservado sem distorção)', () => {
    for (const { src, width, height } of Object.values(BRAND_LOGOS)) {
      const buf = readFileSync(file(src));
      if (src.endsWith('.png')) {
        assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [width, height], src);
      } else {
        assert.match(buf.toString('utf8'), new RegExp(`viewBox="0 0 ${width} ${height}"`), src);
      }
    }
  });

  it('crédito em português é o texto definido pelo mantenedor', () => {
    assert.equal(PROJECT_CREDIT.pt, 'Idealizado, pesquisado e mantido por Rafael, Cleiton, Juliana — TrioVia');
  });

  it('toda página tem as marcas: telão, layout de /atrativos ou rodapé compacto', () => {
    const app = path.join(HUB_ROOT, 'src/app');
    for (const p of pages(app)) {
      const rel = path.relative(app, p);
      if (rel.startsWith('tv/') || rel.startsWith('atrativos/')) continue;
      assert.match(readFileSync(p, 'utf8'), /<InstitutionalFooter variant="compact"/, rel);
    }
    assert.match(readFileSync(path.join(app, 'atrativos/layout.tsx'), 'utf8'), /<BrandLogos/);
  });
});
