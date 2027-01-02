import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PORTAL_PROFILES,
  apkDownloadUrl,
  cameFromGuide,
  groupByMunicipio,
  guideOrder,
  guideSummary,
  isMeasured,
  toGuideCard,
  withLiveSituations,
  parseStoredProfile,
  isTouristAppHost,
} from '../src/lib/portal';
import type { AttractionCard, SituationLevel } from '../src/lib/public-attractions';

function card(title: string, level: SituationLevel, queuePax = 0, queueGroups = queuePax > 0 ? 1 : 0): AttractionCard {
  return {
    id: title.toLowerCase().replace(/\s+/g, '-'),
    name: title,
    title,
    subtitle: null,
    type: 'fervedouro',
    typeLabel: 'Fervedouro',
    municipio: 'Mateiros',
    visual: { kind: 'gradient' },
    situation: {
      level,
      label: level,
      occupancy: 0,
      limit: 10,
      queueGroups,
      queuePax,
      dailyQuotaReached: false,
      lastActivityAt: null,
    },
  };
}

describe('portal: perfis', () => {
  it('cada perfil tem porta própria e só aponta para rotas internas', () => {
    const ids = new Set(PORTAL_PROFILES.map((p) => p.id));
    assert.equal(ids.size, PORTAL_PROFILES.length);
    for (const p of PORTAL_PROFILES) {
      for (const l of [p.primary, ...p.secondary]) {
        assert.ok(l.href.startsWith('/') && !l.href.startsWith('//'), `${p.id}: ${l.href}`);
      }
    }
  });

  it('o painel da coordenação não é a porta do turista nem do guia', () => {
    for (const id of ['turista', 'guia'] as const) {
      const p = PORTAL_PROFILES.find((x) => x.id === id)!;
      const hrefs = [p.primary, ...p.secondary].map((l) => l.href);
      assert.ok(!hrefs.some((h) => h.startsWith('/painel') || h.startsWith('/pagamentos')), id);
    }
  });

  it('perfil guardado: só aceita ids conhecidos', () => {
    assert.equal(parseStoredProfile('guia')?.id, 'guia');
    assert.equal(parseStoredProfile('admin'), null);
    assert.equal(parseStoredProfile(null), null);
    assert.equal(parseStoredProfile(42), null);
  });
});

describe('portal: link do APK', () => {
  it('aceita só https com caminho', () => {
    assert.equal(apkDownloadUrl('https://exemplo.org/app/jalapao.apk'), 'https://exemplo.org/app/jalapao.apk');
    assert.equal(apkDownloadUrl('  https://exemplo.org/a.apk  '), 'https://exemplo.org/a.apk');
    assert.equal(apkDownloadUrl('http://exemplo.org/a.apk'), null);
    assert.equal(apkDownloadUrl('https://exemplo.org/'), null);
    assert.equal(apkDownloadUrl('javascript:alert(1)'), null);
    assert.equal(apkDownloadUrl('não é url'), null);
    assert.equal(apkDownloadUrl(''), null);
    assert.equal(apkDownloadUrl(undefined), null);
  });
});

describe('portal: visão do guia', () => {
  it('maior fila primeiro; sem registro e fechado no fim', () => {
    const order = guideOrder([
      card('Zeta', 'sem_registro'),
      card('Alfa', 'livre'),
      card('Beta', 'movimentado', 12),
      card('Gama', 'lotado', 4),
      card('Delta', 'fechado'),
      card('Épsilon', 'movimentado'),
    ]).map((c) => c.title);
    assert.deepEqual(order, ['Beta', 'Gama', 'Épsilon', 'Alfa', 'Zeta', 'Delta']);
  });

  it('não altera a lista original', () => {
    const input = [card('B', 'livre'), card('A', 'livre')];
    guideOrder(input);
    assert.deepEqual(input.map((c) => c.title), ['B', 'A']);
  });

  it('resumo conta filas, lotados e locais sem medição', () => {
    const s = guideSummary([
      card('A', 'movimentado', 9, 2),
      card('B', 'lotado', 3),
      card('C', 'sem_registro'),
      card('D', 'fechado'),
      card('E', 'livre'),
    ]);
    assert.deepEqual(s, { total: 5, withQueue: 2, queuePax: 12, full: 1, unmeasured: 2 });
  });
});

describe('portal: visão do guia ao vivo', () => {
  it('a atualização muda número, ordem e seção juntos', () => {
    const cards = [card('A', 'movimentado', 4), card('B', 'sem_registro')].map(toGuideCard);
    assert.equal(isMeasured(cards[1]), false);
    const lotado = { ...cards[1].situation, level: 'lotado' as const, queueGroups: 3, queuePax: 21 };
    const live = guideOrder(withLiveSituations(cards, { b: lotado }));
    assert.deepEqual(live.map((c) => c.title), ['B', 'A']);
    assert.ok(isMeasured(live[0]));
    assert.deepEqual(guideSummary(live), { total: 2, withQueue: 2, queuePax: 25, full: 1, unmeasured: 0 });
    // Quem não veio na resposta mantém a última situação conhecida.
    assert.equal(live[1].situation.queuePax, 4);
  });

  it('o cartão do guia não leva foto nem texto longo para o navegador', () => {
    assert.ok(!('visual' in toGuideCard(card('A', 'livre'))));
  });

  it('agrupa por município em ordem alfabética, sem município no fim', () => {
    const groups = groupByMunicipio([
      { municipio: null },
      { municipio: 'São Félix do Tocantins' },
      { municipio: 'Mateiros' },
      { municipio: 'Mateiros' },
    ]);
    assert.deepEqual(groups.map((g) => [g.municipio, g.cards.length]), [
      ['Mateiros', 2], ['São Félix do Tocantins', 1], [null, 1],
    ]);
  });

  it('só ?de=guia oferece a volta à visão do guia', () => {
    assert.equal(cameFromGuide('guia'), true);
    assert.equal(cameFromGuide(['guia', 'x']), true);
    for (const v of [undefined, '', 'turista', '//exemplo.org']) assert.equal(cameFromGuide(v), false);
  });
});

describe('portal: host do app do turista', () => {
  it('reconhece o host configurado, com ou sem porta e maiúsculas', () => {
    assert.equal(isTouristAppHost('guia.triovia.org'), true);
    assert.equal(isTouristAppHost('GUIA.triovia.org:443'), true);
    assert.equal(isTouristAppHost('jalapao.ipexdesenvolvimento.cloud'), false);
    assert.equal(isTouristAppHost(null), false);
    assert.equal(isTouristAppHost('app.exemplo', 'app.exemplo'), true);
    assert.equal(isTouristAppHost('guia.triovia.org', ''), false);
  });
});
