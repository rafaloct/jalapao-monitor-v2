/** Fila honesta: sem push real, a página não promete avisar com ela fechada. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FILA_I18N, FILA_LANGS } from '../src/lib/fila-i18n';

describe('aviso da fila', () => {
  it('nenhum idioma diz que dá para sair da página', () => {
    for (const lang of FILA_LANGS) {
      const t = FILA_I18N[lang].notifyOn.toLowerCase();
      assert.doesNotMatch(t, /sair da página|leave this page|salir de la página/, lang);
      assert.match(t, /aberta|open|abierta/, lang);
    }
  });

  it('todo idioma tem os textos de falha de conexão', () => {
    for (const lang of FILA_LANGS) {
      for (const k of ['connectionErrorTitle', 'connectionErrorBody', 'retry', 'offlineSince', 'lookupPlacesError'] as const) {
        assert.ok(FILA_I18N[lang][k].length > 0, `${lang}.${k}`);
      }
      assert.match(FILA_I18N[lang].offlineSince, /\{time\}.*\{data\}/, lang);
    }
  });
});
