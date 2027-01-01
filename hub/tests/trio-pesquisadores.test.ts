import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TRIO_PESQUISADORES, TRIO_SECTION_I18N } from '../src/lib/trio-pesquisadores';

describe('Trio de pesquisadores · dados Lattes verificados e i18n', () => {
  it('contém exatamente Juliana, Rafael e Cleiton com links oficiais do Lattes', () => {
    assert.equal(TRIO_PESQUISADORES.length, 3);
    assert.deepEqual(
      TRIO_PESQUISADORES.map((p) => p.id),
      ['juliana', 'rafael', 'cleiton'],
    );
    for (const p of TRIO_PESQUISADORES) {
      assert.match(p.lattesUrl, /^https:\/\/lattes\.cnpq\.br\/\d{16}$/);
      assert.ok(p.iniciais.length === 2);
      for (const lang of ['pt', 'en', 'es'] as const) {
        assert.ok(p.resumo[lang].trim().length > 0);
        assert.equal(p.resumo[lang].includes('['), false);
      }
    }
  });

  it('usa somente os dados autorizados sem instituições, cargos ou títulos extras', () => {
    const juliana = TRIO_PESQUISADORES.find((p) => p.id === 'juliana')!;
    const rafael = TRIO_PESQUISADORES.find((p) => p.id === 'rafael')!;
    const cleiton = TRIO_PESQUISADORES.find((p) => p.id === 'cleiton')!;

    assert.equal(
      juliana.resumo.pt,
      'Economista pela UFV; mestra pela UFT; doutora pelo IPPUR/UFRJ; professora adjunta; vice-coordenadora do NERUDS.',
    );
    assert.equal(rafael.resumo.pt, 'Graduando em Administração.');
    assert.equal(cleiton.resumo.pt, 'Doutor em Desenvolvimento Regional.');

    const allText = TRIO_PESQUISADORES.flatMap((p) => Object.values(p.resumo)).join(' ');
    for (const forbidden of ['IPEA', 'DIRUR', 'Santiago de Compostela', 'Associado', 'PGDR', 'GESPOL']) {
      assert.equal(allText.includes(forbidden), false, `não deve conter termo não listado: ${forbidden}`);
    }
  });

  it('possui traduções completas em PT, EN e ES sem colchetes', () => {
    for (const lang of ['pt', 'en', 'es'] as const) {
      const s = TRIO_SECTION_I18N[lang];
      for (const value of Object.values(s)) {
        assert.ok(value.trim().length > 0);
        assert.equal(value.includes('['), false);
      }
    }
  });
});
