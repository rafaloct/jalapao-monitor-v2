import { expect, test, type Page } from '@playwright/test';

/**
 * Nenhuma página pública vaza português em EN/ES. Cada rota é lida em PT e no
 * outro idioma; texto igual nos dois só passa se for nome próprio ou palavra
 * idêntica nas duas línguas (`IGUAIS`). Cobre texto visível, atributos de
 * acessibilidade, título da aba e descrição.
 */
const CEICA = 'gc8g1v2cvo6kj82';
const VELHA = 'szmnj01fymt9rxn';
const LUZ = ['rs09rjb3k1ftpb7', '8ueo8cvlgayz5x4', 'umy9luqg6s4ujid'];
const MOCK_PB = `http://127.0.0.1:${process.env.MOCK_PB_PORT || 8099}`;
const COM_AVISO = process.env.E2E_AVISO_URL ?? 'http://127.0.0.1:3101';
type Lang = 'pt' | 'en' | 'es';
const HTML_LANG: Record<Lang, string> = { pt: 'pt-BR', en: 'en', es: 'es' };

const ROTAS = [
  '/',
  '/atrativos',
  '/atrativos?aba=hospedagem',
  `/atrativos/${CEICA}`,
  `/atrativos/${VELHA}`,
  ...LUZ.map((id) => `/atrativos/${id}`),
  '/atrativos/nao-existe-xyz',
  '/atrativos/offline',
  '/atrativos/privacidade',
  '/atrativos/termos',
  '/guia',
  '/baixar',
  '/participar',
  '/cadastro-atrativo',
  '/login',
  '/login?motivo=papel',
  '/fila',
  `/fila/${'a'.repeat(24)}`,
  `/conta/${'a'.repeat(64)}`,
  '/rota-que-nao-existe',
  '/tv',
  `/tv?place=${CEICA}`,
  '/tv?place=naoexiste000000',
  '/tv?cenas=pressao',
  '/tv?cenas=numeros',
  '/tv?cenas=origem',
  '/tv?cenas=fluxo',
];

/** Nomes próprios, marcas, siglas, rotas, comandos e trechos citados entre aspas. */
const NOMES = new RegExp(
  [
    '“[^”]+”',
    'ANTRANPOTECH[^,(]*',
    'Atrativos do Jalapão',
    'Território do Jalapão',
    'Jalapão( Monitor)?',
    'Cachoeira d[aeo]s? \\S+',
    'Serra d[aeo]s? (Espírito Santo|\\S+)',
    'Dunas do Jalapão|Pedra Furada|Povoado do Prata',
    '(Cânion|Gruta da|Praia do|Prainha do|Poço|Morro do|Fazenda) [A-ZÀ-Ý]\\S+',
    'Fervedouro (d[aeo]s? )?[A-ZÀ-Ý]\\S+( [A-ZÀ-Ý]\\S+| das Águas)?',
    '(Pousada|Restaurante) (Flor do Buriti|Sabor do Cerrado)',
    '(Mateiros|Novo Acordo|Ponte Alta|São Félix|Lizarda|Taquaruçu)( do Tocantins)?|Tocantins',
    'Rubens de Camargo Vianna Filho',
    'Amanda Santiago|Alexandre Marino from Brasilia, Brasil',
    'Cleiton Silva Ferreira Milagres|Poliana Oliveira Cardoso|Rafael Luciano da Silva',
    'Pedro Augusto Miranda Borges|Lynda Carvalho Lopes|Renata Rauta Petarly|Juliana Aguiar de Melo|Rafael|Cleiton|Juliana',
    'SHA-256|certutil -hashfile jalapao-monitor.apk SHA256|sha256sum jalapao-monitor.apk',
    'Mais detalhes|Instalar sem análise|Conta do posto|posto-NN|adb install -r jalapao-monitor.apk|device owner',
    'TrioVia|NERUDS|UFT|FAPT|SEPLAN|REDE DESER|CNPJ|CADASTUR|INMET|CPTEC/INPE|CPTEC|IBGE|ICMBio|Headwind MDM',
    'Leaflet|OpenStreetMap|CARTO|Google|Mercado Pago|WhatsApp|CC BY(-SA)? 4\\.0|Sync OK|Offline',
    'place=\\S+|\\S+@\\S+|\\S+\\.(gov\\.br|org)\\S*|(^|\\s)/\\S+|atrativos-lang|\\bG-|\\d+\\w*',
  ].join('|'),
  'g',
);
/** Palavra ou expressão idêntica em português e no outro idioma. */
const COGNATOS: Record<'en' | 'es', RegExp> = {
  en: /^(fervedouros?|base|restaurante|hotel|login|total|min|pix)$/i,
  es: /^(fervedouros?|base|explorar|filtrar( por tipo)?|mapa( claro)?|visitantes?|fila|restaurantes?|hotel|foto( de)?|tarde|entrar|configurar|avisos|visitas|igual|estados|países|nublado|parcialmente nublado|por tipo de lugar|esperando|enviar foto|cancelar|gerente|total|min|pix|recortada|ver|tipo|cultura|turista|brasil|exterior|tipo de local|abr|mar|relevo|normal|ver lista|todos|grupo|operador|responsabilidades|vinculada|etapa|configurar c|de min)$/i,
};

