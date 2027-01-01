import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatBRL, formatDayMonth } from '../src/lib/atrativos-i18n';
import type { AvisoInmet } from '../src/lib/clima';
import { conditionLabel, inmetAlertText, snapshotAge, translateRisk } from '../src/lib/clima-i18n';
import { parseHospitalityDescription, hospitalityDescriptionLines } from '../src/lib/hospitality-description';
import { localizePrice } from '../src/lib/offer-i18n';

const aviso = (extra: Partial<AvisoInmet> = {}): AvisoInmet => ({
  id: 1,
  descricao: 'Chuvas Intensas',
  severidade: 'Perigo Potencial',
  inicio: '2027-01-01 08:00',
  fim: '2027-01-01 23:59',
  municipios: ['Mateiros', 'Novo Acordo'],
  riscos: null,
  ...extra,
});

describe('clima por idioma', () => {
  it('condição: rótulo por idioma; sigla desconhecida nunca aparece crua', () => {
    assert.equal(conditionLabel('pn', 'pt'), 'Parcialmente nublado');
    assert.equal(conditionLabel(' PN ', 'en'), 'Partly cloudy');
    assert.equal(conditionLabel('ci', 'es'), 'Lluvias aisladas');
    assert.equal(conditionLabel('xx', 'en'), 'Condition not defined');
  });

  it('idade da leitura', () => {
    const now = new Date('2027-01-01T01:00:00Z');
    assert.equal(snapshotAge('2027-01-01T00:35:00Z', now, 'pt'), 'há 25 min');
    assert.equal(snapshotAge('2026-12-31T22:00:00Z', now, 'en'), '3 h ago');
    assert.equal(snapshotAge('2026-12-28T22:00:00Z', now, 'es'), 'hace 3 d');
    assert.equal(snapshotAge('2027-01-01T01:00:00Z', now, 'en'), 'just now');
  });

  it('aviso do INMET: linha completa em cada idioma', () => {
    assert.equal(
      inmetAlertText(aviso(), 'pt').line,
      'Aviso INMET: Chuvas Intensas (perigo potencial) — Mateiros, Novo Acordo · válido até 01/01 às 23:59',
    );
    assert.equal(
      inmetAlertText(aviso(), 'en').line,
      'INMET alert: Heavy rain (potential danger) — Mateiros, Novo Acordo · valid until 23:59 on Jan 1',
    );
    assert.match(inmetAlertText(aviso(), 'es').line, /^Alerta del INMET: Lluvias intensas \(peligro potencial\)/);
  });

  it('riscos: texto real publicado em 01/01/2027 é traduzido por inteiro', () => {
    const texto =
      'Chuva entre 20 e 30 mm/h ou até 50 mm/dia, ventos intensos (40-60 km/h), e queda de granizo. Baixo risco de corte de energia elétrica, estragos em plantações, queda de galhos de árvores e de alagamentos.';
    assert.equal(
      translateRisk(texto, 'en'),
      'Rain of 20 to 30 mm/h or up to 50 mm/day, strong winds (40–60 km/h), hail. Low risk of power cuts, crop damage, falling tree branches and flooding.',
    );
    assert.equal(
      translateRisk(texto, 'es'),
      'Lluvia de 20 a 30 mm/h o hasta 50 mm/día, vientos intensos (40-60 km/h), caída de granizo. Riesgo bajo de cortes de electricidad, daños en los cultivos, caída de ramas de árboles e inundaciones.',
    );
    assert.equal(translateRisk(texto, 'pt'), texto);
  });

  it('riscos: outros graus e fenômenos conhecidos', () => {
    assert.equal(
      translateRisk('Umidade relativa do ar variando entre 20% e 12%. Risco de incêndios florestais e à saúde.', 'en'),
      'Relative humidity between 20% and 12%. Risk of wildfires and harm to health.',
    );
    assert.ok(
      translateRisk(
        'Chuva superior a 60 mm/h ou maior que 100 mm/dia, ventos superiores a 100 km/h e queda de granizo. Grande risco de danos em edificações, corte de energia elétrica, estragos em plantações, queda de árvores, alagamentos e transtornos no transporte rodoviário.',
        'es',
      ),
    );
  });

  it('trecho desconhecido: nada é adivinhado, o texto oficial vai identificado', () => {
    const novo = aviso({ descricao: 'Fenômeno Novo', riscos: 'Chuva entre 20 e 30 mm/h ou até 50 mm/dia. Risco de algo inédito.' });
    const en = inmetAlertText(novo, 'en');
    assert.equal(en.risk, null);
    assert.match(en.original ?? '', /Fenômeno Novo · Chuva entre/);
    assert.match(en.line, /weather event/);
    const pt = inmetAlertText(novo, 'pt');
    assert.equal(pt.original, null);
    assert.equal(pt.risk, novo.riscos);
  });
});

describe('formatos por idioma', () => {
  const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');
  it('dia e mês sem ambiguidade', () => {
    assert.equal(formatDayMonth('2027-01-02', 'pt'), '02/01');
    assert.equal(formatDayMonth('2027-01-02', 'en'), 'Jan 2');
    assert.equal(formatDayMonth('2027-01-02', 'es'), '2 ene');
  });
  it('moeda é sempre real', () => {
    assert.equal(nbsp(formatBRL(4050, 'pt')), 'R$ 40,50');
    assert.equal(nbsp(formatBRL(4050, 'en')), 'R$40.50');
    assert.match(nbsp(formatBRL(4050, 'es')), /^40,50 (BRL|R\$)$/);
  });
  it('preço do aviso: formato conhecido é traduzido; texto livre não', () => {
    assert.equal(nbsp(localizePrice('R$ 40 por pessoa', 'en') ?? ''), 'R$40 per person');
    assert.match(nbsp(localizePrice('R$ 1.250,50', 'en') ?? ''), /^R\$1,250\.50$/);
    assert.equal(localizePrice('a combinar', 'en'), null);
    assert.equal(localizePrice('a combinar', 'pt'), 'a combinar');
  });
});

describe('descrição de hospedagem do CADASTUR', () => {
  const RAW =
    'Coordenadas aproximadas da sede municipal — corrigir via GPS no primeiro uso em campo.  CADASTUR 2026T3 — Cama e Café; endereço: 07 QUADRA21 LOTE 13 Mateiros Setor Central CEP: 77593000 TO Fonte: CADASTUR/MTur 3º trimestre 2026 (ODbL). Município: Mateiros.';
  it('vira dado estruturado, sem a instrução interna de campo', () => {
    const d = parseHospitalityDescription(RAW)!;
    assert.deepEqual(d, {
      approxLocation: true,
      registration: { category: 'cama_e_cafe', quarter: 3, year: 2026 },
      address: '07 QUADRA21 LOTE 13 Mateiros Setor Central CEP: 77593000 TO',
      original: null,
    });
    for (const lang of ['pt', 'en', 'es'] as const) {
      const text = hospitalityDescriptionLines(d, lang).join(' ');
      assert.doesNotMatch(text, /corrigir via GPS|\{/, lang);
      assert.match(text, /07 QUADRA21/, lang);
    }
    assert.match(hospitalityDescriptionLines(d, 'en').join(' '), /bed and breakfast \(Q3 2026\)/);
  });
  it('texto do estabelecimento fica como original; vazio não aparece', () => {
    assert.equal(parseHospitalityDescription('Café da manhã incluso.')?.original, 'Café da manhã incluso.');
    assert.equal(parseHospitalityDescription(''), null);
  });
});
