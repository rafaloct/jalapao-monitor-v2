import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isTodayBRT, offlineDataLabel } from '../src/lib/tz';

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

describe('tz.ts — virada do dia em Brasília', () => {
  const hoje = (dado: string, agora: string) => isTodayBRT(new Date(dado), new Date(agora));
  it('meia-noite BRT separa os dias; meia-noite UTC não', () => {
    // 23:54 de 01/01 lido à 00:04 de 02/01, em Brasília: dez minutos, outro dia.
    assert.equal(hoje('2027-01-02T02:54:00Z', '2027-01-02T03:04:00Z'), false);
    // 20:55 e 21:05 em Brasília: a data UTC muda, o dia não.
    assert.equal(hoje('2027-01-01T23:55:00Z', '2027-01-02T00:05:00Z'), true);
    assert.equal(hoje('2027-01-02T03:00:00Z', '2027-01-03T02:59:59Z'), true);
    assert.equal(hoje('2027-01-02T02:59:59Z', '2027-01-02T03:00:00Z'), false);
  });
});