// Roda depois dos outros arquivos (projeto `i18n` em playwright.config.ts): o
// cenário completo do PocketBase falso fica ligado até o fim, e os testes
// daqui podem ir em paralelo.
test.describe.configure({ mode: 'parallel' });
test.beforeAll(async ({ request }) => {
  expect((await request.post(`${MOCK_PB}/__e2e/luz-on`)).status()).toBe(204);
});

async function abrir(page: Page, rota: string, lang: Lang, base = '') {
  const url = new URL(`${base || test.info().project.use.baseURL}${rota}`);
  await page.context().addCookies([{ name: 'atrativos-lang', value: lang, domain: url.hostname, path: '/' }]);
  await page.goto(url.toString());
  await page.evaluate(() => document.fonts.ready);
  if (rota.startsWith('/tv')) await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
  else if (rota.startsWith('/fila/')) {
    // O bloco "na região" chega depois da posição: sem esperar, o texto dele só era conferido às vezes.
    await expect(page.locator('main .leaflet-container')).toBeVisible({ timeout: 15_000 });
  }
  else if (rota.startsWith('/conta/')) await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  else if (/^\/atrativos(\/(gc8|\?|$)|$)/.test(rota) && !rota.includes('hospedagem')) {
    await expect(page.locator('.leaflet-container').first()).toBeVisible({ timeout: 15_000 });
  }
}

/** Todo texto que a pessoa vê ou ouve, sem o que está marcado como português (`lang="pt-BR"`). */
function textos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const push = (s: string | null | undefined) => {
      const v = (s ?? '').replace(/\s+/g, ' ').trim();
      if (/[A-Za-zÀ-ÿ]{3,}/.test(v)) out.add(v);
    };
    const original = (el: Element | null) => Boolean(el?.closest('[lang="pt-BR"]:not(html)'));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement;
      if (!el || original(el) || el.closest('script,style,noscript')) continue;
      push(walker.currentNode.textContent);
    }
    for (const el of Array.from(document.querySelectorAll('[alt],[title],[aria-label],[placeholder]'))) {
      if (original(el)) continue;
      for (const a of ['alt', 'title', 'aria-label', 'placeholder']) push(el.getAttribute(a));
    }
    push(document.title);
    push(document.querySelector('meta[name="description"]')?.getAttribute('content'));
    push(document.querySelector('meta[property="og:title"]')?.getAttribute('content'));
    push(document.querySelector('meta[property="og:description"]')?.getAttribute('content'));
    return Array.from(out);
  });
}

const semNomes = (s: string) =>
  s.replace(NOMES, ' ').replace(/[^A-Za-zÀ-ÿ'’ ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Textos iguais ao português que não são nome próprio nem cognato. */
function vazamentos(pt: string[], outro: string[], lang: 'en' | 'es'): string[] {
  const base = new Set(pt);
  return outro.filter((s) => {
    const resto = semNomes(s);
    return base.has(s) && /[A-Za-zÀ-ÿ]{3,}/.test(resto) && !COGNATOS[lang].test(resto);
  });
}

/** Palavras do português que não existem em espanhol; em inglês, também as que ES e PT dividem. */
const SO_PORTUGUES =
  /(^|[^A-Za-zÀ-ÿ])(não|você|são|estão|também|até|às|agora|hoje|ontem|amanhã|pessoas?|atrativos?|situação|informações|horário|fonte|sem|lotado|fechado|pousadas?|cachoeiras?|faltam|atualizado)(?![A-Za-zÀ-ÿ])/i;
const PT_OU_ES =
  /(^|[^A-Za-zÀ-ÿ])(está|último|próximo|fila|cerca|con|para|por|del?|los|las|una?|más|horario|lugar|visitas|avisos|mapa)(?![A-Za-zÀ-ÿ])/i;

const palavrasPortuguesas = (lista: string[], lang: 'en' | 'es') =>
  lista.filter((s) => {
    const resto = s.replace(NOMES, ' ');
    return SO_PORTUGUES.test(resto) || (lang === 'en' && PT_OU_ES.test(resto));
  });

test.describe('sem português em EN e ES', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.abort());
  });

  for (const rota of ROTAS) {
    test(rota, async ({ page }) => {
      if (rota.startsWith('/tv')) await page.setViewportSize({ width: 1920, height: 1080 });
      await abrir(page, rota, 'pt');
      await expect(page.locator('html')).toHaveAttribute('lang', HTML_LANG.pt);
      const pt = await textos(page);
      // Ficha que virou 404 passaria sem mostrar o conteúdo que interessa.
      if (/^\/atrativos\/[a-z0-9]{15}$/.test(rota)) expect(pt.join(' ')).toContain('Como visitar com responsabilidade');
      for (const lang of ['en', 'es'] as const) {
        await abrir(page, rota, lang);
        await expect(page.locator('html')).toHaveAttribute('lang', HTML_LANG[lang]);
        const outro = await textos(page);
        expect(vazamentos(pt, outro, lang), `${rota} em ${lang}: igual ao português`).toEqual([]);
        expect(palavrasPortuguesas(outro, lang), `${rota} em ${lang}: palavra portuguesa`).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          `${rota} em ${lang}: sem rolagem lateral`,
        ).toBeLessThanOrEqual(1);
      }
    });
  }
});

