import { expect, test } from '@playwright/test';

// Polimento de dez/2026: login no visual do portal, plural de verdade na
// visão do guia e na fila. Contra o PocketBase falso (e2e/mock-pb.mjs).

test('/login tem o visual do portal e volta para o Início', async ({ page }) => {
  await page.goto('/login');
  await expect(page).toHaveTitle(/Entrar no painel/);
  await expect(page.getByRole('heading', { name: 'Entrar no painel' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Início/ })).toHaveAttribute('href', '/');
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await expect(page.getByLabel('Senha')).toBeVisible();
  const entrar = page.getByRole('button', { name: 'Entrar' });
  await expect(entrar).toBeVisible();
  const box = await entrar.boundingBox();
  expect(box?.height ?? 0, 'botão com alvo de toque de 48 px').toBeGreaterThanOrEqual(47);
});

test('/guia não usa "(s)" nos contadores', async ({ page }) => {
  await page.goto('/guia');
  await expect(page.getByRole('heading', { name: 'Visão do guia' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('(s)');
});

test('TopBar do /painel não colide em tablet paisagem (1024px) nem notebook (1280px)', async ({ page }) => {
  const payload = {
    token: 'e2e-sessao-sintetica',
    model: { id: 'e2ecoordenacao1', email: 'coord@example.invalid', role: 'coordenador' },
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const url = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:3100');
  await page.context().addCookies([{ name: 'jm_pb_auth', value, domain: url.hostname, path: '/' }]);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/painel');
  await expect(page.getByRole('button', { name: /menu/i })).toBeVisible();
  const brandBox1024 = await page.getByRole('link', { name: /Jalapão Monitor/ }).boundingBox();
  const menuBox1024 = await page.getByRole('button', { name: /menu/i }).boundingBox();
  expect(brandBox1024 && menuBox1024).toBeTruthy();
  expect(brandBox1024!.x + brandBox1024!.width).toBeLessThanOrEqual(menuBox1024!.x);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  const nav = page.getByRole('navigation', { name: 'Seções do painel' });
  await expect(nav).toBeVisible();
  const brandBox1280 = await page.getByRole('link', { name: /Jalapão Monitor/ }).boundingBox();
  const navBox1280 = await nav.boundingBox();
  expect(brandBox1280 && navBox1280).toBeTruthy();
  expect(brandBox1280!.x + brandBox1280!.width).toBeLessThanOrEqual(navBox1280!.x);

  // O último item do menu não pode ficar debaixo de "Início".
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const last = await nav.getByRole('link').last().boundingBox();
    const home = await page.getByRole('link', { name: 'Início', exact: true }).boundingBox();
    expect(last!.x + last!.width, `${width}px`).toBeLessThanOrEqual(home!.x);
  }
});
