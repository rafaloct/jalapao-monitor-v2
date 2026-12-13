import { expect, test, type Page } from '@playwright/test';

const CEICA = 'gc8g1v2cvo6kj82';
const VELHA = 'szmnj01fymt9rxn';

async function semRolagemLateral(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: window.innerWidth,
  }));
  expect(scroll, 'a página não pode rolar para o lado no celular').toBeLessThanOrEqual(width + 1);
}

test.describe('páginas do turista (celular)', () => {
  test('índice: situação honesta por atrativo e caminho para a fila', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const ceica = page.getByRole('link', { name: /Fervedouro do Ceiça/ });
    await expect(ceica).toContainText('Movimentado');

    // Sem nenhum registro: nunca "Livre" inventado.
    const velha = page.getByRole('link', { name: /Cachoeira da Velha/ });
    await expect(velha).toContainText('Sem registro recente');

    await expect(page.getByRole('link', { name: /Já está na fila/ })).toHaveAttribute('href', '/fila');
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

  test('detalhe: situação na primeira tela, sem rolar a foto (W03)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    const atalho = page.locator('a[href="#situacao"]');
    await expect(atalho).toContainText('Movimentado');
    const box = await atalho.boundingBox();
    const altura = page.viewportSize()?.height ?? 0;
    expect(box, 'selo precisa existir').not.toBeNull();
    expect(box!.y + box!.height, 'selo dentro da primeira tela').toBeLessThanOrEqual(altura);
  });

  test('sem rede, a página avisa que não atualizou e mantém os dados (W12)', async ({ page }) => {
    await page.goto(`/atrativos/${CEICA}`);
    await expect(page.getByText(/^Atualizado às/)).toBeVisible();
    await page.route('**/api/atrativos/situacao', (route) => route.abort());
    // Voltar para a aba força uma atualização imediata.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByText(/Não foi possível atualizar\. Dados de \d{2}:\d{2}/)).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Na água agora' }).locator('xpath=following-sibling::dd[1]')).toContainText(
      /^\s*4\s*banhistas/,
    );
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
    const ceica = page.locator(`li[data-board-row="${CEICA}"]`);
    await expect(ceica).toContainText(/movimentado/i, { timeout: 15_000 });
    await expect(ceica).not.toContainText(/livre/i);
    const velha = page.locator(`li[data-board-row="${VELHA}"]`);
    await expect(velha).toContainText(/sem registro/i);
    await expect(velha).not.toContainText(/livre/i);
  });

  test('sem conexão desde o início: diz isso, sem jargão técnico (W11)', async ({ page }) => {
    await page.route('**://127.0.0.1:8099/**', (route) => route.abort());
    await page.route('**://localhost:8099/**', (route) => route.abort());
    await page.goto('/tv');
    await expect(page.getByRole('heading', { name: 'Sem conexão com o servidor' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('PocketBase')).toHaveCount(0);
  });
});
