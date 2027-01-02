import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { offlineDataLabel } from '../src/lib/tz';

describe('tz.ts — selo de dado sem conexão (#268)', () => {
  it('hora da última atualização em BRT, não em UTC', () => {
    // 17:32 UTC = 14:32 em Brasília.
    assert.equal(
      offlineDataLabel('2026-12-19T17:32:00.000Z'),
      'dados de 14:32 (sem conexão)',
    );
    assert.equal(
      offlineDataLabel(new Date('2026-12-19T03:05:00.000Z')),
      'dados de 00:05 (sem conexão)',
    );
  });

  it('dado de outro dia leva o dia junto', () => {
    assert.equal(
      offlineDataLabel('2026-12-19T17:32:00.000Z', 'dados de {date} às {time} (sem conexão)', '19/12'),
      'dados de 19/12 às 14:32 (sem conexão)',
    );
  });

  it('sem hora válida não inventa selo', () => {
    assert.equal(offlineDataLabel(null), null);
    assert.equal(offlineDataLabel(undefined), null);
    assert.equal(offlineDataLabel(''), null);
    assert.equal(offlineDataLabel('não é data'), null);
    assert.equal(offlineDataLabel(new Date(NaN)), null);
  });
});
