import { expect, test } from '@playwright/test';

// Entrega 2 (#288): roteiro de instalação, atualização e vinculação dos
// tablets na página /baixar.

test('/baixar apresenta o roteiro completo de instalação e vinculação dos tablets', async ({ page }) => {
  await page.goto('/baixar');
  await expect(page.getByRole('heading', { name: 'App do posto de campo' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Roteiro de instalação e atualização' }),
  ).toBeVisible();

  const main = page.locator('main');
  await expect(main).toContainText('num horário sem fila');
  await expect(main).toContainText('0 pendências');
  await expect(main).toContainText('Sync OK');
  await expect(main).toContainText('Headwind MDM');
  await expect(main).toContainText('Instalar sem análise');
  await expect(main).toContainText('adb install -r');
  await expect(main).toContainText('Nunca desinstale o app nem limpe os dados');
  await expect(main).toContainText('Voltar de versão não funciona');
  await expect(main).toContainText('versão mais nova');
  await expect(main).toContainText('posto-NN');

  const painelLinks = page.getByRole('link', { name: 'aba Tablets do /painel' });
  await expect(painelLinks.first()).toHaveAttribute('href', '/painel#aba-tablets');
});
