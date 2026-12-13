import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFocusQuery,
  isActivationKey,
  placeIdForSlug,
  rememberFocusedPlace,
  takeLastFocusedPlace,
} from '../src/lib/tv-focus';

describe('telão: foco direto no atrativo', () => {
  it('entrar no foco grava place e preserva filtros e cenas', () => {
    const q = buildFocusQuery(new URLSearchParams('tipos=fervedouro&ritmo=12'), 'abc123');
    const p = new URLSearchParams(q);
    assert.equal(p.get('place'), 'abc123');
    assert.equal(p.get('tipos'), 'fervedouro');
    assert.equal(p.get('ritmo'), '12');
  });

  it('"Ver território inteiro" remove só o place', () => {
    const q = buildFocusQuery(new URLSearchParams('place=abc123&layout=quadro'), null);
    assert.equal(q, 'layout=quadro');
    assert.equal(buildFocusQuery(new URLSearchParams('place=x'), null), '');
  });

  it('clique no mapa entrega slug; o foco usa o id do atrativo', () => {
    const markers = [
      { placeId: 'gc8g1v2cvo6kj82', slug: 'fervedouro-da-ceica' },
      { placeId: 'szmnj01fymt9rxn', slug: 'cachoeira-da-velha' },
    ];
    assert.equal(placeIdForSlug(markers, 'cachoeira-da-velha'), 'szmnj01fymt9rxn');
    assert.equal(placeIdForSlug(markers, 'nao-existe'), null);
  });

  it('o retorno devolve o foco ao atrativo de origem uma única vez', () => {
    rememberFocusedPlace('abc');
    rememberFocusedPlace(null);
    assert.equal(takeLastFocusedPlace(), 'abc');
    assert.equal(takeLastFocusedPlace(), null);
  });

  it('Enter e espaço ativam; setas não', () => {
    assert.ok(isActivationKey('Enter'));
    assert.ok(isActivationKey(' '));
    assert.ok(!isActivationKey('ArrowDown'));
  });
});
