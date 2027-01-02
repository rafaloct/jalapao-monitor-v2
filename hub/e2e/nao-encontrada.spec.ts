import { expect, test } from '@playwright/test';

/** Endereço que não existe: status 404 de verdade, no idioma, com saída. */
for (const rota of ['/rota-que-nao-existe', '/painel-antigo/relatorio', '/fila/curto', '/conta/curto']) {
  test(`${rota}: 404 em português, com caminhos que abrem`, async ({ page }) => {
    const res = await page.goto(rota);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Esta página não existe');
    await expect(page.locator('body')).not.toContainText('could not be found');
    for (const href of ['/atrativos', '/fila', '/baixar', '/']) {
      await expect(page.locator(`main a[href="${href}"]`)).toBeVisible();
      expect((await page.request.get(href)).status(), href).toBe(200);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('título da aba e idioma acompanham o navegador', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US', baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto('/rota-que-nao-existe');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page does not exist');
  await expect(page).toHaveTitle('Page not found — Jalapão Monitor');
  await context.close();
});

test('no app do turista a saída fica dentro de /atrativos', async ({ request }) => {
  const res = await request.get('/rota-que-nao-existe', { headers: { host: 'guia.triovia.org' } });
  expect(res.status()).toBe(404);
  const main = /<main[\s\S]*?<\/main>/.exec(await res.text())?.[0] ?? '';
  expect(main).toContain('href="/atrativos"');
  expect(main).not.toContain('href="/baixar"');
});
