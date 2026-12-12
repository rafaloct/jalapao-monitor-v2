import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TV_STAGE_H, TV_STAGE_W, tvStageScale } from '../src/lib/tv-stage';

describe('tvStageScale — telão cabe inteiro em qualquer tela', () => {
  it('TV Full HD: escala 1', () => {
    assert.equal(tvStageScale(1920, 1080), 1);
  });

  it('TV 4K: amplia 2x', () => {
    assert.equal(tvStageScale(3840, 2160), 2);
  });

  it('notebook 1366×768 / TV com escala 125%: reduz sem cortar', () => {
    for (const [w, h] of [
      [1366, 768],
      [1536, 864],
    ]) {
      const s = tvStageScale(w, h);
      assert.ok(TV_STAGE_W * s <= w + 1e-9 && TV_STAGE_H * s <= h + 1e-9);
    }
  });

  it('tela mais alta que 16:9 limita pela largura (faixas em cima e embaixo)', () => {
    const s = tvStageScale(1280, 1024);
    assert.equal(s, 1280 / 1920);
    assert.ok(TV_STAGE_H * s < 1024);
  });

  it('janela ainda sem medida não zera o palco', () => {
    assert.equal(tvStageScale(0, 0), 1);
  });
});
