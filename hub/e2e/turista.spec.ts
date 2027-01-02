import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const CEICA = 'gc8g1v2cvo6kj82';
const VELHA = 'szmnj01fymt9rxn';
const MOCK_PB = `http://127.0.0.1:${process.env.MOCK_PB_PORT || 8099}`;

/** Liga/desliga o PocketBase falso (o hub busca nele pelo servidor). */
async function pocketbase(request: APIRequestContext, state: 'up' | 'down') {
  const res = await request.post(`${MOCK_PB}/__e2e/${state}`);
  expect(res.status()).toBe(204);
}

async function semRolagemLateral(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  expect(scroll, 'a página não pode rolar para o lado no celular').toBeLessThanOrEqual(width + 1);
}

function contrastRatio(foreground: number[], background: number[]) {
  const luminance = (rgb: number[]) => {
    const linear = rgb.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Espera a página reagir a `visibilitychange`. "Atualizado às" já vem no HTML do
 * servidor: um evento disparado antes da hidratação se perde sem ninguém ouvir.
 */
async function esperarAtualizacaoAoVivo(page: Page) {
  await expect(async () => {
    const [pedido] = await Promise.all([
      page.waitForRequest('**/api/atrativos/situacao', { timeout: 1000 }),
      page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))),
    ]);
    await (await pedido.response())?.finished();
  }).toPass();
}

test.describe('páginas do turista (celular)', () => {
  test('índice: situação honesta por atrativo, sem caminho para a fila na v1', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const ceica = page.getByRole('link', { name: /Fervedouro do Ceiça/ });
    await expect(ceica).toContainText('Movimentado');

    // Sem nenhum registro: nunca "Livre" inventado.
    const velha = page.getByRole('link', { name: /Cachoeira da Velha/ });
    await expect(velha).toContainText('Sem registro recente');

    // v1 TWA (#268): escopo só /atrativos, sem link para /fila.
    await expect(page.getByRole('link', { name: /Já está na fila/ })).toHaveCount(0);
    await semRolagemLateral(page);
  });

  test('clima CPTEC/INMET: faixa regional ou degradação sem quebrar (#503)', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const clima = page.getByRole('heading', { name: 'Clima na região' });
    if ((await clima.count()) > 0) {
      await expect(clima).toBeVisible();
      await expect(page.getByText('CPTEC/INPE', { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/transitável|intransitável/i)).toHaveCount(0);
    }
    await semRolagemLateral(page);
  });

  test('detalhe do fervedouro: grupo espelhado conta uma vez (4, não 8)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    const agua = page.locator('dt', { hasText: 'Na água agora' }).locator('xpath=following-sibling::dd[1]');
    await expect(agua).toContainText(/^\s*4\s*banhistas/);
    const fila = page.locator('dt', { hasText: 'Na fila' }).locator('xpath=following-sibling::dd[1]');
    await expect(fila).toContainText(/^\s*1\s*grupo/);
    await expect(page.getByText('4 pessoas aguardando')).toBeVisible();
    await semRolagemLateral(page);
  });

  test('avisos do dia aparecem no índice e no detalhe do atrativo', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { name: 'No Jalapão hoje' })).toBeVisible();
    await expect(page.getByText('Almoço hoje')).toBeVisible();
    await expect(page.getByText('R$ 40 por pessoa', { exact: false })).toBeVisible();

    await page.goto(`/atrativos/${CEICA}`);
    await expect(page.getByRole('heading', { name: 'No Jalapão hoje' })).toBeVisible();
    await expect(page.getByText('Portaria', { exact: false })).toBeVisible();
  });

  test('detalhe: situação na primeira tela, sem rolar a foto (W03)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    const atalho = page.locator('a[href="#situacao"]');
    await expect(atalho).toContainText('Movimentado');
    const box = await atalho.boundingBox();
    const altura = page.viewportSize()?.height ?? 0;
    expect(box, 'selo precisa existir').not.toBeNull();
    expect(box!.y + box!.height, 'selo dentro da primeira tela').toBeLessThanOrEqual(altura);
  });

  test('degradê atrás do título garante contraste sobre qualquer foto (W04)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    const overlay = page.locator('[data-photo-text-overlay]');
    await expect(overlay).toBeVisible();
    const gradient = await overlay.evaluate((el) => getComputedStyle(el).backgroundImage);
    const stops = Array.from(gradient.matchAll(/rgba?\(([^)]+)\)/g), (match) => {
      const parts = match[1].split(',').map((part) => Number.parseFloat(part.trim()));
      return parts.length === 4 ? parts[3] : 1;
    });
    expect(stops.length).toBeGreaterThanOrEqual(3);
    const minimumOpacity = Math.min(...stops);
    const labelColor = await page.locator('[data-photo-title-label]').evaluate((el) => getComputedStyle(el).color);
    const [red, green, blue, alpha = 1] = labelColor
      .replace(/^rgba?\(/, '')
      .replace(')', '')
      .split(',')
      .map((part) => Number.parseFloat(part.trim()));
    const worstPhoto = 255;
    const backgroundChannel = worstPhoto * (1 - minimumOpacity);
    const foreground = [red, green, blue].map(
      (channel) => channel * alpha + backgroundChannel * (1 - alpha),
    );
    const ratio = contrastRatio(foreground, [backgroundChannel, backgroundChannel, backgroundChannel]);
    expect(ratio, `opacidade mínima ${minimumOpacity}`).toBeGreaterThanOrEqual(4.5);
  });

  test('sem rede, a página avisa que não atualizou e mantém os dados (W12)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    await expect(page.getByText(/^Atualizado às/)).toBeVisible();
    await esperarAtualizacaoAoVivo(page);
    await page.route('**/api/atrativos/situacao', (route) => route.abort());
    // Voltar para a aba força uma atualização imediata.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    // Selo (#268): a hora do último dado que chegou, denunciando o cache.
    await expect(page.getByText(/dados de (\d{2}\/\d{2} às )?\d{2}:\d{2} \(sem conexão\)/).first()).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Na água agora' }).locator('xpath=following-sibling::dd[1]')).toContainText(
      /^\s*4\s*banhistas/,
    );
  });

  test('guia primeiro e sem medição hoje sem zeros (#268)', async ({ page }) => {
    // Velha não tem nenhum registro hoje no cenário: nada de "0 pessoas".
    await page.goto(`/atrativos/${VELHA}`);
    await expect(page.getByText('Nenhum movimento registrado hoje.')).toBeVisible();
    await expect(page.locator('dt', { hasText: 'No local agora' })).toHaveCount(0);
    await expect(page.locator('dt', { hasText: 'Na fila' })).toHaveCount(0);

    // Responsabilidade, Planeje e Abrir no mapa acima da situação.
    const y = async (locator: ReturnType<typeof page.getByRole>) => {
      const box = await locator.first().boundingBox();
      expect(box).not.toBeNull();
      return box!.y;
    };
    const situacao = await y(page.getByRole('heading', { name: 'Situação agora' }));
    expect(await y(page.getByRole('heading', { name: 'Como visitar com responsabilidade' }))).toBeLessThan(situacao);
    expect(await y(page.getByRole('heading', { name: 'Planeje sua visita' }))).toBeLessThan(situacao);
    expect(await y(page.getByRole('button', { name: /^Abrir no mapa \/ GPS/ }))).toBeLessThan(situacao);
    await semRolagemLateral(page);
  });

  test('detalhe sem indicação real de horário não mostra "Melhor horário" genérico', async ({ page }) => {
    await page.goto(`/atrativos/${VELHA}`);
    await expect(page.getByText('Bom em qualquer horário de funcionamento')).toHaveCount(0);
  });

  test('atrativo inexistente: 404 neutro', async ({ page }) => {
    const res = await page.goto('/atrativos/nao-existe-xyz');
    expect(res?.status()).toBe(404);
  });

  test('fila: formulário de consulta e caminho de volta para os atrativos', async ({ page }) => {
    await page.goto('/fila');
    await expect(page.getByRole('heading', { name: 'Sua posição na fila' })).toBeVisible();
    await expect(page.getByRole('link', { name: /situação dos atrativos/ })).toHaveAttribute('href', '/atrativos');
    await semRolagemLateral(page);
  });
});

