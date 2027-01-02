import { expect, test } from '@playwright/test';
import { PAGINAS, conhecida, copiaPronta, diaDeTeste, primeiraVisita, primeiraVisitaCom, recarregarSemRede } from './guia-sem-sinal';

/** Visão do guia sem sinal: aberta uma vez com internet, continua valendo na estrada. */
const CEICA = 'gc8g1v2cvo6kj82';
const VELHA = 'szmnj01fymt9rxn';

test('recarregar sem rede: abre com o último dado, a hora dele e a lista funcionando', async ({ page, context }) => {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  const dia = diaDeTeste();
  await primeiraVisitaCom(page, `${dia}T12:00:00`, `${dia}T12:10:00`);
  await recarregarSemRede(page, context);

  await expect(conhecida(page).getByRole('status')).toContainText('Sem conexão. Dados de hoje às 12:00.');
  await expect(conhecida(page)).toContainText('Fila em 1 atrativo');
  await expect(page.getByText(/Atualizado às/)).toHaveCount(0);
  await expect(page.getByText('Resumo de agora')).toHaveCount(0);

  const lista = page.getByRole('region', { name: 'Todos os atrativos' });
  await page.getByLabel('Buscar por nome').fill('ceica');
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  // O filtro vai para a URL: recarregar com ele abre a mesma cópia.
  await page.reload();
  await expect(page.getByLabel('Buscar por nome')).toHaveValue('ceica');
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  expect(erros).toEqual([]);
});

test('sinal de volta: atualiza sozinho, sem recarregar', async ({ page, context, request }) => {
  const dados = await (await request.get('/api/atrativos/situacao')).json();
  Object.assign(dados.situacoes[VELHA], { level: 'lotado', occupancy: 40, limit: 40, queueGroups: 3, queuePax: 21 });
  await primeiraVisita(page);
  await recarregarSemRede(page, context);
  await expect(conhecida(page)).toBeVisible();

  await page.route('**/api/atrativos/situacao', (r) =>
    r.fulfill({ json: { ...dados, generatedAt: new Date().toISOString() } }),
  );
  await context.setOffline(false);
  const resumo = page.getByRole('region', { name: 'Resumo de agora' });
  await expect(resumo).toContainText('Fila em 2 atrativos');
  await expect(resumo).toContainText(/Atualizado às \d{2}:\d{2}/);
  await expect(page.getByText(/Sem conexão/)).toHaveCount(0);
});

test('vale o último dado recebido com a página aberta, não o da hora em que ela foi guardada', async ({ page, context, request }) => {
  const dados = await (await request.get('/api/atrativos/situacao')).json();
  Object.assign(dados.situacoes[VELHA], { level: 'lotado', occupancy: 40, limit: 40, queueGroups: 3, queuePax: 21 });
  await primeiraVisita(page);
  await page.route('**/api/atrativos/situacao', (r) =>
    r.fulfill({ json: { ...dados, generatedAt: new Date().toISOString() } }),
  );
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await expect(page.getByRole('region', { name: 'Resumo de agora' })).toContainText('Fila em 2 atrativos');
  await page.unroute('**/api/atrativos/situacao');
  await recarregarSemRede(page, context);
  await expect(conhecida(page)).toContainText('Fila em 2 atrativos');
  await expect(conhecida(page)).toContainText('21 pessoas');
});

test('dia do dado: muda à meia-noite de Brasília, não à de UTC', async ({ page, context }) => {
  const dia = diaDeTeste();
  const [, mes, d] = dia.split('-');
  const selo = conhecida(page).getByRole('status');
  // Dez minutos entre o dado e o relógio, com a meia-noite no meio: outro dia.
  await primeiraVisitaCom(page, `${dia}T23:54:00`, `${diaDeTeste(1)}T00:04:00`);
  await recarregarSemRede(page, context);
  await expect(selo).toContainText(`Sem conexão. Dados de ${d}/${mes} às 23:54.`);

  // Um minuto antes da virada ainda é hoje, e em UTC já é o dia seguinte.
  await page.clock.setFixedTime(new Date(`${dia}T23:59:00-03:00`));
  await page.reload();
  await expect(selo).toContainText('Sem conexão. Dados de hoje às 23:54.');
});

test('dado de ontem traz o dia, e a oferta vencida some', async ({ page, context }) => {
  await primeiraVisita(page);
  await expect(page.getByRole('heading', { name: 'Almoço hoje' })).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.now() + 24 * 3600_000));
  await recarregarSemRede(page, context);
  await expect(conhecida(page).getByRole('status')).toContainText(/Dados de \d{2}\/\d{2} às \d{2}:\d{2}/);
  await expect(page.getByRole('heading', { name: 'Almoço hoje' })).toHaveCount(0);
  await expect(page.getByText('Sem oferta válida no último dado recebido.')).toBeVisible();
});

