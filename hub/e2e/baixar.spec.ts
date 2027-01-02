import { readFileSync } from 'node:fs';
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

test('/baixar diz a versão, a data, o tamanho e a soma do arquivo que entrega', async ({ page }) => {
  await page.goto('/baixar');
  await expect(page.getByTestId('apk-versao')).toHaveText('Versão 9.8.7 · publicada em 17 de dez. de 2026 · 92,6 MB');
  await expect(page.getByRole('link', { name: 'Baixar o app (Android)' })).toHaveAttribute(
    'href',
    'https://github.com/rafaloct/jalapao-monitor-v2/releases/download/app-v9.8.7/jalapao-monitor.apk',
  );
  await page.getByText('Conferir se o arquivo chegou inteiro').click();
  await expect(page.getByTestId('apk-sha256')).toHaveText('ab12'.repeat(16));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test.describe('exportar CSV do painel', () => {
  test.beforeEach(async ({ page }) => {
    const payload = {
      token: 'e2e-sessao-sintetica',
      model: { id: 'e2ecoordenacao1', email: 'coord@example.invalid', role: 'coordenador' },
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const url = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:3100');
    await page.context().addCookies([{ name: 'jm_pb_auth', value, domain: url.hostname, path: '/' }]);
    await page.goto('/painel');
    // No celular o botão ficava fora da tela e a página rolava de lado.
    const exportar = page.getByRole('button', { name: 'Exportar CSV' });
    await expect(exportar).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await exportar.click();
  });
  const botao = (page: import('@playwright/test').Page) =>
    page.getByRole('dialog').getByRole('button', { name: 'Visitas (CSV)' });

  test('baixa o arquivo com o registro de teste rotulado', async ({ page }) => {
    const [download] = await Promise.all([page.waitForEvent('download'), botao(page).click()]);
    expect(download.suggestedFilename()).toMatch(/^jalapao_backup_.*\.csv$/);
    const linhas = readFileSync(await download.path(), 'utf-8').trim().split('\n');
    expect(linhas[0]).toMatch(/,Sintetico$/);
    expect(linhas.filter((l) => l.includes('Fervedouro do Ceiça')).every((l) => l.endsWith(',nao'))).toBe(true);
    expect(linhas.find((l) => l.includes('Fervedouro Sintetico E2E'))).toMatch(/,sim$/);
  });

  test('servidor fora: avisa e não gera arquivo vazio', async ({ page }) => {
    await page.route(/collections\/place_visits\/records/, (route) => route.fulfill({ status: 503, body: '{}' }));
    let baixou = false;
    page.on('download', () => (baixou = true));
    await botao(page).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nenhum arquivo foi gerado');
    expect(baixou).toBe(false);
  });
});
