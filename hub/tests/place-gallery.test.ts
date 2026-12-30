import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { placeGalleryUrls } from '../src/lib/place-media';
import { pickAttractionVisual } from '../src/lib/public-attractions';

// GAL-1 (#323): galeria do cadastro (places.gallery, até 5 fotos).
const ID = 'gc8g1v2cvo6kj82';

describe('placeGalleryUrls', () => {
  it('monta URLs com thumb na ordem gravada, teto de 5', () => {
    const urls = placeGalleryUrls(
      {
        id: ID,
        gallery: ['gal_a.jpg', 'gal_b.png', 'c.webp', 'd.jpg', 'e.jpg', 'f.jpg'],
      },
      '600x400',
    );
    assert.equal(urls.length, 5);
    assert.match(urls[0], new RegExp(`/api/files/places/${ID}/gal_a\\.jpg\\?thumb=600x400$`));
  });

  it('sem galeria (antes da migration) devolve lista vazia', () => {
    assert.deepEqual(placeGalleryUrls({ id: ID }), []);
    assert.deepEqual(placeGalleryUrls({ id: ID, gallery: null }), []);
    assert.deepEqual(placeGalleryUrls({ id: ID, gallery: [] }), []);
  });
});

describe('pickAttractionVisual com galeria', () => {
  it('usa a primeira foto da galeria quando não há foto principal', () => {
    const v = pickAttractionVisual(
      { id: ID, image: null, gallery: ['gal_primeira.jpg', 'gal_segunda.jpg'] },
      '600x400',
    );
    assert.equal(v.kind, 'photo');
    if (v.kind === 'photo') assert.match(v.url, /gal_primeira\.jpg\?thumb=600x400$/);
  });

  it('foto principal continua tendo precedência sobre a galeria', () => {
    const v = pickAttractionVisual(
      { id: ID, image: 'principal.jpg', gallery: ['gal_primeira.jpg'] },
      '600x400',
    );
    assert.equal(v.kind, 'photo');
    if (v.kind === 'photo') assert.match(v.url, /principal\.jpg/);
  });
});