for (const [idioma, botao, senha, aviso, inicio] of [
  ['pt', null, 'Consultar senha de um grupo', 'precisa de internet', /Início/],
  ['en', 'Inglês', 'Look up a group’s ticket', 'needs internet', /Home/],
  ['es', 'Espanhol', 'Consultar el turno de un grupo', 'necesita internet', /Inicio/],
] as const) {
  test(`o que exige internet avisa e não sai da página (${idioma})`, async ({ page, context }) => {
    await primeiraVisita(page);
    if (botao) {
      await page.getByRole('button', { name: botao, exact: true }).click();
      await expect(page.getByRole('link', { name: senha })).toBeVisible();
      // A troca de idioma apaga as cópias; a do guia precisa voltar, já traduzida.
      await expect
        .poll(() =>
          page.evaluate(async ([c, s]) => (await (await (await caches.open(c)).match('/guia'))?.text())?.includes(s) ?? false, [PAGINAS, senha]),
        )
        .toBe(true);
    }
    await recarregarSemRede(page, context);
    for (const nome of [senha, inicio]) {
      await page.getByRole('link', { name: nome }).click();
      await expect(page.getByText(aviso)).toBeVisible();
      await expect(page).toHaveURL(/\/guia$/);
      await page.getByRole('button', { name: /Fechar aviso|Close notice|Cerrar aviso/ }).click();
      await expect(page.getByText(aviso)).toHaveCount(0);
    }
  });
}

test('aparelho se diz conectado e nada passa: trocar de idioma traduz, não recarrega e não perde a cópia', async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true }));
  await primeiraVisita(page);
  await recarregarSemRede(page, context);
  await expect(conhecida(page)).toBeVisible();
  // Marca na janela: some se a página recarregar por conta própria.
  const marcar = () => page.evaluate(() => { (window as { marca?: boolean }).marca = true; });
  const marcada = () => page.evaluate(() => (window as { marca?: boolean }).marca === true);
  await marcar();

  await page.getByRole('button', { name: 'Inglês', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Guide view' })).toBeVisible();
  await page.getByRole('link', { name: 'Look up a group’s ticket' }).click();
  await expect(page.getByText('needs internet')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await marcada()).toBe(true);

  // A cópia está em português e a escolha é inglês: abre traduzida, sem laço.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Guide view' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Last known status' })).toBeVisible();
  await marcar();
  await page.waitForTimeout(1500);
  expect(await marcada()).toBe(true);
});

test('fichas nunca abertas funcionam sem rede; a que faltou explica e volta ao guia', async ({ page, context }) => {
  await primeiraVisita(page);
  await expect(page.getByText('Pronto para a estrada: 3 fichas guardadas neste aparelho.')).toBeVisible({ timeout: 15_000 });
  const lista = page.getByRole('region', { name: 'Todos os atrativos' });
  await page.evaluate(async ([c, u]) => (await caches.open(c)).delete(u), [PAGINAS, `/atrativos/${VELHA}?de=guia`]);
  await recarregarSemRede(page, context);
  await expect(page.getByText('2 de 3 fichas guardadas para usar sem sinal.')).toBeVisible();

  await lista.getByRole('link', { name: /Ceiça/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Ceiça/ })).toBeVisible();
  await expect(page.getByText(/\(sem conexão\)/).first()).toBeVisible();
  // O mapa também: o arquivo dele não aparece no HTML da ficha.
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar à visão do guia' }).click();
  await expect(conhecida(page)).toBeVisible();

  await lista.getByRole('link', { name: /Cachoeira da Velha/ }).click();
  await expect(page.getByRole('heading', { name: 'Sem conexão com a internet' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar à visão do guia' }).click();
  await expect(conhecida(page)).toBeVisible();
});

test('ficha guardada não envelhece calada: clima diz há quanto tempo foi consultado e oferta vencida sai', async ({ page, context }) => {
  await primeiraVisita(page);
  await expect(page.getByText(/Pronto para a estrada/)).toBeVisible({ timeout: 15_000 });
  await page.clock.setFixedTime(new Date(Date.now() + 5 * 3600_000));
  await context.setOffline(true);
  await page.goto(`/atrativos/${CEICA}?de=guia`);
  await expect(page.getByRole('heading', { level: 1, name: /Ceiça/ })).toBeVisible();
  await expect(page.getByText(/consultado há \d+ h/)).toBeVisible();
  await expect(page.getByText('Almoço hoje')).toHaveCount(0);
});

test('economia de dados: fichas só são guardadas quando a pessoa pede', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true, effectiveType: '4g' }) }),
  );
  await primeiraVisita(page);
  const guardar = page.getByRole('button', { name: /Guardar 3 fichas para usar sem sinal/ });
  await expect(guardar).toBeVisible({ timeout: 10_000 });
  const fichas = () =>
    page.evaluate(async (c) => (await (await caches.open(c)).keys()).filter((r) => r.url.includes('?de=guia')).length, PAGINAS);
  expect(await fichas()).toBe(0);
  await guardar.click();
  await expect(page.getByText(/Pronto para a estrada/)).toBeVisible({ timeout: 15_000 });
  expect(await fichas()).toBe(3);
});

