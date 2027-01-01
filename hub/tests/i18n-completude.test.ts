/**
 * Prova de completude PT = EN = ES: toda chave de todo dicionário existe nos
 * três idiomas, sem texto vazio e com os mesmos marcadores; todo conteúdo
 * editorial publicado tem tradução. Falha no CI quando algo novo entra só em
 * português.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { ATRATIVOS_I18N, ATRATIVOS_LANGS, OG_LOCALE } from '../src/lib/atrativos-i18n';
import { BAIXAR_I18N } from '../src/lib/baixar-i18n';
import { PROJECT_CREDIT } from '../src/lib/brand';
import { CPTEC_CONDITIONS, INMET_EVENTS, INMET_SEVERITY } from '../src/lib/clima-i18n';
import { CONTRIB_I18N } from '../src/lib/contrib/i18n';
import { FILA_I18N, TERRITORY_MAP_I18N, clusterRegionLabel } from '../src/lib/fila-i18n';
import { JALAPAO_CLUSTERS } from '../src/lib/jalapao-clusters';
import { LEGAL_I18N } from '../src/lib/legal-i18n';
import { fontesPublicas } from '../src/lib/mapa-fontes';
import { PARTICIPAR_I18N } from '../src/lib/participar-i18n';
import { PORTAL_PROFILES } from '../src/lib/portal';
import { SITE_I18N } from '../src/lib/site-i18n';
import { TRIO_SECTION_I18N } from '../src/lib/trio-pesquisadores';
import { directiveText, TV_I18N } from '../src/lib/tv-i18n';
import { localizedCopy, localizedDescription } from '../src/lib/place-content';
import { placeSubtitle } from '../src/lib/place-media';
import { getOperationalDirective } from '../src/lib/places-service';
import type { PlaceWithStats } from '../src/lib/types';
import copy from '../src/data/place-copy.json';
import copyI18n from '../src/data/place-copy-i18n.json';
import media from '../src/data/place-media.json';

const HUB_ROOT = path.resolve(__dirname, '../../..');

type Dict = Record<'pt' | 'en' | 'es', unknown>;
const byLang = (table: Record<string, Record<string, string>>): Dict =>
  Object.fromEntries(
    ATRATIVOS_LANGS.map((l) => [l, Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v[l]]))]),
  ) as Dict;

const DICTIONARIES: Record<string, Dict> = {
  ATRATIVOS_I18N,
  BAIXAR_I18N,
  CONTRIB_I18N,
  CPTEC_CONDITIONS: byLang(CPTEC_CONDITIONS),
  FILA_I18N,
  INMET_EVENTS: byLang(INMET_EVENTS),
  INMET_SEVERITY: byLang(INMET_SEVERITY),
  LEGAL_I18N,
  OG_LOCALE,
  PARTICIPAR_I18N,
  PROJECT_CREDIT,
  SITE_I18N,
  TERRITORY_MAP_I18N,
  TRIO_SECTION_I18N,
  TV_I18N,
};

function flatten(value: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof value === 'string') out[prefix] = value;
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else throw new Error(`valor inesperado em ${prefix}: ${String(value)}`);
  return out;
}

const marks = (text: string, re: RegExp) => (text.match(re) ?? []).sort();

describe('dicionários: paridade estrita PT = EN = ES', () => {
  for (const [name, dict] of Object.entries(DICTIONARIES)) {
    const pt = flatten(dict.pt);
    for (const lang of ['en', 'es'] as const) {
      it(`${name}.${lang}: mesmas chaves, nenhum vazio, mesmos marcadores`, () => {
        const other = flatten(dict[lang]);
        assert.deepEqual(Object.keys(other).sort(), Object.keys(pt).sort());
        for (const key of Object.keys(pt)) {
          assert.notEqual(pt[key].trim(), '', `pt.${key}`);
          assert.notEqual(other[key].trim(), '', `${lang}.${key}`);
          assert.deepEqual(marks(other[key], /\{\w+\}/g), marks(pt[key], /\{\w+\}/g), `${lang}.${key}: {campos}`);
          assert.equal(marks(other[key], /\]\(/g).length, marks(pt[key], /\]\(/g).length, `${lang}.${key}: links`);
        }
      });

      it(`${name}.${lang}: nenhuma frase copiada do português`, () => {
        const other = flatten(dict[lang]);
        // Frase = 4+ palavras; abaixo disso, igualdade é comum entre PT e ES.
        const same = Object.keys(pt).filter(
          (k) => pt[k] === other[k] && pt[k].split(/\s+/).length >= 4 && !ALLOWED_SAME.has(pt[k]),
        );
        assert.deepEqual(same.map((k) => `${k}: ${pt[k]}`), []);
      });
    }
  }

  it('todo dicionário *_I18N do repositório está nesta prova', () => {
    const dir = path.join(HUB_ROOT, 'src/lib');
    const names = readdirSync(dir, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) =>
        Array.from(readFileSync(path.join(dir, f), 'utf8').matchAll(/export const (\w+_I18N)\b/g), (m) => m[1]),
      );
    assert.ok(names.length >= 9);
    assert.deepEqual(names.filter((n) => !(n in DICTIONARIES)), []);
  });
});

/** Frases legitimamente iguais: nome próprio, fórmula ou idêntica em espanhol. */
const ALLOWED_SAME = new Set<string>([
  'Piloto Jalapão Monitor 2027',
  'Corredor de fervedouros de Mateiros',
  ', CC BY-SA 4.0, recortada',
  'Por tipo de lugar',
]);

