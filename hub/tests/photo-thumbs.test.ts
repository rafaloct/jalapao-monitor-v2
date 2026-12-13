import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARD_PHOTO_THUMB, HERO_PHOTO_THUMB } from '../src/lib/public-attractions';
import { MARKER_PHOTO_THUMB } from '../src/lib/place-media';

// O PocketBase devolve a foto ORIGINAL para qualquer ?thumb= fora de
// places.image.thumbs (1,2 MB no lugar de ~40 KB, visto em 12/12/2026).
test('todo tamanho de miniatura pedido pelo hub está liberado na migration', () => {
  const mig = readFileSync(
    join(process.cwd(), '..', 'ops', 'pocketbase', 'pb_migrations', '1797200000_img2_places_thumbs.js'),
    'utf-8',
  );
  const m = mig.match(/const WANTED = \[([^\]]*)\]/);
  assert.ok(m, 'lista WANTED não encontrada');
  const allowed = new Set(Array.from(m[1].matchAll(/"([^"]+)"/g), (x) => x[1]));
  for (const t of [CARD_PHOTO_THUMB, HERO_PHOTO_THUMB, MARKER_PHOTO_THUMB, '160x160']) {
    assert.ok(allowed.has(t), `${t} não está em places.image.thumbs`);
  }
});
