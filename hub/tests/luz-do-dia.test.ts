import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LUZ_FASES,
  fmtDuracao,
  fmtMinutos,
  horarioDoSol,
  luzAgora,
  momentosDeLuz,
} from '../src/lib/luz-do-dia';
import { hhmmToBRT } from '../src/lib/tz';
import type { AttractionCard } from '../src/lib/public-attractions';

const em = (data: string, hora: string) => luzAgora(hhmmToBRT(data, hora));
const card = (id: string) => ({ id, title: id }) as unknown as AttractionCard;
const IDS = ['rs09rjb3k1ftpb7', '5kmy7ikf5sl8id3', 'dn4cdnff5xm60mw', '8ueo8cvlgayz5x4', 'umy9luqg6s4ujid'];

describe('horário do sol em Mateiros', () => {
  // Referência independente: biblioteca astral 3.x (Python), mesmas coordenadas.
  const REFERENCIA: [string, number, number, number][] = [
    ['2027-01-01', 5 * 60 + 47.4, 12 * 60 + 8.9, 18 * 60 + 30.9],
    ['2027-03-20', 6 * 60 + 9.9, 12 * 60 + 13.3, 18 * 60 + 16.3],
    ['2027-06-21', 6 * 60 + 22.4, 12 * 60 + 7.3, 17 * 60 + 52.5],
    ['2027-09-23', 5 * 60 + 54.9, 11 * 60 + 58.3, 18 * 60 + 1.4],
    ['2027-11-02', 5 * 60 + 34.7, 11 * 60 + 49.2, 18 * 60 + 3.9],
  ];
  for (const [data, nascer, maisAlto, por] of REFERENCIA) {
    it(`${data} bate com a referência em até 2 minutos`, () => {
      const sol = horarioDoSol(data);
      assert.ok(Math.abs(sol.nascer - nascer) <= 2, `nascer ${fmtMinutos(sol.nascer)}`);
      assert.ok(Math.abs(sol.maisAlto - maisAlto) <= 2, `mais alto ${fmtMinutos(sol.maisAlto)}`);
      assert.ok(Math.abs(sol.por - por) <= 2, `pôr ${fmtMinutos(sol.por)}`);
    });
  }
});

describe('luz de agora', () => {
  it('percorre as fases do dia na ordem, em horário de Brasília', () => {
    const fases = ['06:00', '09:00', '12:00', '16:00', '18:20'].map((h) => em('2027-01-01', h).fase);
    assert.deepEqual(fases, [...LUZ_FASES]);
  });

  it('de dia conta o que falta para o pôr do sol e posiciona o sol', () => {
    const luz = em('2027-01-01', '12:09');
    assert.equal(luz.proximo.evento, 'por');
    assert.ok(Math.abs(luz.posicao! - 0.5) < 0.01);
  });

  it('à noite não destaca lugar e aponta o próximo nascer, inclusive na virada do ano', () => {
    for (const luz of [em('2026-12-31', '23:30'), em('2027-01-01', '02:00')]) {
      assert.equal(luz.fase, null);
      assert.equal(luz.posicao, null);
      assert.deepEqual(luz.proximo.evento === 'nascer' && luz.proximo.horario.slice(0, 4), '05:4');
    }
  });
});

describe('momentos de luz', () => {
  it('segue a ordem do dia, seja qual for a ordem da lista', () => {
    const momentos = momentosDeLuz([...IDS].reverse().map(card));
    assert.deepEqual(momentos.map((m) => m.card.id), IDS);
  });

  it('lugar fora da lista pública não aparece; com menos de três a faixa some', () => {
    assert.equal(momentosDeLuz(IDS.slice(1).map(card)).length, 4);
    assert.deepEqual(momentosDeLuz(IDS.slice(0, 2).map(card)), []);
  });
});

it('duração e horário curtos', () => {
  assert.equal(fmtDuracao(130), '2 h 10 min');
  assert.equal(fmtDuracao(120), '2 h');
  assert.equal(fmtDuracao(0.2), '1 min');
  assert.equal(fmtMinutos(347.4), '05:47');
});
