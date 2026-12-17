import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { resolveTvFocusHero } from '../src/lib/tv-metrics';

describe('Telão foco · selo principal alinhado à situação pública (#215)', () => {
  it('não exibe "Fluxo livre" quando a situação pública é sem_registro', () => {
    const hero = resolveTvFocusHero(
      { level: 'sem_registro' },
      { badge: 'Fluxo livre', action: 'Entrada liberada dentro da capacidade física' },
    );

    assert.equal(hero.badge, 'Sem registro recente');
    assert.equal(hero.tone, 'neutral');
    assert.equal(hero.directiveLabel, null);
    assert.ok(!hero.badge.includes('Fluxo livre'));
    assert.ok(!hero.headline.includes('Entrada liberada'));
  });

  it('não exibe "Fluxo livre" quando o atrativo está fechado', () => {
    const hero = resolveTvFocusHero(
      { level: 'fechado' },
      { badge: 'Fluxo livre', action: 'Entrada liberada dentro da capacidade física' },
    );

    assert.equal(hero.badge, 'Fechado agora');
    assert.equal(hero.tone, 'neutral');
    assert.equal(hero.directiveLabel, null);
  });

  it('mantém situação pública no selo e diretiva operacional rotulada separadamente quando há medição ativa', () => {
    const livre = resolveTvFocusHero(
      { level: 'livre' },
      { badge: 'Fluxo livre', action: 'Entrada liberada dentro da capacidade física' },
    );
    assert.equal(livre.badge, 'Livre');
    assert.equal(livre.tone, 'ok');
    assert.equal(livre.directiveLabel, 'Fluxo livre');
    assert.equal(livre.headline, 'Entrada liberada dentro da capacidade física');

    const mov = resolveTvFocusHero(
      { level: 'movimentado' },
      { badge: 'Controlar fluxo', action: 'Controlar entrada de novos grupos' },
    );
    assert.equal(mov.badge, 'Movimentado');
    assert.equal(mov.tone, 'warn');
    assert.equal(mov.directiveLabel, 'Controlar fluxo');

    const lot = resolveTvFocusHero(
      { level: 'lotado' },
      { badge: 'Lotado', action: 'Redirecionar para Fervedouro vizinho' },
    );
    assert.equal(lot.badge, 'Lotado');
    assert.equal(lot.tone, 'critical');
    assert.equal(lot.directiveLabel, 'Lotado');
  });
});
