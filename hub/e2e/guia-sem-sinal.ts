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

/** Dia futuro em Brasília, "2027-01-04": sempre depois do dado que o servidor pôs na página. */
export function diaDeTeste(mais = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + (2 + mais) * 24 * 3600_000);
}

/**
 * Escolhe a hora do último dado e a do relógio do aparelho. Com a hora real, o
 * mesmo teste dizia "hoje" ou "01/01" conforme a hora em que rodava.
 */
export async function dadoERelogio(page: Page, dado: string, relogio: string) {
  const { situacoes } = await (await page.request.get('/api/atrativos/situacao')).json();
  await page.clock.setFixedTime(new Date(`${relogio}-03:00`));
  await page.route('**/api/atrativos/situacao', (r) =>
    r.fulfill({ json: { situacoes, generatedAt: new Date(`${dado}-03:00`).toISOString() } }),
  );
}

/** Primeira visita com a hora do dado e a do aparelho escolhidas; volta com o dado já guardado. */
export async function primeiraVisitaCom(page: Page, dado: string, relogio: string) {
  await dadoERelogio(page, dado, relogio);
  await primeiraVisita(page);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const guardado = await (await caches.open('jalapao-situacao-v1')).match('/api/atrativos/situacao');
        return guardado ? (await guardado.json()).generatedAt : null;
      }),
    )
    .toBe(new Date(`${dado}-03:00`).toISOString());
}