test.describe('telão (1920×1080)', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });

  test('mesma situação da página: Ceiça movimentado, Velha sem registro', async ({ page }) => {
    await page.goto('/tv');
    await expect(
      page.locator('footer').getByText('No local (água + fila)', { exact: true }),
    ).toBeVisible();
    const ceica = page.locator(`li[data-board-row="${CEICA}"]`);
    await expect(ceica).toContainText(/movimentado/i, { timeout: 15_000 });
    await expect(ceica).not.toContainText(/livre/i);
    const velha = page.locator(`li[data-board-row="${VELHA}"]`);
    await expect(velha).toContainText(/sem registro/i);
    await expect(velha).not.toContainText(/livre/i);
  });

  test('controles ficam fora da vista até haver atividade e somem depois do mouse parar', async ({ page }) => {
    await page.goto('/tv?layout=quadro');
    const configurar = page.locator('button[title="Configurar (C)"]');
    const row = page.locator(`button[data-row-button="${CEICA}"]`);

    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(configurar).toBeHidden();
    await page.mouse.move(120, 120);
    await expect(configurar).toBeVisible();

    await page.waitForTimeout(6_500);
    await expect(configurar).toBeHidden();
    await expect(configurar).toHaveAttribute('aria-expanded', 'false');
  });

  test('toque na linha do quadro abre o foco na hora; "Ver território inteiro" volta', async ({ page }) => {
    await page.goto('/tv?layout=quadro');
    const row = page.locator(`button[data-row-button="${VELHA}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.click();
    // Sem confirmação intermediária: a URL e a tela mudam direto.
    await expect(page).toHaveURL(new RegExp(`place=${VELHA}`));
    await expect(page).toHaveURL(/layout=quadro/);
    await expect(page.getByRole('heading', { level: 1, name: /Cachoeira da Velha/ })).toBeVisible();
    const back = page.getByRole('button', { name: 'Ver território inteiro' });
    await expect(back).toBeVisible();
    // Continua visível parado: não depende de mexer o mouse.
    await page.waitForTimeout(500);
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).not.toHaveURL(/place=/);
    // O foco de teclado volta para a linha de onde saiu.
    await expect(page.locator(`button[data-row-button="${VELHA}"]`)).toBeFocused();
  });

  test('teclado/controle remoto: Enter na linha foca o atrativo; Esc volta', async ({ page }) => {
    await page.goto('/tv?layout=quadro');
    const row = page.locator(`button[data-row-button="${CEICA}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`place=${CEICA}`));
    // Enter no alvo não abre o painel Configurar.
    await expect(page.getByRole('dialog', { name: 'Configurar telão' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/place=/);
  });

  test('cinzas do quadro têm contraste mínimo de 4,5:1 (W13)', async ({ page }) => {
    await page.goto('/tv?layout=quadro');
    const board = page.locator('section[aria-label="Quadro de atrativos"]');
    await expect(board).toBeVisible({ timeout: 15_000 });
    const failures = await board.evaluate((root) => {
      const parse = (value: string) => value.match(/[\d.]+/g)?.map(Number) ?? [];
      const channelLuminance = (value: number) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      };
      const luminance = (rgb: number[]) =>
        0.2126 * channelLuminance(rgb[0]) +
        0.7152 * channelLuminance(rgb[1]) +
        0.0722 * channelLuminance(rgb[2]);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const failures: { text: string; ratio: number }[] = [];
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent?.trim();
        const element = walker.currentNode.parentElement;
        if (!text || !element || element.getClientRects().length === 0) continue;
        let backgroundElement: HTMLElement | null = element;
        let background = [0, 0, 0, 0];
        while (backgroundElement) {
          background = parse(getComputedStyle(backgroundElement).backgroundColor);
          if ((background[3] ?? 1) >= 0.99) break;
          backgroundElement = backgroundElement.parentElement;
        }
        if ((background[3] ?? 1) < 0.99) background = [8, 9, 10, 1];
        const foreground = parse(getComputedStyle(element).color);
        const alpha = foreground[3] ?? 1;
        const rgb = foreground.slice(0, 3).map((channel, index) =>
          channel * alpha + background[index] * (1 - alpha),
        );
        const a = luminance(rgb);
        const b = luminance(background.slice(0, 3));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5) failures.push({ text: text.slice(0, 40), ratio });
      }
      return failures;
    });
    expect(failures).toEqual([]);
  });

  test('sem conexão desde o início: diz isso, sem jargão técnico (W11)', async ({ page }) => {
    await page.route('**/api/tv', (route) => route.abort());
    await page.route('**/api/tv/**', (route) => route.abort());
    await page.route('**://127.0.0.1:8099/**', (route) => route.abort());
    await page.route('**://localhost:8099/**', (route) => route.abort());
    await page.goto('/tv');
    await expect(page.getByRole('heading', { name: 'Sem conexão com o servidor' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('PocketBase')).toHaveCount(0);
  });
});

test.describe('mapa do turista', () => {
  // Nenhum teste depende de tile externo: o fundo é bloqueado de propósito.
  test.beforeEach(async ({ page }) => {
    await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.abort());
  });

  test('índice: sem tiles o mapa segue com aviso, legenda e camadas sem satélite', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { name: 'Mapa dos atrativos' })).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Mapa base indisponível no momento/)).toBeVisible();

    const guard = page.getByRole('button', { name: 'Toque para explorar o mapa' });
    if (await guard.isVisible()) await guard.click();

    await page.getByRole('button', { name: 'Legenda' }).click();
    await expect(page.getByText('Situação (a mesma da lista)')).toBeVisible();
    await expect(page.getByText('Areia (4×4)')).toBeVisible();

    await page.getByRole('button', { name: 'Camadas' }).click();
    await expect(page.getByLabel('Mapa claro')).toBeChecked();
    await expect(page.getByLabel('Mapa escuro')).toBeVisible();
    // Sem fornecedor configurado, satélite e relevo não aparecem.
    await expect(page.getByLabel('Imagem de satélite')).toHaveCount(0);
    await expect(page.getByLabel('Relevo')).toHaveCount(0);
  });

  test.describe('#268 índice em inglês pelo navegador', () => {
    // Idioma do navegador (Accept-Language), sem cookie do seletor.
    test.use({ locale: 'en-US' });

    test('mapa e página traduzidos, sem aviso de conteúdo em português', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByText(/Content in Portuguese/)).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Territory map')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Legend' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Layers' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Legenda' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Camadas' })).toHaveCount(0);

    const guard = page.getByRole('button', { name: 'Tap to explore the map' });
    if (await guard.isVisible()) await guard.click();
    await page.getByRole('button', { name: 'Legend' }).click();
    await expect(page.getByText('Status (same as the list)')).toBeVisible();
    await expect(page.getByText('Sand (4×4)')).toBeVisible();
    await page.getByRole('button', { name: 'Layers' }).click();
    await expect(page.getByLabel('Light map')).toBeChecked();
    await expect(page.getByLabel('Dark map')).toBeVisible();
    });
  });

  test('índice: toque no marcador mostra o atrativo com a situação da lista, sem navegar', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 });
    const guard = page.getByRole('button', { name: 'Toque para explorar o mapa' });
    if (await guard.isVisible()) await guard.click();
    const grupo = page.getByRole('button', { name: /atrativos neste corredor/ });
    if (await grupo.count()) await grupo.first().click();
    const ceica = page.getByRole('button', { name: 'Fervedouro do Ceiça — ver de perto' });
    await expect(ceica).toBeVisible();
    await ceica.click();
    await expect(page).toHaveURL(/\/atrativos$/);
    const card = page.getByRole('status').filter({ hasText: 'Fervedouro do Ceiça' });
    await expect(card).toContainText('Movimentado');
    await expect(card.getByRole('link', { name: 'Ver atrativo' })).toHaveAttribute('href', `/atrativos/${CEICA}`);
  });

  test('detalhe: na região com linha reta e estrada da matriz; mapa com a âncora', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    const perto = page.locator('section[aria-labelledby="perto"]');
    await expect(perto).toContainText('Fervedouro dos Buritis');
    await expect(perto).toContainText(/km em linha reta/);
    await expect(perto).toContainText('6,5 km pela estrada — aprox. 15 min');
    await expect(perto).not.toContainText(/recomendad/i);
    await expect(perto.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 });
  });

  test('detalhe sem vizinhos: diz isso, sem mapa vazio', async ({ page }) => {
    await page.goto(`/atrativos/${VELHA}`);
    await expect(page.getByText('Nenhum outro atrativo público cadastrado neste corredor de estrada.')).toBeVisible();
  });

  test('abrir no GPS: aviso antes de sair e link com o ponto do atrativo', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    await page.getByRole('button', { name: /^Abrir no mapa \/ GPS.*Fervedouro do Ceiça$/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Antes de sair');
    await expect(dialog).toContainText('estrada de areia');
    await expect(dialog.getByRole('link', { name: /Abrir no app de mapas/ })).toHaveAttribute(
      'href',
      /google\.com\/maps\/search\/\?api=1&query=-10\.37213,-46\.52358/,
    );
    await dialog.getByRole('button', { name: 'Agora não' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('perto de mim (ADR 0003): só no navegador', () => {
  // Ao lado do Fervedouro dos Buritis, com coordenadas distintivas para
  // procurar vazamento nas requisições.
  const AQUI = { latitude: -10.414731, longitude: -46.515847 };

  test.beforeEach(async ({ page }) => {
    await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.abort());
  });

  test('não pede nada ao abrir; ao tocar, ordena por linha reta e nada sai do aparelho', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ ...AQUI, accuracy: 30 });
    const vazou: string[] = [];
    page.on('request', (r) => {
      const blob = `${r.url()} ${r.postData() ?? ''} ${JSON.stringify(r.headers())}`;
      if (/-10\.41|-46\.51|414731|515847/.test(blob)) vazou.push(r.url());
    });

    await page.goto('/atrativos');
    await expect(page.getByRole('tab', { name: 'Explorar' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Perto de mim' }).click();
    await expect(page.getByText('Fica só no seu dispositivo (navegador)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Perto de você' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Usar minha localização' }).click();
    await expect(page.getByText('Localização ligada — precisão de ~30 m')).toBeVisible();
    await expect(page.getByText('Processada só neste navegador. Nada é salvo.')).toBeVisible();
    const itens = page.locator('section[aria-labelledby="perto-de-voce"] li');
    await expect(itens).toHaveCount(3);
    await expect(itens.nth(0)).toContainText('Fervedouro dos Buritis');
    await expect(itens.nth(1)).toContainText('Fervedouro do Ceiça');
    await expect(itens.nth(2)).toContainText('Cachoeira da Velha');
    await expect(itens.nth(1)).toContainText(/km em linha reta/);
    await expect(itens.nth(1)).toContainText('Movimentado');
    await expect(page.locator('section[aria-labelledby="perto-de-voce"]')).not.toContainText(/min\b|pela estrada/);
    await expect(page).toHaveURL(/\/atrativos$/);

    // Atualização ao vivo da situação acontece com a posição ativa: nada pode levar a coordenada.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(500);
    const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
    expect(guardado).not.toMatch(/-10\.41|-46\.51/);
    expect(vazou).toEqual([]);

    await page.getByRole('button', { name: 'Desligar localização' }).click();
    await expect(page.getByRole('heading', { name: 'Perto de você' })).toHaveCount(0);
  });

  test('precisão ruim é dita como imprecisa', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ ...AQUI, accuracy: 5000 });
    await page.goto('/atrativos');
    await page.getByRole('tab', { name: 'Perto de mim' }).click();
    await page.getByRole('button', { name: 'Usar minha localização' }).click();
    await expect(page.getByText(/Localização imprecisa \(cerca de 5 km\)/)).toBeVisible();
  });

  test('negada: a página segue igual e explica', async ({ page, context }) => {
    await context.clearPermissions();
    await page.goto('/atrativos');
    await page.getByRole('tab', { name: 'Perto de mim' }).click();
    await page.getByRole('button', { name: 'Usar minha localização' }).click();
    await expect(page.getByText(/Você não permitiu o acesso à localização/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mapa dos atrativos' })).toBeVisible();
  });
});

test.describe('índice: modos do Figma', () => {
  test('Na região: escolher um atrativo leva à região dele', async ({ page }) => {
    await page.goto('/atrativos');
    await page.getByRole('tab', { name: 'Na região' }).click();
    await page.getByLabel('Ver a região de um atrativo').selectOption({ label: 'Fervedouro do Ceiça' });
    await page.getByRole('button', { name: 'Ver região' }).click();
    await expect(page).toHaveURL(new RegExp(`/atrativos/${CEICA}#perto$`));
    await expect(page.getByRole('heading', { name: 'Na região deste atrativo' })).toBeVisible();
  });

  test('sair de Perto de mim descarta a posição', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: -10.41, longitude: -46.51, accuracy: 30 });
    await page.goto('/atrativos');
    await page.getByRole('tab', { name: 'Perto de mim' }).click();
    await page.getByRole('button', { name: 'Usar minha localização' }).click();
    await expect(page.getByRole('heading', { name: 'Perto de você' })).toBeVisible();
    await page.getByRole('tab', { name: 'Explorar' }).click();
    await expect(page.getByRole('heading', { name: 'Perto de você' })).toHaveCount(0);
  });
});

test.describe('uma só situação: mapa, região e lista concordam', () => {
  test('marcador do mapa tem a mesma situação do cartão da lista', async ({ request }) => {
    const lista = await (await request.get('/api/atrativos/situacao')).json();
    const mapa = await (await request.get('/api/mapa/atrativos')).json();
    const situacoes = lista.situacoes as Record<string, { level: string }>;
    const comparados = (mapa.markers as { placeId: string; situation: string }[]).filter((m) => situacoes[m.placeId]);
    expect(comparados.length, 'ao menos um atrativo nos dois').toBeGreaterThan(0);
    for (const m of comparados) expect(m.situation, m.placeId).toBe(situacoes[m.placeId].level);
    const ceica = (mapa.markers as { placeId: string; situation: string }[]).find((m) => m.placeId === CEICA);
    if (ceica) expect(ceica.situation).toBe('movimentado');
  });

  test('região: situação da lista, linha reta e nenhuma coordenada (P4)', async ({ request }) => {
    const res = await request.get(`/api/fila/regiao?place=${CEICA}`);
    test.skip(res.status() === 404, 'atrativo sem corredor no mock');
    const body = await res.json();
    const lista = (await (await request.get('/api/atrativos/situacao')).json()).situacoes as Record<string, { level: string }>;
    for (const p of body.places as Record<string, unknown>[]) {
      expect(p).not.toHaveProperty('lat');
      expect(p).not.toHaveProperty('latitude');
      expect(['livre', 'movimentado', 'lotado', 'sem_registro', 'fechado']).toContain(p.situation);
      const id = p.placeId as string;
      if (lista[id]) expect(p.situation, id).toBe(lista[id].level);
      expect(typeof p.roadReliable).toBe('boolean');
    }
  });
});

test.describe('servidor de dados fora do ar: falha não é vazio', { tag: '@servidor' }, () => {
  test.afterEach(async ({ request }) => pocketbase(request, 'up'));

  test('API de situação responde 503, não 200 com lista vazia', async ({ request }) => {
    await pocketbase(request, 'down');
    const res = await request.get('/api/atrativos/situacao');
    expect(res.status()).toBe(503);
  });

  test('atrativo que existe não vira 404: página diz indisponível', async ({ page, request }) => {
    await pocketbase(request, 'down');
    const res = await page.goto(`/atrativos/${CEICA}`);
    expect(res?.status()).not.toBe(404);
    await expect(page.getByRole('heading', { name: 'Situação temporariamente indisponível' })).toBeVisible();
    await expect(page.getByText(/Atrativo não encontrado|não tem página pública/)).toHaveCount(0);
  });

  test('página aberta: queda do servidor dispara o aviso e mantém os números', async ({ page, request }) => {
    await page.goto(`/atrativos/${CEICA}`);
    await expect(page.getByText(/^Atualizado às/)).toBeVisible();
    await esperarAtualizacaoAoVivo(page);
    await pocketbase(request, 'down');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByText(/dados de (\d{2}\/\d{2} às )?\d{2}:\d{2} \(sem conexão\)/).first()).toBeVisible();
    await expect(page.getByText(/^Atualizado às/)).toHaveCount(0);
    await expect(page.locator('dt', { hasText: 'Na água agora' }).locator('xpath=following-sibling::dd[1]')).toContainText(
      /^\s*4\s*banhistas/,
    );
  });
});

test.describe('fila honesta: falha de conexão não é código errado', { tag: '@servidor' }, () => {
  test.afterEach(async ({ request }) => pocketbase(request, 'up'));

  test('QR com o servidor fora: "tente de novo", nunca "Grupo não encontrado"', async ({ page, request }) => {
    await pocketbase(request, 'down');
    await page.goto(`/fila/${'a'.repeat(24)}`);
    await expect(page.getByRole('heading', { name: 'Não foi possível consultar agora' })).toBeVisible();
    await expect(page.getByText('Grupo não encontrado')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });

  test('posição já mostrada fica, com "sem conexão desde" no lugar de "atualiza"', async ({ page, request }) => {
    await page.goto('/fila');
    await page.getByLabel('Código do grupo').fill('9');
    await page.getByLabel('Atrativo').selectOption('Fervedouro do Ceiça');
    await page.getByRole('button', { name: 'Ver minha posição' }).click();
    await expect(page.getByText(/Atualiza automaticamente/)).toBeVisible();
    await pocketbase(request, 'down');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByText(/Sem conexão desde \d{2}:\d{2}\. Posição das \d{2}:\d{2}\./)).toBeVisible();
    await expect(page.getByText(/Atualiza automaticamente/)).toHaveCount(0);
    await expect(page.getByText(/Grupo G-009/)).toBeVisible();
  });

  test('sem a lista de atrativos, o formulário explica e oferece nova tentativa', async ({ page, request }) => {
    await pocketbase(request, 'down');
    await page.goto('/fila');
    await expect(page.getByText('Não foi possível carregar a lista de atrativos.')).toBeVisible();
    await pocketbase(request, 'up');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByLabel('Atrativo')).toBeVisible();
  });
});

