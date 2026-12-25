import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  parseStatement,
  payoutLabel,
  rulesText,
  type StatementLine,
} from '../src/lib/extrato-repasse';
import { monthToDateBRTRange } from '../src/lib/tz';

const line = (over: Partial<StatementLine>): StatementLine => ({
  order_ref: 'o', created_at: null, method: 'triovia_checkout', status: 'paid',
  gross_cents: 10000, mp_fee_cents: null, mp_fee_payer: 'triovia', platform_fee_bps: 250,
  platform_fee_cents: 250, net_cents: 9750, payout: null, ...over,
});

test('resposta inválida ou de pay-api antigo vira null, não extrato zerado', () => {
  assert.equal(parseStatement(null), null);
  assert.equal(parseStatement({ detail: 'order nao encontrada' }), null);
  assert.equal(parseStatement({ totals: {}, lines: [] }), null);
});

test('regra de taxa legível, vinda do pay-api', () => {
  assert.equal(
    rulesText({ external_bps: 0, mp_link_bps: 100, payout_term_bps: { '30': 100, '7': 250, '15': 175 } }),
    'Taxa TrioVia sobre o valor bruto: recebimento por fora 0%; conta Mercado Pago do atrativo 1%; ' +
      'checkout TrioVia com repasse em 7 dias 2,5%, 15 dias 1,75%, 30 dias 1%.',
  );
});

test('repasse usa data BRT', () => {
  const payout = { term_days: 7, paid_at: null, to_return_cents: 0 } as const;
  // 02:00 UTC do dia 11 ainda é dia 10 em Brasília
  const due_at = '2026-12-11T02:00:00+00:00';
  assert.equal(payoutLabel(line({ payout: { ...payout, state: 'overdue', due_at } })), 'vencido desde 10/12/2026');
  assert.equal(payoutLabel(line({ payout: { ...payout, state: 'scheduled', due_at } })), 'previsto para 10/12/2026');
  assert.equal(payoutLabel(line({ method: 'external' })), 'direto ao atrativo');
});

test('mês corrente em BRT não vira com o UTC', () => {
  assert.deepEqual(monthToDateBRTRange(new Date('2027-01-01T01:00:00Z')), [
    '2026-12-01 03:00:00.000Z',
    '2027-01-01 02:59:59.999Z',
  ]);
});
