import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = readFileSync(join(process.cwd(), 'src/app/participar/page.tsx'), 'utf8');

describe('vídeos de /participar', () => {
  it('dois vídeos, sem autoplay, preload none, com poster', () => {
    assert.equal((page.match(/<video/g) ?? []).length, 2);
    assert.doesNotMatch(page, /autoPlay|autoplay/);
    assert.equal((page.match(/preload="none"/g) ?? []).length, 2);
    assert.match(page, /poster="\/captacao\/poster_fervedouro\.jpg"/);
    assert.match(page, /poster="\/captacao\/poster_restaurante\.jpg"/);
  });
  it('cada vídeo tem descrição acessível e fallback para o arquivo', () => {
    for (const id of ['video-fervedouro-descricao', 'video-restaurante-descricao']) {
      assert.match(page, new RegExp(`aria-describedby="${id}"`));
      assert.match(page, new RegExp(`<details id="${id}"`));
    }
    assert.match(page, /href="\/captacao\/cenario_01_fervedouro\.mp4"/);
    assert.match(page, /href="\/captacao\/cenario_02_restaurante\.mp4"/);
  });
});
