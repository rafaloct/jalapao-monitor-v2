import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  evaluateClaim,
  isDuplicateSuspect,
  normalizeWhatsapp,
  payoutFeePercent,
  validateAutocadastro,
} from '../src/lib/autocadastro';

const base = {
  mode: 'create_new',
  placeName: 'Fervedouro Sintético',
  placeType: 'fervedouro',
  municipality: 'Mateiros',
  ownerName: 'Dona Sintética',
  whatsapp: '(63) 99999-0000',
  declaredRole: 'proprietario',
  declaresResponsibility: true,
};

test('autocadastro novo válido cai no checkout acumulado padrão 30d/1%', () => {
  const r = validateAutocadastro(base);
  assert.ok(r.ok);
  assert.equal(r.value.payoutMethod, 'triovia_checkout');
  assert.equal(r.value.payoutTermDays, 30);
  assert.equal(r.value.whatsapp, '5563999990000');
  assert.equal(payoutFeePercent(7), 2.5);
  assert.equal(payoutFeePercent(15), 1.75);
  assert.equal(payoutFeePercent(30), 1);
});

test('reivindicação exige place e declaração de responsabilidade', () => {
  assert.equal(validateAutocadastro({ ...base, mode: 'claim_existing' }).ok, false);
  assert.equal(validateAutocadastro({ ...base, declaresResponsibility: false }).ok, false);
  const ok = validateAutocadastro({ ...base, mode: 'claim_existing', placeId: 'place123' });
  assert.ok(ok.ok);
  assert.equal(ok.value.placeId, 'place123');
});

test('whatsapp inválido e tipo desconhecido são recusados', () => {
  assert.equal(normalizeWhatsapp('123'), null);
  assert.equal(validateAutocadastro({ ...base, whatsapp: 'abc' }).ok, false);
  assert.equal(validateAutocadastro({ ...base, placeType: 'shopping' }).ok, false);
});

test('duplicidade por nome normalizado marca suspeita sem bloquear', () => {
  assert.equal(isDuplicateSuspect('Fervedouro Bela Vista', ['bela vista']), true);
  assert.equal(isDuplicateSuspect('Cachoeira Sintética', ['Fervedouro Bela Vista']), false);
});

test('verificação mínima: nasce pending, nunca active; conta vinculada é barrada', () => {
  const d = evaluateClaim({
    emailVerified: false,
    alreadyLinkedToOtherPlace: false,
    duplicateSuspect: true,
    hasPendingClaim: false,
  });
  assert.ok(d.allowed);
  assert.equal(d.status, 'pending');
  assert.deepEqual(d.flags, ['email_unverified', 'duplicate_suspect']);
  assert.equal(
    evaluateClaim({
      emailVerified: true,
      alreadyLinkedToOtherPlace: true,
      duplicateSuspect: false,
      hasPendingClaim: false,
    }).allowed,
    false,
  );
});
