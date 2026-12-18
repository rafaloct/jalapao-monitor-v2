import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  VISITAS_HOJE_CAPACIDADE_LABEL,
  pessoasLabel,
  pessoasPorHoraLabel,
  visitasHojeCapacidadeTexto,
} from '../src/lib/glossario';

describe('glossário único (#215 A03/A08)', () => {
  it('pessoas no singular e no plural, sem "pax"', () => {
    assert.equal(pessoasLabel(1), '1 pessoa');
    assert.equal(pessoasLabel(0), '0 pessoas');
    assert.equal(pessoasLabel(12), '12 pessoas');
    assert.equal(pessoasPorHoraLabel(30), '30 pessoas/h');
  });

  it('"giro" vira visitas hoje ÷ capacidade, com leitura por extenso', () => {
    assert.equal(VISITAS_HOJE_CAPACIDADE_LABEL, 'Visitas hoje ÷ capacidade');
    assert.equal(
      visitasHojeCapacidadeTexto(2),
      'o local já recebeu 2 vezes a sua capacidade hoje',
    );
    assert.equal(
      visitasHojeCapacidadeTexto(1),
      'o local já recebeu 1 vez a sua capacidade hoje',
    );
    assert.equal(
      visitasHojeCapacidadeTexto(0.8),
      'o local já recebeu 0,8 vezes a sua capacidade hoje',
    );
    assert.equal(visitasHojeCapacidadeTexto(0), 'ainda sem visitas registradas hoje');
    assert.equal(visitasHojeCapacidadeTexto(null), null);
    assert.equal(visitasHojeCapacidadeTexto(undefined), null);
    assert.equal(visitasHojeCapacidadeTexto(Number.NaN), null);
  });

  it('componentes do Hub não exibem "giro" nem "pax" ao leitor', () => {
    // Guarda de regressão do glossário: identificadores internos
    // (pax_qty, todayPax) podem ficar; o texto visível, não.
    const raiz = join(process.cwd(), 'src', 'components');
    const componentes = readdirSync(raiz, { recursive: true })
      .map(String)
      .filter((nome) => nome.endsWith('.tsx'));
    for (const nome of componentes) {
      const fonte = readFileSync(join(raiz, nome), 'utf8');
      const visivel = fonte
        .split('\n')
        .filter((linha) => !linha.trim().startsWith('//') && !linha.trim().startsWith('*'))
        .join('\n');
      assert.doesNotMatch(visivel, /\bgiro\b/i, `${nome} ainda exibe "giro"`);
      assert.doesNotMatch(visivel, /\}\s*pax\b|\(pax\)|pax\/h|\bpax com\b/i, `${nome} ainda exibe "pax"`);
    }
  });
});
