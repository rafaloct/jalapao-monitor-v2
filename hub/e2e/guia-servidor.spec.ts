import { expect, test } from '@playwright/test';
import { conhecida, diaDeTeste, primeiraVisita, primeiraVisitaCom, recarregarSemRede } from './guia-sem-sinal';

/**
 * Visão do guia com o servidor de dados fora do ar ou lento. O PocketBase falso
 * é um só para todos os testes, então quem mexe nele leva a marca `@servidor`
 * (playwright.config.ts).
 */
const MOCK_PB = `http://127.0.0.1:${process.env.MOCK_PB_PORT || 8099}`;

test.describe('guia com o servidor de dados fora ou lento', { tag: '@servidor' }, () => {
  test('servidor fora do ar: avisa sem número e "Tentar de novo" recupera', async ({ page, request }) => {
    await request.post(`${MOCK_PB}/__e2e/down`);
    try {
      await page.goto('/guia');
      await expect(page.getByRole('alert').filter({ hasText: 'Situação indisponível agora' })).toBeVisible();
      await expect(page.getByRole('link', { name: /Início/ })).toBeVisible();
    } finally {
      await request.post(`${MOCK_PB}/__e2e/up`);
    }
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('region', { name: 'Resumo de agora' })).toBeVisible();
  });

  test('servidor fora do ar não apaga a cópia com dados', async ({ page, context, request }) => {
    await primeiraVisita(page);
    await request.post(`${MOCK_PB}/__e2e/down`);
    try {
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Situação indisponível agora' })).toBeVisible();
    } finally {
      await request.post(`${MOCK_PB}/__e2e/up`);
    }
    await recarregarSemRede(page, context);
    await expect(conhecida(page)).toContainText('Fila em 1 atrativo');
  });

  test('sinal que conecta e não entrega: a cópia entra em segundos, com a hora do dado', async ({ page, request }) => {
    const dia = diaDeTeste();
    await primeiraVisitaCom(page, `${dia}T12:00:00`, `${dia}T12:10:00`);
    // Daqui em diante a situação também vem do servidor lento.
    await page.unroute('**/api/atrativos/situacao');
    await request.post(`${MOCK_PB}/__e2e/lento`);
    try {
      const inicio = Date.now();
      await page.reload({ waitUntil: 'commit' });
      await expect(conhecida(page).getByRole('status')).toContainText('Dados de hoje às 12:00', { timeout: 9_000 });
      expect(Date.now() - inicio).toBeLessThan(9_000);
    } finally {
      await request.post(`${MOCK_PB}/__e2e/rapido`);
    }
  });
});
