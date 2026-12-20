import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  candidateHashes,
  evaluateRedemption,
  generateActivationKey,
  hashActivationKey,
  keyPrefix,
  normalizeActivationKey,
  trialState,
  type ActivationKeyRecord,
  type ActivationRedemptionRecord,
} from '../src/lib/activation-key';

const NOW = new Date('2026-12-19T12:00:00Z');

function key(over: Partial<ActivationKeyRecord> = {}): ActivationKeyRecord {
  return {
    id: 'key1',
    key_hash: 'ab'.repeat(32),
    hash_alg: 'sha256',
    key_prefix: 'ABCD',
    label: 'Demo sintético',
    place_id: 'place-sintetico',
    plan: 'demo',
    status: 'active',
    max_devices: 2,
    trial_days: 14,
    expires_at: '2027-01-31T00:00:00Z',
    ...over,
  };
}

function redemption(over: Partial<ActivationRedemptionRecord> = {}): ActivationRedemptionRecord {
  return {
    id: 'red1',
    key_id: 'key1',
    user_id: 'user1',
    place_id: 'place-sintetico',
    device_label: 'celular-demo',
    status: 'active',
    redeemed_at: '2026-12-19T12:00:00Z',
    trial_expires_at: '2027-01-02T12:00:00Z',
    ...over,
  };
}

test('chave gerada tem formato JM-XXXX-XXXX-XXXX-XXXX e checksum válido', () => {
  const k = generateActivationKey();
  assert.match(k, /^JM-[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
  const compact = normalizeActivationKey(k);
  assert.ok(compact);
  assert.equal(compact.length, 16);
  assert.equal(keyPrefix(compact), compact.slice(0, 4));
});

test('normalização aceita minúsculas, espaços e confusões O/I/L', () => {
  const k = generateActivationKey(() => Buffer.alloc(15, 0));
  const compact = normalizeActivationKey(k)!;
  assert.equal(normalizeActivationKey(k.toLowerCase()), compact);
  assert.equal(normalizeActivationKey(` ${k.replace(/-/g, ' ')} `), compact);
  assert.equal(normalizeActivationKey(compact.replace(/0/g, 'O')), compact);
});

test('checksum errado ou formato inválido é rejeitado', () => {
  const compact = normalizeActivationKey(generateActivationKey())!;
  const flipped = compact.slice(0, 15) + (compact[15] === '0' ? '1' : '0');
  assert.equal(normalizeActivationKey(flipped), null);
  assert.equal(normalizeActivationKey('JM-XXXX'), null);
  assert.equal(normalizeActivationKey(''), null);
  assert.equal(normalizeActivationKey(null), null);
});

test('hash não contém a chave; pepper muda o hash e candidatos cobrem os dois', () => {
  const compact = normalizeActivationKey(generateActivationKey())!;
  const plain = hashActivationKey(compact, null);
  const peppered = hashActivationKey(compact, 'pepper-sintetico');
  assert.equal(plain.alg, 'sha256');
  assert.equal(peppered.alg, 'hmac-sha256');
  assert.notEqual(plain.hash, peppered.hash);
  assert.ok(!plain.hash.includes(compact));
  assert.deepEqual(candidateHashes(compact, 'pepper-sintetico'), [peppered.hash, plain.hash]);
  assert.deepEqual(candidateHashes(compact, null), [plain.hash]);
});

test('resgate válido expira no menor entre chave e trial_days', () => {
  const d = evaluateRedemption({
    key: key(),
    redemptions: [],
    userId: 'user1',
    deviceLabel: 'celular-demo',
    now: NOW,
  });
  assert.deepEqual(d, {
    allowed: true,
    idempotent: false,
    trialExpiresAt: '2027-01-02T12:00:00.000Z',
  });
  const curta = evaluateRedemption({
    key: key({ expires_at: '2026-12-25T00:00:00Z' }),
    redemptions: [],
    userId: 'user1',
    deviceLabel: 'celular-demo',
    now: NOW,
  });
  assert.equal(curta.allowed && curta.trialExpiresAt, '2026-12-25T00:00:00.000Z');
});

test('revogada, expirada e inexistente são negadas', () => {
  const base = { redemptions: [], userId: 'u', deviceLabel: 'd', now: NOW };
  assert.deepEqual(evaluateRedemption({ ...base, key: null }), {
    allowed: false,
    reason: 'not_found',
  });
  assert.deepEqual(evaluateRedemption({ ...base, key: key({ status: 'revoked' }) }), {
    allowed: false,
    reason: 'revoked',
  });
  assert.deepEqual(
    evaluateRedemption({ ...base, key: key({ expires_at: '2026-12-19T12:00:00Z' }) }),
    { allowed: false, reason: 'expired' },
  );
});

test('limite de aparelhos e idempotência do mesmo aparelho', () => {
  const reds = [redemption(), redemption({ id: 'red2', user_id: 'user2', device_label: 'tablet' })];
  assert.deepEqual(
    evaluateRedemption({
      key: key(),
      redemptions: reds,
      userId: 'user3',
      deviceLabel: 'outro',
      now: NOW,
    }),
    { allowed: false, reason: 'device_limit' },
  );
  const again = evaluateRedemption({
    key: key(),
    redemptions: reds,
    userId: 'user1',
    deviceLabel: 'celular-demo',
    now: NOW,
  });
  assert.deepEqual(again, {
    allowed: true,
    idempotent: true,
    trialExpiresAt: '2027-01-02T12:00:00Z',
  });
});

test('conta vinculada a outro place não é capturada pela chave', () => {
  assert.deepEqual(
    evaluateRedemption({
      key: key(),
      redemptions: [],
      userId: 'user1',
      userPlaceId: 'outro-place',
      deviceLabel: 'd',
      now: NOW,
    }),
    { allowed: false, reason: 'place_mismatch' },
  );
});

test('trialState reflete ativo/expirado/revogado', () => {
  assert.equal(trialState(redemption(), NOW), 'active');
  assert.equal(
    trialState(redemption({ trial_expires_at: '2026-12-01T00:00:00Z' }), NOW),
    'expired',
  );
  assert.equal(trialState(redemption({ status: 'revoked' }), NOW), 'revoked');
});
