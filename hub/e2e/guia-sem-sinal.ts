import { expect, type BrowserContext, type Page } from '@playwright/test';

/** Passos comuns dos testes do guia sem sinal. */
export const PAGINAS = 'jalapao-atrativos-v2';

/** Espera a cópia de uma página (com os arquivos dela) existir. */
export async function copiaPronta(page: Page, url: string) {
  await expect
    .poll(() => page.evaluate(async ([c, u]) => Boolean(await (await caches.open(c)).match(u)), [PAGINAS, url]), { timeout: 15_000 })
    .toBe(true);
}

/** Chega pelo portal, como o guia: navegação interna, que o worker não vê como página. */
export async function primeiraVisita(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Abrir visão do guia' }).click();
  await expect(page.getByRole('region', { name: 'Resumo de agora' })).toBeVisible();
  await copiaPronta(page, '/guia');
}

export async function recarregarSemRede(page: Page, context: BrowserContext) {
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

export const conhecida = (page: Page) => page.getByRole('region', { name: 'Última situação conhecida' });