test.describe('busca: dados fiéis ao que a página mostra', () => {
  test('detalhe tem canonical, JSON-LD sem preço e o horário visível', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/atrativos/${CEICA}$`));
    const raw = await page.locator('script[type="application/ld+json"]').textContent();
    const ld = JSON.parse(raw ?? '{}');
    expect(ld['@type']).toBe('TouristAttraction');
    expect(raw).not.toMatch(/pre[çc]o|price|BRL/i);
    expect(ld.openingHoursSpecification?.[0]?.opens).toBe('08:00:00-03:00');
    // O horário do JSON-LD está na página.
    await expect(page.getByRole('heading', { name: 'Horário de funcionamento' })).toBeVisible();
    await expect(page.getByText('08:00–17:00')).toBeVisible();
  });

  test('sitemap lista os atrativos publicáveis; robots fecha o painel', async ({ request }) => {
    const sm = await request.get('/sitemap.xml');
    expect(sm.status()).toBe(200);
    const xml = await sm.text();
    expect(xml).toContain(`/atrativos/${CEICA}`);
    expect(xml).toContain(`/atrativos/${VELHA}`);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Allow: \/atrativos/);
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
  });
});

test.describe('mapa público: camadas opcionais IBGE e ICMBio sob demanda', () => {
  const geoMock = (nome: string) =>
    JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { nome },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-46.8, -10.6],
                [-46.4, -10.6],
                [-46.4, -10.2],
                [-46.8, -10.2],
                [-46.8, -10.6],
              ],
            ],
          },
        },
      ],
    });

  test('toggles nascem desligados sem fetch prévio, carregam sob demanda ao ligar e removem ao desligar', async ({ page }) => {
    const geoRequests: string[] = [];
    await page.route('**/geo/ibge-municipios-to.geojson', async (route) => {
      geoRequests.push('ibge');
      await route.fulfill({ status: 200, contentType: 'application/geo+json', body: geoMock('Mateiros') });
    });
    await page.route('**/geo/icmbio-uc-jalapao.geojson', async (route) => {
      geoRequests.push('icmbio');
      await route.fulfill({ status: 200, contentType: 'application/geo+json', body: geoMock('ESEC Serra Geral') });
    });

    await page.goto('/atrativos');
    const botaoCamadas = page.getByRole('button', { name: /camadas/i });
    await expect(botaoCamadas).toBeVisible();

    // Nenhuma camada opcional foi buscada ao abrir o mapa.
    expect(geoRequests).toEqual([]);
    await expect(page.getByTestId('public-geo-attribution')).toHaveCount(0);

    await botaoCamadas.click();
    const toggleIbge = page.getByLabel('Malha municipal (IBGE)');
    const toggleIcmbio = page.getByLabel('Unidades de Conservação federais (ICMBio)');
    await expect(toggleIbge).not.toBeChecked();
    await expect(toggleIcmbio).not.toBeChecked();
    expect(geoRequests).toEqual([]);

    // Ligar IBGE dispara fetch sob demanda e exibe atribuição oficial.
    await toggleIbge.check();
    await expect(page.getByTestId('public-geo-attribution')).toContainText('IBGE - Malha Municipal');
    expect(geoRequests).toEqual(['ibge']);

    // Ligar ICMBio dispara fetch sob demanda e soma atribuição oficial.
    await toggleIcmbio.check();
    await expect(page.getByTestId('public-geo-attribution')).toContainText('ICMBio - Limites das UCs Federais');
    expect(geoRequests).toEqual(['ibge', 'icmbio']);

    // Desligar ambas remove a atribuição sem novos fetches.
    await toggleIbge.uncheck();
    await expect(page.getByTestId('public-geo-attribution')).not.toContainText('IBGE - Malha Municipal');
    await expect(page.getByTestId('public-geo-attribution')).toContainText('ICMBio - Limites das UCs Federais');
    await toggleIcmbio.uncheck();
    await expect(page.getByTestId('public-geo-attribution')).toHaveCount(0);
    expect(geoRequests).toEqual(['ibge', 'icmbio']);
  });

  for (const viewport of [{width:390,height:844},{width:1280,height:720}]) { test(`#497 painel contido e legenda sincronizada ${viewport.width}x${viewport.height}`, async ({page}) => { await page.setViewportSize(viewport); await page.goto('/atrativos'); const map=page.locator('.leaflet-container'); await expect(map).toBeVisible(); await page.getByRole('button',{name:/camadas/i}).click(); const panel=page.getByTestId('map-panel'); await expect(panel).toBeVisible(); const mapBox=await map.boundingBox(); const panelBox=await panel.boundingBox(); expect(panelBox!.y+panelBox!.height).toBeLessThanOrEqual(mapBox!.y+mapBox!.height+1); const zoomBox=await page.locator('.leaflet-control-zoom').boundingBox(); expect(zoomBox).not.toBeNull(); const sobrepoe=panelBox!.x<zoomBox!.x+zoomBox!.width&&zoomBox!.x<panelBox!.x+panelBox!.width&&panelBox!.y<zoomBox!.y+zoomBox!.height&&zoomBox!.y<panelBox!.y+panelBox!.height; expect(sobrepoe).toBe(false); await expect(page.locator('.leaflet-control-zoom-in')).toBeVisible(); expect(await panel.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true); await page.waitForTimeout(1500); expect(await page.locator('.leaflet-tile').first().getAttribute('src')).toContain(viewport.width > 600 ? '/10/' : '/8/'); const pane=page.locator('.leaflet-map-pane'); const before=await pane.getAttribute('style'); await page.getByLabel('Malha municipal (IBGE)').check(); await page.getByLabel('Unidades de Conservação federais (ICMBio)').check(); await expect(page.getByTestId('public-geo-attribution')).toBeVisible(); expect(await pane.getAttribute('style')).toBe(before); await page.getByRole('button',{name:/legenda/i}).click(); await expect(page.getByTestId('map-panel')).toContainText('Malha municipal (IBGE)'); await expect(page.getByTestId('map-panel')).toContainText('Unidades de Conservação federais (ICMBio)'); }); } test('erro de fetch em camada opcional exibe aviso sem quebrar o mapa', async ({ page }) => {
    await page.route('**/geo/icmbio-uc-jalapao.geojson', async (route) => {
      await route.fulfill({ status: 500, body: 'erro simulado' });
    });

    await page.goto('/atrativos');
    await page.getByRole('button', { name: /camadas/i }).click();
    await page.getByLabel('Unidades de Conservação federais (ICMBio)').check();
    await expect(
      page.getByText('Não foi possível carregar Unidades de Conservação federais (ICMBio).'),
    ).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
  });
});

