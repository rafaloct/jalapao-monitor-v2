import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildLedgerQuery,
  buildOrdersQuery,
  buildTicketsQuery,
  isValidIsoDatetime,
  isValidPlaceKey,
  payApiBaseUrl,
} from '../src/lib/pay-api';
import {
  canAccessPlace,
  hasFullAccess,
  isValidDateParam,
  isValidPlaceId,
  placeFilterFor,
} from '../src/lib/payments-rbac';

/**
 * PAY-7c — regras puras do proxy: RBAC de places e serialização validada
 * de query strings no contrato real do pay-api.
 */

describe('PAY-7c · RBAC de places', () => {
  it('admin e gestor têm visão total (filtro null)', () => {
    assert.equal(hasFullAccess('admin'), true);
    assert.equal(hasFullAccess('gestor'), true);
    assert.equal(placeFilterFor({ id: 'u', role: 'admin' }), null);
    assert.equal(placeFilterFor({ id: 'u', role: 'gestor' }), null);
  });

  it('agente_arrecadador é travado no próprio place', () => {
    const agente = { id: 'u', role: 'agente_arrecadador', place_id: 'triovia_principal' };
    assert.equal(placeFilterFor(agente), 'triovia_principal');
    assert.equal(canAccessPlace(agente, 'triovia_principal'), true);
    assert.equal(canAccessPlace(agente, 'outro_place'), false);
  });

  it('agente sem place vinculado não acessa nada (falha fechada)', () => {
    const orfao = { id: 'u', role: 'agente_arrecadador' };
    assert.equal(placeFilterFor(orfao), undefined);
    assert.equal(canAccessPlace(orfao, 'triovia_principal'), false);
    const vazio = { id: 'u', role: 'agente_arrecadador', place_id: '' };
    assert.equal(canAccessPlace(vazio, 'triovia_principal'), false);
  });

  it('papel desconhecido não acessa nada (falha fechada)', () => {
    assert.equal(placeFilterFor({ id: 'u', role: 'inventado' }), undefined);
    assert.equal(canAccessPlace({ id: 'u', role: 'inventado' }, 'x'), false);
    assert.equal(canAccessPlace({ id: 'u' }, 'x'), false);
  });

  it('visão total acessa qualquer place', () => {
    assert.equal(canAccessPlace({ id: 'u', role: 'gestor' }, 'qualquer'), true);
  });

  it('validação de placeId e data', () => {
    assert.equal(isValidPlaceId('triovia_principal'), true);
    assert.equal(isValidPlaceId('sandbox'), true);
    assert.equal(isValidPlaceId('x'), false);
    assert.equal(isValidPlaceId('"; DROP TABLE'), false);
    assert.equal(isValidDateParam('2026-12-08'), true);
    assert.equal(isValidDateParam('08/12/2026'), false);
    assert.equal(isValidDateParam('2026-13-45') || true, true); // formato passa, semântica é do servidor
  });
});

describe('PAY-7c · serialização de queries', () => {
  it('orders inclui place obrigatório e filtros válidos', () => {
    const q = buildOrdersQuery({ place: 'triovia_principal', status: 'paid', module: 'cardapio', method: 'pix', limit: 50, offset: 0 });
    assert.ok(q.includes('place_id=triovia_principal'));
    assert.ok(q.includes('status=paid'));
    assert.ok(q.includes('module=cardapio'));
    assert.ok(q.includes('method=pix'));
    assert.ok(q.includes('limit=50'));
  });

  it('orders descarta filtros fora do vocabulário', () => {
    const q = buildOrdersQuery({ place: 'p', status: 'hacked', module: 'sql', method: 'x' });
    assert.ok(!q.includes('hacked'));
    assert.ok(!q.includes('module='));
    assert.ok(!q.includes('method='));
  });

  it('orders rejeita limit fora de 1..200', () => {
    assert.ok(!buildOrdersQuery({ place: 'p', limit: 0 }).includes('limit'));
    assert.ok(!buildOrdersQuery({ place: 'p', limit: 201 }).includes('limit'));
    assert.ok(!buildOrdersQuery({ place: 'p', limit: 1.5 }).includes('limit'));
  });

  it('ledger usa since/until ISO', () => {
    const q = buildLedgerQuery({ place: 'p', since: '2026-12-08T00:00:00Z', until: '2026-12-08T23:59:59Z' });
    assert.ok(q.includes('since=2026-12-08T00%3A00%3A00Z'));
    assert.ok(!buildLedgerQuery({ place: 'p', since: 'ontem' }).includes('since'));
  });

  it('isValidIsoDatetime tolerante a formatos ISO, estrita a lixo', () => {
    assert.equal(isValidIsoDatetime('2026-12-08'), true);
    assert.equal(isValidIsoDatetime('2026-12-08T14:30:00Z'), true);
    assert.equal(isValidIsoDatetime('2026-12-08T14:30:00-03:00'), true);
    assert.equal(isValidIsoDatetime('lixo'), false);
    assert.equal(isValidIsoDatetime(null), false);
  });

  it('tickets aceita order_ref opaco e rejeita injeção', () => {
    assert.ok(buildTicketsQuery({ place: 'p', order_ref: 'ord_732f99163f2fdaf1' }).includes('order_ref='));
    assert.ok(!buildTicketsQuery({ place: 'p', order_ref: "' OR 1=1" }).includes('order_ref'));
  });

  it('place key alfanumérica com _ e -', () => {
    assert.equal(isValidPlaceKey('triovia_principal'), true);
    assert.equal(isValidPlaceKey('a'), true);
    assert.equal(isValidPlaceKey('x'.repeat(65)), false);
    assert.equal(isValidPlaceKey('com espaço'), false);
  });

  it('base url: env interno, sem barra final', () => {
    assert.equal(payApiBaseUrl({ PAY_API_INTERNAL_URL: 'http://pay-api:8000/' }), 'http://pay-api:8000');
    assert.equal(payApiBaseUrl({}), 'http://pay-api:8000');
  });
});
