import { expect, test } from '@playwright/test';

// HUB-CAPT-01: página estática /participar e link no rodapé de /fila.

test('/participar responde 200, exibe os dois vídeos configurados e omite formulário e colchetes', async ({
  page,
  request,
}) => {
  const res = await page.goto('/participar');
  expect(res?.status()).toBe(200);

  await expect(
    page.getByRole('heading', {
      level: 1,
      name: /Fila, reserva e caixa no mesmo tablet/,
    }),
  ).toBeVisible();

  await expect(page.locator('form')).toHaveCount(0);
  const bodyText = await page.locator('main').innerText();
  expect(bodyText).not.toContain('[Confirmar');
  expect(bodyText).not.toContain('[canal de contato');
  // Piloto comercial TrioVia: CNPJ visível, nenhum preço publicado.
  expect(bodyText).toContain('70.750.195/0001-72');
  expect(bodyText).toContain('Piloto comercial, com saída combinada');
  expect(bodyText).not.toMatch(/R\$\s*\d/);

  const videos = page.locator('video');
  await expect(videos).toHaveCount(2);

  for (let i = 0; i < 2; i++) {
    const video = videos.nth(i);
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('preload', 'none');
    expect(await video.getAttribute('autoplay')).toBeNull();

    const poster = await video.getAttribute('poster');
    expect(poster).toBeTruthy();
    const posterRes = await request.get(poster!);
    expect(posterRes.status()).toBe(200);

    const src = await video.locator('source').first().getAttribute('src');
    expect(src).toBeTruthy();
    const videoRes = await request.head(src!);
    expect(videoRes.status()).toBe(200);
  }

  await expect(
    page.locator('video source[src="/captacao/cenario_01_fervedouro.mp4"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('video source[src="/captacao/cenario_02_restaurante.mp4"]'),
  ).toHaveCount(1);

  const whatsappLink = page.getByRole('link', {
    name: /Quero participar pelo WhatsApp/,
  });
  await expect(whatsappLink).toBeVisible();
  expect(await whatsappLink.getAttribute('href')).toMatch(
    /^https:\/\/wa\.me\/5563920038724/,
  );

  const emailLink = page.getByRole('link', {
    name: /adm@triovia\.org/,
  });
  await expect(emailLink).toBeVisible();
  expect(await emailLink.getAttribute('href')).toMatch(
    /^mailto:adm@triovia\.org/,
  );
});

test('rodapé de /fila aponta para /participar', async ({ page }) => {
  await page.goto('/fila');
  const ownerLink = page.getByRole('link', {
    name: /É dono de atrativo\? Conheça o sistema/,
  });
  await expect(ownerLink).toBeVisible();
  await expect(ownerLink).toHaveAttribute('href', '/participar');
});