describe('conteúdo editorial: todo lugar tem EN e ES', () => {
  const COPY = copy as Record<string, { experiencias: string[] }>;
  const MEDIA = media as Record<string, { subtitulo?: string | null; descricao?: string | null }>;

  it('ficha (place-copy): mesmos lugares e mesma quantidade de experiências', () => {
    assert.deepEqual(Object.keys(copyI18n).sort(), Object.keys(COPY).sort());
    for (const id of Object.keys(COPY)) {
      for (const lang of ['en', 'es'] as const) {
        const c = localizedCopy(id, lang);
        assert.ok(c, `${id}.${lang}`);
        for (const [k, v] of Object.entries(flatten(c))) assert.notEqual(v.trim(), '', `${id}.${lang}.${k}`);
        assert.equal(c.experiencias.length, COPY[id].experiencias.length, `${id}.${lang}`);
        assert.notEqual(c.proposta_valor, localizedCopy(id, 'pt')?.proposta_valor, `${id}.${lang}`);
      }
    }
  });

  it('subtítulo sempre; descrição sempre que a página não tem ficha', () => {
    for (const [id, m] of Object.entries(MEDIA)) {
      for (const lang of ['en', 'es'] as const) {
        if (m.subtitulo) assert.ok(placeSubtitle(id, lang)?.trim(), `subtítulo ${id}.${lang}`);
        if (m.descricao && !COPY[id]) assert.ok(localizedDescription(id, lang)?.trim(), `descrição ${id}.${lang}`);
      }
    }
  });
});

describe('códigos exibidos têm texto nos três idiomas', () => {
  it('corredores, fontes públicas do mapa e perfis do portal', () => {
    for (const lang of ATRATIVOS_LANGS) {
      for (const c of JALAPAO_CLUSTERS) assert.ok(clusterRegionLabel(FILA_I18N[lang], c.cluster_id), c.cluster_id);
      const sources: Record<string, unknown> = TERRITORY_MAP_I18N[lang].publicSources;
      for (const f of fontesPublicas()) assert.ok(sources[f.id], `${lang}: fonte ${f.id}`);
      for (const p of PORTAL_PROFILES) {
        assert.equal(SITE_I18N[lang].portal.profiles[p.id].secondary.length, p.secondary.length, `${lang}.${p.id}`);
      }
    }
    for (const c of JALAPAO_CLUSTERS) assert.equal(clusterRegionLabel(FILA_I18N.pt, c.cluster_id), c.label);
  });

  it('modelos de aviso do app de campo (lib/models/place_offer.dart)', () => {
    const dart = readFileSync(path.join(HUB_ROOT, '../lib/models/place_offer.dart'), 'utf8');
    const templates = Object.fromEntries(
      Array.from(dart.matchAll(/ref: '(\w+)',\s*category: '\w+',\s*title: '([^']+)'/g), (m) => [m[1], m[2]]),
    );
    assert.ok(Object.keys(templates).length >= 7);
    assert.deepEqual(ATRATIVOS_I18N.pt.offers.templates, templates);
  });

  it('diretiva do telão em PT é a mesma do painel', () => {
    const place = (extra: Partial<PlaceWithStats>) =>
      ({
        id: 'a',
        name: 'Fervedouro A',
        type: 'fervedouro',
        status: 'active',
        capacity_total: 10,
        currentOccupancy: 0,
        occupancyRatio: 0,
        dailyQuotaRatio: null,
        ...extra,
      }) as PlaceWithStats;
    for (const p of [
      place({}),
      place({ capacity_total: 0, occupancyRatio: null }),
      place({ occupancyRatio: 0.8 }),
      place({ occupancyRatio: 0.8, type: 'cachoeira' }),
      place({ occupancyRatio: 1 }),
      place({ dailyQuotaRatio: 0.9 }),
      place({ dailyQuotaRatio: 1 }),
    ]) {
      const d = getOperationalDirective(p, [p]);
      assert.deepEqual(directiveText(d, 'pt'), { badge: d.badge, action: d.action });
      assert.notEqual(directiveText(d, 'en').action, d.action);
    }
  });
});
