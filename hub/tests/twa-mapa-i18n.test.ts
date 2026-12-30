/**
 * #268 (antes das capturas da ficha): i18n completo do mapa da TWA via
 * `hub/src/lib/fila-i18n.ts`, idioma inicial pelo navegador com padrão
 * pt-BR, aviso de conteúdo em português, textos de Poço Azul (Novo Acordo)
 * e Cachoeira dos Buritis (Ponte Alta) e nenhum jargão interno da matriz
 * viária para o turista.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  FILA_I18N,
  FILA_LANGS,
  TERRITORY_MAP_I18N,
  normalizeFilaLanguageTag,
  territoryMapLabels,
} from '../src/lib/fila-i18n';
import { ATRATIVOS_I18N, resolveAtrativosLang } from '../src/lib/atrativos-i18n';
import { municipioFor, placeCopyFor } from '../src/lib/public-attractions';
import media from '../src/data/place-media.json';

const MEDIA = media as Record<
  string,
  { nome?: string; subtitulo?: string | null; descricao?: string | null }
>;
const ID_POCO_AZUL = 'rlyi5axc5i5u9ds';
const ID_BURITIS = 'o4ogm29gi082dhg';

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

describe('#268 mapa da TWA — dicionário em fila-i18n', () => {
  const reference = flattenKeys(TERRITORY_MAP_I18N.pt);
  const referenceKeys = Object.keys(reference).sort();

  it('EN e ES têm exatamente as chaves do PT, sem texto vazio e com os mesmos placeholders', () => {
    for (const lang of FILA_LANGS) {
      const texts = flattenKeys(TERRITORY_MAP_I18N[lang]);
      assert.deepEqual(Object.keys(texts).sort(), referenceKeys, lang);
      for (const key of referenceKeys) {
        assert.notEqual(texts[key].trim(), '', `${lang}.${key}`);
        assert.deepEqual(placeholders(texts[key]), placeholders(reference[key]), `${lang}.${key}`);
      }
    }
  });

  it('PT reproduz os rótulos históricos do mapa (painel/TV não mudam)', () => {
    const pt = TERRITORY_MAP_I18N.pt;
    assert.equal(pt.title, 'Mapa do território');
    assert.equal(pt.legend, 'Legenda');
    assert.equal(pt.layers, 'Camadas');
    assert.equal(pt.tapToExplore, 'Toque para explorar o mapa');
    assert.equal(pt.situation.movimentado, 'Movimentado');
    assert.equal(pt.baseLight, 'Mapa claro');
  });

  it('EN e ES traduzem título, legenda, camadas e tooltip de situação', () => {
    assert.equal(TERRITORY_MAP_I18N.en.title, 'Territory map');
    assert.equal(TERRITORY_MAP_I18N.en.legend, 'Legend');
    assert.equal(TERRITORY_MAP_I18N.en.layers, 'Layers');
    assert.equal(TERRITORY_MAP_I18N.en.situation.livre, 'Available');
    assert.equal(TERRITORY_MAP_I18N.es.title, 'Mapa del territorio');
    assert.equal(TERRITORY_MAP_I18N.es.legend, 'Leyenda');
    assert.equal(TERRITORY_MAP_I18N.es.layers, 'Capas');
    assert.equal(TERRITORY_MAP_I18N.es.situation.lotado, 'Lleno');
    assert.equal(territoryMapLabels(undefined), TERRITORY_MAP_I18N.pt);
  });
});

describe('#268 idioma inicial pelo navegador, padrão pt-BR', () => {
  it('fila: pt/en/es pelo navegador; idioma não suportado ou ausente cai em pt', () => {
    assert.equal(normalizeFilaLanguageTag('pt-BR'), 'pt');
    assert.equal(normalizeFilaLanguageTag('en-US'), 'en');
    assert.equal(normalizeFilaLanguageTag('es-419'), 'es');
    assert.equal(normalizeFilaLanguageTag('fr-FR'), 'pt');
    assert.equal(normalizeFilaLanguageTag('de-DE'), 'pt');
    assert.equal(normalizeFilaLanguageTag(''), 'pt');
    assert.equal(normalizeFilaLanguageTag(null), 'pt');
    assert.equal(normalizeFilaLanguageTag(undefined), 'pt');
  });

  it('atrativos: Accept-Language do navegador; sem nada reconhecível, pt', () => {
    assert.equal(resolveAtrativosLang(null, 'en-US,en;q=0.9'), 'en');
    assert.equal(resolveAtrativosLang(null, 'es-ES'), 'es');
    assert.equal(resolveAtrativosLang(null, 'fr-FR'), 'pt');
    assert.equal(resolveAtrativosLang(null, null), 'pt');
  });
});

describe('#268 sem mensagem interna para o turista', () => {
  it('nenhum dicionário público carrega o jargão da matriz viária', () => {
    const tudo = JSON.stringify([FILA_I18N, ATRATIVOS_I18N, TERRITORY_MAP_I18N]);
    assert.doesNotMatch(
      tudo,
      /segment under review|road time unavailable|matriz viária em revisão|tempo pela estrada indisponível|tiempo por carretera no disponible/i,
    );
  });

  it('sem tempo confiável, o aviso é estrada de areia + confirmar com o condutor', () => {
    for (const lang of FILA_LANGS) {
      assert.match(FILA_I18N[lang].sandRoadWarn, /areia|sand|arena/i, lang);
      assert.match(ATRATIVOS_I18N[lang].detail.sandRoadWarn, /areia|sand|arena/i, lang);
    }
    assert.match(ATRATIVOS_I18N.pt.detail.sandRoadWarn, /confirme o caminho com o condutor/);
  });

  it('aviso de conteúdo em português existe em EN e ES', () => {
    assert.match(ATRATIVOS_I18N.en.detail.contentInPortuguese, /Content in Portuguese/);
    assert.match(ATRATIVOS_I18N.es.detail.contentInPortuguese, /Contenido en portugués/);
    assert.match(FILA_I18N.en.contentInPortuguese, /Content in Portuguese/);
    assert.match(FILA_I18N.es.contentInPortuguese, /Contenido en portugués/);
  });
});

describe('#268 textos — município certo', () => {
  it('Poço Azul é Novo Acordo, não Mateiros', () => {
    assert.equal(municipioFor(ID_POCO_AZUL), 'Novo Acordo');
    assert.match(MEDIA[ID_POCO_AZUL].subtitulo ?? '', /Novo Acordo/);
    assert.doesNotMatch(MEDIA[ID_POCO_AZUL].subtitulo ?? '', /Mateiros/);
    assert.equal(placeCopyFor(ID_POCO_AZUL)?.revisar, undefined);
  });

  it('Cachoeira dos Buritis é Ponte Alta do Tocantins, não Mateiros', () => {
    assert.equal(municipioFor(ID_BURITIS), 'Ponte Alta do Tocantins');
    assert.match(MEDIA[ID_BURITIS].subtitulo ?? '', /Ponte Alta do Tocantins/);
    assert.doesNotMatch(MEDIA[ID_BURITIS].subtitulo ?? '', /Mateiros/);
    assert.doesNotMatch(MEDIA[ID_BURITIS].descricao ?? '', /Mateiros/);
    assert.equal(placeCopyFor(ID_BURITIS)?.revisar, undefined);
  });
});
