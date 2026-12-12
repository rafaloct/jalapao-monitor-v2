import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { categoryLabel, groupItemsByCategory, summarizeOrderItems } from '../src/lib/pay-api';

describe('itens de pedido por categoria (PAY-9)', () => {
  const items = [
    { product: 'Meia estudante', category: 'meia', unit_cents: 2500, qty: 1, subtotal_cents: 2500 },
    { product: 'Inteira adulto', category: 'inteira', unit_cents: 5000, qty: 2, subtotal_cents: 10000 },
    { product: 'Criança', category: 'isento', unit_cents: 0, qty: 2, subtotal_cents: 0 },
    { product: 'Inteira idoso', category: 'inteira', unit_cents: 4000, qty: 1, subtotal_cents: 4000 },
  ];

  it('agrupa por categoria na ordem canônica', () => {
    assert.deepEqual(groupItemsByCategory(items), [
      { category: 'inteira', qty: 3, gross_cents: 14000 },
      { category: 'meia', qty: 1, gross_cents: 2500 },
      { category: 'isento', qty: 2, gross_cents: 0 },
    ]);
  });

  it('resume para a tabela', () => {
    assert.equal(summarizeOrderItems(items), 'Inteira 3× · Meia 1× · Isento 2×');
  });

  it('pedido antigo sem items não quebra', () => {
    assert.equal(summarizeOrderItems(undefined), '');
    assert.equal(summarizeOrderItems([]), '');
    assert.deepEqual(groupItemsByCategory(null), []);
  });

  it('subtotal ausente é recalculado; categoria desconhecida vai ao fim', () => {
    assert.deepEqual(
      groupItemsByCategory([
        { category: 'vip', qty: 1, unit_cents: 900 },
        { category: 'pacote', qty: 2, unit_cents: 1000 },
      ]),
      [
        { category: 'pacote', qty: 2, gross_cents: 2000 },
        { category: 'vip', qty: 1, gross_cents: 900 },
      ],
    );
    assert.equal(categoryLabel('vip'), 'vip');
    assert.equal(categoryLabel('meia'), 'Meia');
  });
});
