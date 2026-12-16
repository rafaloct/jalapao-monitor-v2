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