test.describe('capa e luz do dia (#507)', () => {
  const luz = async (request: APIRequestContext, estado: 'luz-on' | 'luz-off') =>
    expect((await request.post(`${MOCK_PB}/__e2e/${estado}`)).status()).toBe(204);

  test('capa: foto carregada, porta do viajante na primeira tela e nenhum perfil perdido', async ({ page }) => {
    await page.goto('/');
    const foto = page.getByRole('img', { name: /Dunas alaranjadas/ });
    await expect.poll(() => foto.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
    const porta = page.getByRole('link', { name: 'Ver atrativos agora' });
    await expect(porta).toHaveAttribute('href', '/atrativos');
    await expect(porta).toBeInViewport({ ratio: 1 });
    for (const nome of ['Já tenho senha da fila', 'Pousadas e restaurantes', 'Abrir visão do guia', 'Baixar o app', 'Abrir painel', 'Abrir telão']) {
      await expect(page.getByRole('link', { name: nome })).toBeVisible();
    }
    await expect(page.getByTestId('luz-portal')).toContainText(/pôr do sol|nascer do sol/);
    await semRolagemLateral(page);
  });

  test.describe('com os lugares da faixa publicados', { tag: '@servidor' }, () => {
    test.beforeEach(async ({ request }) => luz(request, 'luz-on'));
    test.afterEach(async ({ request }) => luz(request, 'luz-off'));

    test('primeira foto na primeira tela e destaque segue o relógio do aparelho', async ({ page }) => {
      await page.clock.install({ time: new Date('2027-01-01T18:20:00-03:00') });
      await page.goto('/atrativos');
      const faixa = page.getByTestId('luz-do-dia');
      const agora = faixa.locator('a[data-luz-agora]');
      await expect(agora).toHaveCount(1);
      await expect(agora).toContainText('Pedra Furada');
      await expect(agora).toContainText('No pôr do sol · 18:31');
      await expect(agora.getByRole('img')).toBeInViewport({ ratio: 0.9 });
      await expect(faixa.getByTestId('luz-proximo')).toContainText('11 min');
      await semRolagemLateral(page);

      await page.clock.setFixedTime(new Date('2027-01-01T21:00:00-03:00'));
      await page.clock.runFor(61_000);
      await expect(agora).toHaveCount(0);
      await expect(faixa.getByTestId('luz-proximo')).toContainText('05:4');
    });

    test('sem rede, a faixa avisa que a situação é antiga', async ({ page, context }) => {
      await page.goto('/atrativos');
      const faixa = page.getByTestId('luz-do-dia');
      await expect(faixa.getByText(/sem conexão/)).toHaveCount(0);
      // Rede cortada no navegador, sem busca antes: com page.route, uma resposta
      // boa ainda em curso (ou fora da interceptação) apagava o selo às vezes.
      await context.setOffline(true);
      await expect(faixa.getByText(/dados de (\d{2}\/\d{2} às )?\d{2}:\d{2} \(sem conexão\)/)).toBeVisible();
    });

    test('abre o atrativo e não aparece na aba de hospedagem', async ({ page }) => {
      await page.goto('/atrativos?aba=hospedagem');
      await expect(page.getByTestId('luz-do-dia')).toHaveCount(0);
      await page.goto('/atrativos');
      await page.getByTestId('luz-do-dia').getByRole('link', { name: /Uma subida íngreme/ }).click();
      await expect(page).toHaveURL(/\/atrativos\/rs09rjb3k1ftpb7$/);
    });
  });

  test('sem lugares suficientes a faixa não aparece', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('luz-do-dia')).toHaveCount(0);
  });
});

