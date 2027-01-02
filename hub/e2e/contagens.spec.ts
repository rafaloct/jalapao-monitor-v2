import { expect, test } from '@playwright/test';

/**
 * O mesmo lugar e o mesmo número em toda tela pública. O PocketBase falso
 * traz um fervedouro de teste (77 pessoas na fila) e uma praia sem aprovação
 * comunitária: nenhum dos dois pode aparecer nem somar.
 */
const FORA = /Sintetico|Prainha Sem Aprovacao/i;

test('lista, guia, fila, mapa e telão concordam sobre quais atrativos existem', async ({ request }) => {
  const json = async (url: string) => (await request.get(url)).json();
  const publicos = Object.keys((await json('/api/atrativos/situacao')).situacoes).sort();
  const tv = await json('/api/tv');

  expect(tv.demo).toBe(false);
  expect(tv.rawPlaces.map((p: { id: string }) => p.id).sort()).toEqual(publicos);
  expect(JSON.stringify(tv)).not.toMatch(FORA);

  const fervedouros = tv.rawPlaces.filter((p: { type: string }) => p.type === 'fervedouro').map((p: { name: string }) => p.name);
  const fila = (await json('/api/fila/locais')).places.map((p: { name: string }) => p.name);
  expect(fila.sort()).toEqual(fervedouros.sort());

  for (const rota of ['/atrativos', '/guia']) {
    const html = await (await request.get(rota)).text();
    expect(html, rota).not.toMatch(FORA);
  }
});

test.describe('telão (1920×1080)', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });

  test('quadro conta só atrativos e o rodapé diz isso; fila de teste não soma', async ({ page, request }) => {
    const { situacoes } = await (await request.get('/api/atrativos/situacao')).json();
    await page.goto('/tv?cenas=quadro');
    const linhas = page.locator('li[data-board-row]');
    await expect(linhas).toHaveCount(Object.keys(situacoes).length, { timeout: 15_000 });
    const rodape = page.locator('main footer').first();
    await expect(rodape).toContainText('Só atrativos');
    await expect(rodape.getByRole('img', { name: '77' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(FORA);
  });

  test('"Com folga agora" não oferece vaga onde ninguém mediu', async ({ page }) => {
    await page.goto('/tv?cenas=pressao');
    await expect(page.getByText('Com folga agora')).toBeVisible({ timeout: 15_000 });
    // Cachoeira da Velha: sem registro hoje, 40 de capacidade.
    await expect(page.locator('main')).not.toContainText('Cachoeira da Velha');
  });

  test('mapa do telão enquadra todos os atrativos com posição', async ({ page }) => {
    await page.goto('/tv?cenas=quadro');
    const mapa = page.locator('.leaflet-container');
    await expect(mapa).toBeVisible({ timeout: 15_000 });
    const { markers } = await (await page.request.get('/api/mapa/atrativos')).json();
    expect(markers.length).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const area = (await mapa.boundingBox())!;
        const pinos = await page.locator('.leaflet-marker-icon').evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return [r.x + r.width / 2, r.y + r.height / 2];
          }),
        );
        return pinos.filter(
          ([x, y]) => x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height,
        ).length;
      })
      .toBeGreaterThanOrEqual(markers.length);
  });
});
