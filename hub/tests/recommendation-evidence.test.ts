import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feasibleSet, applyFeedback, llmPhraseAllowed, counterfactualNights } from '../src/lib/recommendation-evidence';
const p = { maxTravelMin: 60, needsAccessible: true, maxPriceBrl: 100, interests: { cultura: 0.5 } };
const cs = [
  { id: 'a', open: true, quotaRatio: 0.5, travelMin: 30, accessible: true, priceBrl: 50, tags: ['cultura'] },
  { id: 'lotado', open: true, quotaRatio: 0.95, travelMin: 10, accessible: true, priceBrl: 10, tags: ['cultura'] },
  { id: 'inacessivel', open: true, quotaRatio: 0.1, travelMin: 10, accessible: false, priceBrl: 10, tags: [] },
];
test('regra define viável; LLM não cita fora dele', () => {
  const f = feasibleSet(cs, p);
  assert.deepEqual(f.map(x => x.id), ['a']);
  assert.equal(llmPhraseAllowed(['a'], f), true);
  assert.equal(llmPhraseAllowed(['lotado'], f), false);
});
test('feedback refina perfil progressivo', () => {
  assert.equal(applyFeedback(p, cs[0], 'accept').interests.cultura, 0.75);
  assert.equal(applyFeedback(p, cs[0], 'reject').interests.cultura, 0.25);
});
test('contrafactual em noites com benchmark', () => {
  const r = counterfactualNights([
    { nights: 4, mainPurposeCulture: true, culture: 'none', benchmark: 'none' },
    { nights: 2, mainPurposeCulture: false, culture: 'fewer', cultureFewerNights: 1, benchmark: 'same' },
  ]);
  assert.equal(r.totalNights, 6); assert.equal(r.statedCultureDependentNights, 5);
  assert.equal(r.benchmarkDependentNights, 4); assert.deepEqual(r.defensibleRange, [4, 5]);
});
