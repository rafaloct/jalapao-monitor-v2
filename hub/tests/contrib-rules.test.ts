import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkCaption,
  dhashFromGray9x8,
  distanceM,
  exifCaptureDate,
  faceBoxes,
  findDuplicate,
  hammingHex,
  isApproximateCoordinate,
  likelihoodAtLeast,
  safeSearchRejects,
  textCoverage,
} from '../src/lib/contrib/rules';

describe('CTB · regras puras do pipeline de fotos', () => {
  it('distância: 1 km em latitude ≈ 0,009°', () => {
    const d = distanceM(-10.1, -46.8, -10.109, -46.8);
    assert.ok(d > 990 && d < 1010, String(d));
  });

  it('coordenada repetida em 3+ locais é aproximada', () => {
    const c = { latitude: -10.567, longitude: -46.4234 };
    assert.equal(isApproximateCoordinate(c, [c, { ...c }, { ...c }]), true);
    assert.equal(isApproximateCoordinate(c, [c, { latitude: -10.1, longitude: -46.8 }]), false);
  });

  it('dHash e Hamming', () => {
    const asc = Array.from({ length: 72 }, (_, i) => i % 9);
    const desc = Array.from({ length: 72 }, (_, i) => 8 - (i % 9));
    const a = dhashFromGray9x8(asc);
    const b = dhashFromGray9x8(desc);
    assert.equal(a, '0000000000000000');
    assert.equal(b, 'ffffffffffffffff');
    assert.equal(hammingHex(a, b), 64);
    assert.equal(findDuplicate('0000000000000003', [{ id: 'x', phash: a }]), 'x');
    assert.equal(findDuplicate(b, [{ id: 'x', phash: a }]), null);
  });

  it('EXIF: data mais antiga, lida como BRT', () => {
    const txt = 'Exif..2026:12:15 14:00:00..2026:12:15 10:52:07..';
    const d = exifCaptureDate(new TextEncoder().encode(txt));
    assert.equal(d?.toISOString(), '2026-12-15T13:52:07.000Z');
    assert.equal(exifCaptureDate(new TextEncoder().encode('sem data')), null);
  });

  it('legenda: links, telefones e termos', () => {
    assert.deepEqual(checkCaption('  Água   clara hoje '), { ok: true, caption: 'Água clara hoje' });
    assert.equal(checkCaption('veja www.site.com').ok, false);
    assert.equal(checkCaption('liga 63 99999-1234').ok, false);
    assert.equal(checkCaption('que merda de estrada').ok, false);
    assert.equal(checkCaption('x'.repeat(141)).ok, false);
    assert.deepEqual(checkCaption(null), { ok: true, caption: '' });
  });

  it('SafeSearch: recusa só o provável; possível só sinaliza', () => {
    assert.equal(likelihoodAtLeast('POSSIBLE', 'LIKELY'), false);
    assert.equal(safeSearchRejects({ adult: 'LIKELY' }), true);
    assert.equal(safeSearchRejects({ racy: 'LIKELY' }), false);
    assert.equal(safeSearchRejects({ violence: 'VERY_LIKELY' }), true);
    assert.equal(safeSearchRejects({}), false);
  });

  it('rostos: caixa com folga e recortada à imagem', () => {
    const boxes = faceBoxes([{ boundingPoly: { vertices: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }] } }], 100, 100);
    assert.deepEqual(boxes, [{ x: 0, y: 0, w: 60, h: 60 }]);
  });

  it('cobertura de texto ignora o bloco inteiro (índice 0)', () => {
    const v = (x: number, y: number, w: number, h: number) => ({ boundingPoly: { vertices: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] } });
    assert.equal(textCoverage([v(0, 0, 100, 100), v(0, 0, 10, 10), v(20, 20, 10, 10)], 100, 100), 0.02);
    assert.equal(textCoverage([v(0, 0, 100, 100)], 100, 100), 0);
  });
});