test.describe('troca de idioma na mesma página', () => {
  test('PT → EN → ES → PT mantém rota, filtros e busca', async ({ page }) => {
    await page.goto('/atrativos?tipo=fervedouro#lista');
    await page.locator('#busca-atrativo').fill('ceica');
    const itens = page.locator('#lista ~ ul > li');
    await expect(itens).toHaveCount(1);
    for (const [botao, lang, busca] of [
      ['Inglês', 'en', 'Search by name'],
      ['Spanish', 'es', 'Buscar por nombre'],
      ['Portugués', 'pt-BR', 'Buscar por nome'],
    ] as const) {
      await page.getByRole('button', { name: botao, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.getByLabel(busca, { exact: true })).toHaveValue('ceica');
      await expect(itens).toHaveCount(1);
      await expect(page).toHaveURL(/tipo=fervedouro&q=ceica/);
    }
    await expect(page).toHaveTitle(/situação agora/);
  });

  test('painel de camadas aberto acompanha a troca', async ({ page }) => {
    await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.abort());
    await abrir(page, '/atrativos', 'pt');
    await page.getByRole('button', { name: 'Camadas' }).click();
    await expect(page.getByLabel('Malha municipal (IBGE)')).toBeVisible();
    await page.getByRole('button', { name: 'Inglês', exact: true }).click();
    await expect(page.getByLabel('Municipal boundaries (IBGE)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeAttached();
    await page.getByRole('button', { name: 'Spanish', exact: true }).click();
    await expect(page.getByLabel('Límites municipales (IBGE)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Acercar', exact: true })).toBeAttached();
  });

  test('ficha de hospedagem: dados do cadastro no idioma, aberta durante a troca', async ({ page }) => {
    await abrir(page, '/atrativos?aba=hospedagem', 'pt');
    await page.getByRole('button', { name: /Pousada Flor do Buriti/ }).click();
    const ficha = page.getByRole('dialog');
    await expect(ficha).toContainText('Endereço no cadastro: RUA DAS FLORES QUADRA 1, LOTE 2 Mateiros');
    await expect(ficha).not.toContainText('corrigir via GPS');
    // O véu cobre o seletor: clique direto no elemento.
    await page.evaluate(() => {
      const botao = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'EN');
      botao?.click();
    });
    await expect(ficha).toContainText('Registered address: RUA DAS FLORES QUADRA 1, LOTE 2 Mateiros');
    await expect(ficha).toContainText('bed and breakfast (Q3 2026)');
    await expect(ficha.getByRole('button', { name: 'Close' }).first()).toBeVisible();
  });

  test('a escolha vale no site inteiro: atrativos → fila → portal', async ({ page }) => {
    await page.goto('/atrativos');
    await page.getByRole('button', { name: 'Espanhol', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.goto('/fila');
    await expect(page.getByRole('heading', { level: 1, name: 'Tu lugar en la fila' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /cambia de color/ })).toBeVisible();
  });

  test('cópia offline do service worker não volta no idioma antigo', async ({ page }) => {
    await page.goto('/atrativos');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.getByRole('button', { name: 'Inglês', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /Discover Jalapão/ })).toBeVisible();
  });
});

test.describe('clima e avisos por idioma', () => {
  for (const [lang, titulo, aviso, risco] of [
    ['en', 'Weather in the region', 'INMET alert: Heavy rain (potential danger)', 'Rain of 20 to 30 mm/h'],
    ['es', 'El tiempo en la región', 'Alerta del INMET: Lluvias intensas (peligro potencial)', 'Lluvia de 20 a 30 mm/h'],
  ] as const) {
    test(`aviso do INMET e previsão em ${lang}`, async ({ page }) => {
      await abrir(page, '/atrativos', lang, COM_AVISO);
      await expect(page.getByRole('region', { name: titulo })).toBeVisible();
      const alerta = page.getByRole('alert').filter({ hasText: 'INMET' });
      await expect(alerta).toHaveCount(1);
      await expect(alerta).toContainText(aviso);
      await expect(alerta).toContainText(risco);
      await expect(alerta).not.toContainText(/Chuva|Aviso|válido/);
    });
  }
});
