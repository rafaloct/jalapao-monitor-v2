import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ATRATIVOS_I18N,
  ATRATIVOS_LANGS,
  interpolate,
  resolveAtrativosLang,
} from '../src/lib/atrativos-i18n';

function flattenKeys(value: unknown, prefix = ''): Record<string, string> {
  if (value && typeof value === 'object') {
    const out: Record<string, string> = {};
    for (const [key, child] of Object.entries(value)) {
      Object.assign(out, flattenKeys(child, prefix ? `${prefix}.${key}` : key));
    }
    return out;
  }
  return { [prefix]: String(value) };
}

const placeholders = (text: string) =>
  Array.from(text.matchAll(/\{([A-Za-z0-9_]+)\}/g), (m) => m[1]).sort();

describe('atrativos i18n dictionary', () => {
  const reference = flattenKeys(ATRATIVOS_I18N.pt);
  const referenceKeys = Object.keys(reference).sort();

  it('has exactly the same keys in EN and ES as in the PT reference', () => {
    for (const lang of ATRATIVOS_LANGS.filter((l) => l !== 'pt')) {
      assert.deepEqual(Object.keys(flattenKeys(ATRATIVOS_I18N[lang])).sort(), referenceKeys, lang);
    }
  });

  it('has no empty strings and keeps the same placeholders in every language', () => {
    for (const lang of ATRATIVOS_LANGS) {
      const texts = flattenKeys(ATRATIVOS_I18N[lang]);
      for (const key of Object.keys(texts)) {
        assert.notEqual(texts[key].trim(), '', `${lang}.${key}`);
        assert.deepEqual(placeholders(texts[key]), placeholders(reference[key]), `${lang}.${key}`);
      }
    }
  });
});

describe('resolveAtrativosLang', () => {
  it('prefers a valid cookie over the browser language', () => {
    assert.equal(resolveAtrativosLang('es', 'en-US,en;q=0.9'), 'es');
  });

  it('falls back to the first supported Accept-Language tag, ignoring unsupported ones', () => {
    assert.equal(resolveAtrativosLang(undefined, 'fr-FR, en-US;q=0.8'), 'en');
    assert.equal(resolveAtrativosLang('xx', 'es-419'), 'es');
  });

  it('defaults to Portuguese when nothing usable is provided', () => {
    const cases: [string | null | undefined, string | null | undefined][] = [
      [null, null],
      ['fr', 'de-DE'],
      [undefined, ''],
    ];
    for (const [cookie, header] of cases) {
      assert.equal(resolveAtrativosLang(cookie, header), 'pt');
    }
  });
});

describe('interpolate', () => {
  it('replaces known placeholders and leaves unknown ones visible', () => {
    assert.equal(interpolate('{count} atrativos até {time}', { count: 3 }), '3 atrativos até {time}');
  });
});
