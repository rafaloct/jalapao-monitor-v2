import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  getPublicIdSalt,
  hmacSha256Hex,
  isLowCapacityAttraction,
  publicGroupId,
  publicRecordId,
  publicTimeBucketBRT,
  toPublicGroupCode,
  PUBLIC_LOW_CAPACITY_MAX_PAX,
  PUBLIC_TIME_BUCKET_MIN,
} from '../src/lib/ephemeral-code';
import { parsePbDate } from '../src/lib/places-service';

/**
 * Vetores de paridade PRIV-01 — os MESMOS valores esperados estão no teste
 * Dart `test/models/ephemeral_group_code_test.dart`. Mudar aqui exige mudar
 * lá (paridade Dart + Node é critério de aceite).
 */
const PARITY_SALT = 'jalapao-test-salt-2026-11-26';
const PARITY_SEED = 'grp_ab12cd34ef56gh';
const EXPECTED_HMAC_GOLDEN =
  'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8';
const EXPECTED_PUBLIC_ID = 'P-62dac1c83f';

describe('PRIV-01 · HMAC-SHA256 e identificadores públicos com salt diário', () => {
  it('hmacSha256Hex confere com vetor público conhecido e com node:crypto', () => {
    assert.equal(
      hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog'),
      EXPECTED_HMAC_GOLDEN,
    );

    // Conferência direta contra a implementação nativa do Node em casos variados
    for (const [key, msg] of [
      ['jalapao', ''],
      ['saltdodia', 'abc123def456ghi'],
      ['k'.repeat(100), 'mensagem com chave maior que o bloco'],
      ['s', 'utf8 — São Félix ✓'],
    ] as const) {
      const expected = createHmac('sha256', key).update(msg).digest('hex');
      assert.equal(hmacSha256Hex(key, msg), expected, `paridade node:crypto para msg="${msg}"`);
    }
  });

  it('publicGroupId gera P-xxxxxxxxxx com paridade Dart+Node (vetor fixo)', () => {
    const id = publicGroupId(PARITY_SEED, PARITY_SALT);
    assert.match(id, /^P-[0-9a-f]{10}$/);
    assert.equal(id, EXPECTED_PUBLIC_ID);

    // Outros seeds → ids distintos; nunca expõe o seed
    const other = publicGroupId('outro-seed', PARITY_SALT);
    assert.notEqual(other, id);
    assert.equal(id.includes(PARITY_SEED), false);
  });

  it('salt diário: estável dentro do dia e rotaciona na virada BRT', () => {
    const day1 = '2026-11-25';
    const day2 = '2026-11-26';
    const s1a = getPublicIdSalt(day1);
    const s1b = getPublicIdSalt(day1);
    const s2 = getPublicIdSalt(day2);
    assert.equal(s1a, s1b, 'salt deve ser estável dentro do mesmo dia');
    assert.notEqual(s1a, s2, 'salt deve rotacionar a cada dia BRT');
    assert.match(s1a, /^[0-9a-f]{32}$/);

    // Mesma seed + salts diferentes → identificadores diferentes (sem vínculo entre dias)
    assert.notEqual(
      publicGroupId(PARITY_SEED, s1a),
      publicGroupId(PARITY_SEED, s2),
    );
  });

  it('toPublicGroupCode preserva G-###/G-L###/P-... e mascara rótulos livres via HMAC', () => {
    assert.equal(toPublicGroupCode('G-014'), 'G-014');
    assert.equal(toPublicGroupCode('g-l042'), 'G-L042');
    assert.equal(toPublicGroupCode('P-f0ae6dffc2'), 'P-f0ae6dffc2');

    const masked = toPublicGroupCode('Família Veredas', 'visit1234567890', {
      salt: PARITY_SALT,
    });
    assert.equal(masked, publicGroupId('visit1234567890', PARITY_SALT));
    assert.match(masked ?? '', /^P-[0-9a-f]{10}$/);
    assert.equal(masked?.includes('Veredas'), false);

    assert.equal(toPublicGroupCode(null, null), null);
    assert.equal(toPublicGroupCode(''), null);
  });

  it('publicRecordId resolve o salt do dia automaticamente', () => {
    const id = publicRecordId('rec-xyz', PARITY_SALT);
    assert.equal(id, publicGroupId('rec-xyz', PARITY_SALT));
    assert.match(publicRecordId('rec-xyz'), /^P-[0-9a-f]{10}$/);
  });
});

describe('PRIV-01 · agregação temporal pública (k-anonymity, baixa capacidade)', () => {
  it('isLowCapacityAttraction respeita o limite de baixa capacidade', () => {
    assert.equal(PUBLIC_LOW_CAPACITY_MAX_PAX, 15);
    assert.equal(PUBLIC_TIME_BUCKET_MIN, 30);
    assert.equal(isLowCapacityAttraction(10), true);
    assert.equal(isLowCapacityAttraction(15), true);
    assert.equal(isLowCapacityAttraction(16), false);
    assert.equal(isLowCapacityAttraction(100), false);
    assert.equal(isLowCapacityAttraction(0), false);
    assert.equal(isLowCapacityAttraction(null), false);
    assert.equal(isLowCapacityAttraction(undefined), false);
  });

  it('publicTimeBucketBRT agrega em janelas de 30 min sem expor horário exato', () => {
    // 14:23 BRT = 17:23 UTC → janela 14:00–14:30
    assert.equal(
      publicTimeBucketBRT(parsePbDate('2026-11-26 17:23:00.000Z')),
      '14:00–14:30',
    );
    // 14:30 BRT exato → início da próxima janela
    assert.equal(
      publicTimeBucketBRT(parsePbDate('2026-11-26 17:30:00.000Z')),
      '14:30–15:00',
    );
    // virada de hora: 15:59 BRT → 15:30–16:00
    assert.equal(
      publicTimeBucketBRT(parsePbDate('2026-11-26 18:59:59.000Z')),
      '15:30–16:00',
    );
    // janela customizada de 60 min
    assert.equal(
      publicTimeBucketBRT(parsePbDate('2026-11-26 17:23:00.000Z'), 60),
      '14:00–15:00',
    );
    // datas inválidas nunca lançam
    assert.equal(publicTimeBucketBRT(null), '—');
    assert.equal(publicTimeBucketBRT(parsePbDate(null)), '—');
  });
});
