import assert from 'node:assert/strict';
import { test } from 'node:test';

import { corsHeadersFor } from '../src/lib/operator-cors';
import {
  matchOperatorRoute,
  operatorPlaceScope,
  placeInScope,
} from '../src/lib/payments-operator';

test('allowlist: rotas do operador web casam, resto não existe', () => {
  assert.equal(matchOperatorRoute('POST', ['orders'])?.kind, 'create_order');
  assert.equal(matchOperatorRoute('GET', ['orders'])?.kind, 'list_orders');
  assert.equal(matchOperatorRoute('GET', ['orders', 'ord_123'])?.kind, 'get_order');
  assert.equal(
    matchOperatorRoute('POST', ['orders', 'ord_123', 'confirm-external'])?.kind,
    'confirm_external',
  );
  assert.equal(matchOperatorRoute('POST', ['tickets', 'issue'])?.kind, 'issue_ticket');
  assert.equal(matchOperatorRoute('POST', ['tickets', 'verify'])?.kind, 'verify_ticket');
  assert.equal(
    matchOperatorRoute('GET', ['tickets', 'places', 'fervedouro_x', 'pubkey'])?.kind,
    'place_pubkey',
  );
  // Fora da allowlist: ledger, oauth, payout, delete — nunca pelo operador.
  assert.equal(matchOperatorRoute('GET', ['orders', 'ledger']), null);
  assert.equal(matchOperatorRoute('GET', ['orders', 'statement']), null);
  assert.equal(matchOperatorRoute('POST', ['oauth', 'start']), null);
  assert.equal(matchOperatorRoute('DELETE', ['orders', 'ord_123']), null);
  assert.equal(matchOperatorRoute('POST', ['orders', '..', 'confirm-external']), null);
});

test('escopo: papel vinculado só o próprio place, desconhecido nada', () => {
  assert.equal(operatorPlaceScope({ id: '1', role: 'gestor' }), null);
  assert.equal(operatorPlaceScope({ id: '1', role: 'admin' }), null);
  assert.equal(
    operatorPlaceScope({ id: '1', role: 'operador', place_id: 'fervedouro_x' }),
    'fervedouro_x',
  );
  assert.equal(
    operatorPlaceScope({ id: '1', role: 'gerente', place_id: 'fervedouro_x' }),
    'fervedouro_x',
  );
  assert.equal(operatorPlaceScope({ id: '1', role: 'operador' }), undefined);
  assert.equal(
    operatorPlaceScope({ id: '1', role: 'turista', place_id: 'fervedouro_x' }),
    undefined,
  );
  assert.equal(placeInScope('fervedouro_x', 'fervedouro_x'), true);
  assert.equal(placeInScope('fervedouro_x', 'outro_place'), false);
  assert.equal(placeInScope(null, 'qualquer'), true);
  assert.equal(placeInScope(undefined, 'fervedouro_x'), false);
});

test('CORS: só origens da allowlist recebem header', () => {
  const ok = corsHeadersFor('https://triovia.org', {});
  assert.equal(ok['Access-Control-Allow-Origin'], 'https://triovia.org');
  assert.match(ok['Access-Control-Allow-Headers'], /Authorization/);
  assert.deepEqual(corsHeadersFor('https://evil.example', {}), {});
  assert.deepEqual(corsHeadersFor(null, {}), {});
  const custom = corsHeadersFor('https://app.triovia.org', {
    OPERATOR_WEB_ORIGINS: 'https://app.triovia.org/',
  });
  assert.equal(custom['Access-Control-Allow-Origin'], 'https://app.triovia.org');
});