test.describe('aviso INMET no topo do celular', { tag: '@servidor' }, () => {
  // Hub com aviso vigente: e2e/run.sh sobe um segundo servidor para isso.
  const COM_AVISO = `${process.env.E2E_AVISO_URL ?? 'http://127.0.0.1:3101'}/atrativos`;
  const topo = async (l: Locator) => (await l.boundingBox())!.y;

  test.beforeEach(async ({ request }) => {
    expect((await request.post(`${MOCK_PB}/__e2e/luz-on`)).status()).toBe(204);
  });
  test.afterEach(async ({ request }) => {
    expect((await request.post(`${MOCK_PB}/__e2e/luz-off`)).status()).toBe(204);
  });

  for (const [width, height] of [[390, 844], [1280, 800]] as const) {
    test(`um só aviso visível, no lugar certo em ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(COM_AVISO);
      // getByRole ignora o que está em display:none: conta o que se lê de fato.
      const aviso = page.getByRole('alert').filter({ hasText: 'Aviso INMET' });
      await expect(aviso).toHaveCount(1);
      await expect(aviso).toContainText('Chuvas Intensas (perigo potencial)');
      await expect(aviso).toContainText('Mateiros, Novo Acordo, São Félix do Tocantins');
      await expect(aviso.getByRole('link')).toHaveAttribute('href', 'https://avisos.inmet.gov.br/');

      const luz = page.getByTestId('luz-do-dia');
      const clima = page.getByRole('region', { name: 'Clima na região' });
      await expect(clima).toBeVisible();
      if (width < 768) {
        expect(await topo(aviso)).toBeLessThan(await topo(page.getByRole('heading', { level: 1 })));
        expect(await topo(aviso)).toBeLessThan(await topo(luz));
        await expect(aviso).toBeInViewport({ ratio: 1 });
      } else {
        expect(await topo(aviso)).toBeGreaterThan(await topo(luz));
        await expect(clima.getByRole('alert')).toHaveCount(1);
      }
      await semRolagemLateral(page);
    });
  }

  test('hospedagem e dia sem aviso: nada no topo', async ({ page }) => {
    await page.goto(`${COM_AVISO}?aba=hospedagem`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Aviso INMET')).toHaveCount(0);
    await page.goto('/atrativos');
    await expect(page.getByRole('region', { name: 'Clima na região' })).toBeVisible();
    await expect(page.getByText('Aviso INMET')).toHaveCount(0);
    await expect(page.getByTestId('avisos-topo')).toHaveCount(0);
  });
});
