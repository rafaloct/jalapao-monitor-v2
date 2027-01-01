import { expect, test, type Page } from '@playwright/test';

// As quatro logos e o crédito aparecem e carregam em todas as páginas, não
// só no telão, em celular e desktop. Contra o PocketBase falso.

const CREDITO = 'Idealizado, pesquisado e mantido por Rafael, Cleiton, Juliana — TrioVia';
const LOGOS = ['fapt.png', 'neruds-horizontal.png', 'triovia-horizontal.svg', 'uft.png'];

async function marcasCarregadas(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.images)
          .filter((i) => i.getAttribute('src')?.startsWith('/brand/') && i.complete && i.naturalWidth > 0)
          .map((i) => i.getAttribute('src')!.replace('/brand/', ''))
          .filter((s) => !s.startsWith('loader-'))
          .sort(),
      ),
    )
    .toEqual(LOGOS);
}

const ROTAS = ['/', '/atrativos', '/atrativos/privacidade', '/guia', '/baixar', '/fila', '/login', '/participar', '/cadastro-atrativo'];

for (const width of [360, 1366]) {
  for (const rota of ROTAS) {
    test(`${rota} em ${width}px mostra as logos e um crédito`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(rota);
      await marcasCarregadas(page);
      await expect(page.getByText(CREDITO)).toHaveCount(1);
      await expect(page.getByText(CREDITO)).toBeVisible();
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sobra, 'sem rolagem horizontal').toBeLessThanOrEqual(0);
    });
  }

  test(`detalhe do atrativo em ${width}px mostra as logos e um crédito`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/atrativos');
    const href = await page.locator('#lista a[href^="/atrativos/"], ul a[href^="/atrativos/"]').first().getAttribute('href');
    await page.goto(href!);
    await marcasCarregadas(page);
    await expect(page.getByText(CREDITO)).toHaveCount(1);
  });

  test(`/tv em ${width}px mantém as logos e mostra o crédito`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/tv');
    await marcasCarregadas(page);
    await expect(page.getByRole('contentinfo').getByText(CREDITO)).toBeVisible();
    // O texto do edital (FAPT/SEPLAN) é obrigatório: o crédito não pode cortá-lo.
    const edital = page.getByText(/Edital nº 02\/2024 FAPT\/SEPLAN/);
    // poll: o esqueleto de carregamento ainda não está no palco de 1920 px.
    await expect.poll(() => edital.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });

  test(`/tv sem palco (place inválido) em ${width}px: crédito e edital cabem na tela`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/tv?place=naoexiste000000');
    await expect(page.getByLabel('Carregando painel TV Kiosk')).toHaveCount(0);
    await marcasCarregadas(page);
    const faixa = page.getByRole('contentinfo');
    for (const texto of [CREDITO, /Edital nº 02\/2024 FAPT\/SEPLAN/]) {
      const box = await faixa.getByText(texto).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