for (const demora of [0, 4_000]) test(`trocar de idioma guarda as fichas de novo, já traduzidas (servidor responde em ${demora} ms)`, async ({ page, context }) => {
  await primeiraVisita(page);
  await expect(page.getByText(/Pronto para a estrada/)).toBeVisible({ timeout: 15_000 });
  // A confirmação do servidor pode chegar depois de as fichas novas começarem.
  await page.route('**/atrativos/offline', async (r) => {
    await new Promise((ok) => setTimeout(ok, demora));
    await r.continue();
  });
  await page.getByRole('button', { name: 'Inglês', exact: true }).click();
  // Até as novas chegarem, não diz que está pronto.
  await expect(page.getByText(/attraction pages (saved )?to use offline/)).toBeVisible();
  await expect(page.getByText(/Ready for the road/)).toHaveCount(0);
  await expect
    .poll(
      () =>
        page.evaluate(
          async ([c, u]) => (await (await (await caches.open(c)).match(u))?.text())?.includes('<html lang="en"') ?? false,
          [PAGINAS, `/atrativos/${VELHA}?de=guia`],
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect(page.getByText('Ready for the road: 3 attraction pages saved on this device.')).toBeVisible({ timeout: 15_000 });
  await context.setOffline(true);
  await page.getByRole('link', { name: /Cachoeira da Velha/ }).click();
  await expect(page.getByRole('link', { name: 'Back to the guide view' })).toBeVisible();
});

test('sinal cai logo depois de trocar de idioma: as fichas do idioma anterior ainda abrem', async ({ page, context }) => {
  await primeiraVisita(page);
  await expect(page.getByText(/Pronto para a estrada/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Inglês', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Guide view' })).toBeVisible();
  await page.waitForTimeout(700);
  await context.setOffline(true);
  await page.goto(`/atrativos/${VELHA}?de=guia`);
  await expect(page.getByRole('heading', { level: 1, name: /Cachoeira da Velha/ })).toBeVisible();
});

test('senha: aberta com sinal e enviada sem sinal, avisa e a volta ao guia funciona', async ({ page, context }) => {
  await primeiraVisita(page);
  await page.getByRole('link', { name: 'Consultar senha de um grupo' }).click();
  await page.getByLabel('Código do grupo').fill('9');
  await page.getByLabel('Atrativo').selectOption({ index: 1 });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Ver minha posição' }).click();
  await expect(page.getByText(/conex|internet/i).first()).toBeVisible();
  await page.getByRole('link', { name: 'Voltar à visão do guia' }).click();
  await expect(conhecida(page)).toBeVisible();
});

test('versão nova do site não fica presa atrás da cópia antiga', async ({ page, context }) => {
  await primeiraVisita(page);
  const por = (html: string) =>
    page.evaluate(
      async ([c, h]) => (await caches.open(c)).put('/guia', new Response(h, { headers: { 'content-type': 'text/html' } })),
      [PAGINAS, html],
    );
  await por('<!doctype html><html><body><h1>Versão antiga</h1></body></html>');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Visão do guia' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(async (c) => (await (await (await caches.open(c)).match('/guia'))!.text()).includes('Versão antiga'), PAGINAS))
    .toBe(false);
  await recarregarSemRede(page, context);
  await expect(conhecida(page)).toBeVisible();
});

test('cópia que faltou é pedida de novo com a página aberta', async ({ page }) => {
  await primeiraVisita(page);
  await page.evaluate(async (c) => (await caches.open(c)).delete('/guia'), PAGINAS);
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await copiaPronta(page, '/guia');
});

test('arquivos de versões antigas saem do cache sem levar os que a cópia usa', async ({ page, context }) => {
  await primeiraVisita(page);
  // As fichas guardadas em segundo plano também limpam o cache: primeiro elas terminam.
  await expect(page.getByText(/Pronto para a estrada/)).toBeVisible({ timeout: 15_000 });
  const antigos = () =>
    page.evaluate(async () =>
      (await (await caches.open('jalapao-estaticos-v1')).keys()).filter((r) => r.url.includes('/versao-antiga-')).length,
    );
  await page.evaluate(async (c) => {
    const estaticos = await caches.open('jalapao-estaticos-v1');
    for (const r of await estaticos.keys()) await estaticos.delete(r);
    for (let i = 0; i < 210; i++) await estaticos.put(`/_next/static/chunks/versao-antiga-${i}.js`, new Response(''));
    await (await caches.open(c)).delete('/guia');
  }, PAGINAS);
  expect(await antigos()).toBe(210);
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await copiaPronta(page, '/guia');
  await expect.poll(antigos).toBe(0);
  await recarregarSemRede(page, context);
  await expect(conhecida(page)).toBeVisible();
});

test('/atrativos continua abrindo sem rede, com o selo do dado', async ({ page, context }) => {
  await page.goto('/atrativos');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await copiaPronta(page, '/atrativos');
  await recarregarSemRede(page, context);
  await expect(page.getByText(/dados de (\d{2}\/\d{2} às )?\d{2}:\d{2} \(sem conexão\)/).first()).toBeVisible();
  await expect(page.getByText('Cachoeira da Velha').first()).toBeVisible();
  await page.goto('/atrativos/termos');
  await expect(page.getByRole('heading', { name: 'Sem conexão com a internet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voltar à visão do guia' })).toHaveCount(0);
});
