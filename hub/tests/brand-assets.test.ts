import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Toda peça de marca gerada tem procedência registrada e o arquivo versionado
// é exatamente o que o manifesto descreve (docs/brand/assets-manifest.json).

// Compilado em hub/.next/test-dist/tests.
const ROOT = resolve(__dirname, '../../../..');
const rd = (p: string) => readFileSync(join(ROOT, p));

interface Asset { arquivo: string; dimensoes: string; sha256: string; insumos: string[]; autoria: string; licenca: string; uso: string }
const manifest: { assets: Asset[] } = JSON.parse(rd('docs/brand/assets-manifest.json').toString('utf8'));

function pngSize(buf: Buffer): string {
  assert.equal(buf.subarray(1, 4).toString('latin1'), 'PNG');
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

describe('peças de marca e comerciais', () => {
  for (const a of manifest.assets) {
    it(`${a.arquivo} confere com o manifesto`, () => {
      const buf = rd(a.arquivo);
      assert.equal(createHash('sha256').update(buf).digest('hex'), a.sha256);
      if (a.arquivo.endsWith('.png')) assert.equal(pngSize(buf), a.dimensoes);
      assert.ok(a.autoria && a.licenca && a.uso, 'procedência completa');
      for (const insumo of a.insumos) {
        if (!insumo.includes('*')) assert.ok(existsSync(join(ROOT, insumo)), `insumo ${insumo} existe`);
      }
    });
  }

  it('nenhuma peça em docs/brand fica fora do manifesto', () => {
    const listed = new Set(manifest.assets.map((a) => a.arquivo));
    for (const dir of ['docs/brand/play', 'docs/brand/comerciais']) {
      for (const f of readdirSync(join(ROOT, dir))) assert.ok(listed.has(`${dir}/${f}`), `${dir}/${f} sem procedência`);
    }
  });

  it('arte de destaque e OG nos tamanhos exigidos', () => {
    assert.equal(pngSize(rd('docs/brand/play/feature-graphic-1024x500.png')), '1024x500');
    assert.equal(pngSize(rd('hub/public/og-atrativos.png')), '1200x630');
  });

  it('/atrativos usa a imagem de compartilhamento própria', () => {
    assert.match(rd('hub/src/app/atrativos/layout.tsx').toString('utf8'), /\/og-atrativos\.png/);
  });

  it('app web do operador instala com ícones PNG 192 e 512 e um maskable', () => {
    const m = JSON.parse(rd('web/manifest.json').toString('utf8')) as { icons: { src: string; sizes: string; purpose: string }[] };
    for (const [sizes, purpose] of [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]) {
      const icon = m.icons.find((i) => i.sizes === sizes && i.purpose === purpose);
      assert.ok(icon, `${sizes} ${purpose}`);
      assert.equal(pngSize(rd(`web/${icon.src}`)), sizes);
    }
  });
});
