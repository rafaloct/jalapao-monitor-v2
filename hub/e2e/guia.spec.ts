import { expect, test } from '@playwright/test';

/** Visão do guia de ponta a ponta: portal → situação → ficha ou senha → volta. */
const CEICA = 'gc8g1v2cvo6kj82';
const VELHA = 'szmnj01fymt9rxn';
const MOCK_PB = `http://127.0.0.1:${process.env.MOCK_PB_PORT || 8099}`;

test('do portal à ficha do atrativo e de volta à visão do guia', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/');
  await page.getByRole('link', { name: 'Abrir visão do guia' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Visão do guia' })).toBeVisible();

  const resumo = page.getByRole('region', { name: 'Resumo de agora' });
  await expect(resumo).toContainText('Fila em 1 atrativo');
  await expect(resumo).toContainText('4 pessoas esperando');
  await resumo.getByRole('link', { name: /Fervedouro do Ceiça/ }).click();
  await expect(page).toHaveURL(new RegExp(`/atrativos/${CEICA}\\?de=guia`));
  await page.getByRole('link', { name: 'Voltar à visão do guia' }).click();
  await expect(page).toHaveURL(/\/guia$/);
  expect(erros).toEqual([]);
});

test('consultar senha leva à fila com volta; quem não veio do guia não vê a volta', async ({ page }) => {
  await page.goto('/guia');
  await page.getByRole('link', { name: 'Consultar senha de um grupo' }).click();
  await expect(page).toHaveURL(/\/fila\?de=guia$/);
  await page.getByRole('link', { name: 'Voltar à visão do guia' }).click();
  await expect(page).toHaveURL(/\/guia$/);
  for (const rota of ['/fila', `/atrativos/${CEICA}`]) {
    await page.goto(rota);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voltar à visão do guia' })).toHaveCount(0);
  }
});

test('atualização ao vivo muda resumo, seção, fila e ordem juntos', async ({ page, request }) => {
  const dados = await (await request.get('/api/atrativos/situacao')).json();
  Object.assign(dados.situacoes[VELHA], { level: 'lotado', occupancy: 40, limit: 40, queueGroups: 3, queuePax: 21 });
  await page.goto('/guia');
  const semRegistro = page.getByRole('region', { name: 'Sem registro recente ou fechados' });
  await expect(semRegistro).toContainText('Cachoeira da Velha');
  // Onde ninguém mediu não se afirma "Sem fila".
  await expect(semRegistro).not.toContainText('Sem fila');

  await page.route('**/api/atrativos/situacao', (r) => r.fulfill({ json: dados }));
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await expect(page.getByRole('region', { name: 'Resumo de agora' })).toContainText('Fila em 2 atrativos');
  await expect(semRegistro).not.toContainText('Cachoeira da Velha');
  const primeira = page.getByRole('region', { name: 'Com registro recente' }).getByRole('listitem').first();
  await expect(primeira).toContainText('Cachoeira da Velha');
  await expect(primeira).toContainText('Lotado');
  await expect(primeira).toContainText('Fila: 3 grupos, 21 pessoas');
});

test('sem rede: mantém os números e diz de que hora são', async ({ page }) => {
  await page.goto('/guia');
  await page.route('**/api/atrativos/situacao', (r) => r.abort());
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  const resumo = page.getByRole('region', { name: 'Resumo de agora' });
  await expect(resumo.getByRole('status')).toContainText('sem conexão');
  await expect(resumo).toContainText('Fila em 1 atrativo');
});

test('filtro fica na URL e sobrevive à ida e volta da ficha', async ({ page }) => {
  await page.goto('/guia');
  const lista = page.getByRole('region', { name: 'Todos os atrativos' });
  await page.getByLabel('Buscar por nome').fill('ceica');
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(page).toHaveURL(/\/guia\?q=ceica$/);
  await lista.getByRole('link', { name: /Ceiça/ }).click();
  await expect(page).toHaveURL(/de=guia/);
  await page.goBack();
  await expect(page.getByLabel('Buscar por nome')).toHaveValue('ceica');
  await expect(lista.getByRole('listitem')).toHaveCount(1);

  await page.getByLabel('Buscar por nome').fill('zzz');
  await expect(lista).toContainText('Nenhum atrativo encontrado');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page).toHaveURL(/\/guia$/);
  await expect(lista).toContainText('Cachoeira da Velha');
});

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

test.describe('sem JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a situação aparece mesmo assim', async ({ page }) => {
    await page.goto('/guia');
    await expect(page.getByText('Fila: 1 grupo, 4 pessoas')).toBeVisible();
    await expect(page.getByText('Carregando a situação dos atrativos…')).toBeHidden();
  });
});

for (const [nome, width, height] of [['celular', 390, 844], ['tablet', 800, 1280], ['notebook', 1440, 900]] as const) {
  test(`alvos de toque de 44 px e sem rolagem lateral (${nome})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/guia');
    await expect(page.getByRole('region', { name: 'Resumo de agora' })).toBeVisible();
    const pequenos = await page.locator('main :is(a, button, input, select):not(.skip-link)').evaluateAll((els) =>
      els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent),
    );
    expect(pequenos).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
