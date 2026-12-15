import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Alcance das funcionalidades do Hub (docs/funcionalidades.json): em cada
 * largura (celular, tablet em retrato, notebook) toda rota do inventário abre
 * e todo link marcado em `links_visiveis` está visível — direto ou depois do
 * botão "Menu". Esconder um link sem alternativa quebra este teste.
 */
interface Func {
  id: string;
  superficie: 'app' | 'hub';
  status: string;
  rota?: string;
  links_visiveis?: string[];
}

const inventario = JSON.parse(readFileSync(join(__dirname, '..', '..', 'docs', 'funcionalidades.json'), 'utf-8')) as {
  funcionalidades: Func[];
};
const hub = inventario.funcionalidades.filter(
  (f) => f.superficie === 'hub' && f.status === 'ativa' && f.rota && !f.rota.includes('['),
);
const LARGURAS = [
  { nome: 'celular', width: 390, height: 844 },
  { nome: 'tablet', width: 800, height: 1280 },
  { nome: 'notebook', width: 1280, height: 800 },
];
const PROTEGIDAS = ['/painel', '/pagamentos'];

/** Sessão de gestão sintética (o middleware só lê o cookie; o mock não valida token). */
async function entrarComoCoordenacao(page: Page) {
  const payload = {
    token: 'e2e-sessao-sintetica',
    model: { id: 'e2ecoordenacao1', email: 'coord@example.invalid', role: 'coordenador' },
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const url = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:3100');
  await page.context().addCookies([{ name: 'jm_pb_auth', value, domain: url.hostname, path: '/' }]);
}

for (const l of LARGURAS) {
  test.describe(`alcance das funcionalidades · ${l.nome} (${l.width}px)`, () => {
    test.use({ viewport: { width: l.width, height: l.height } });

    for (const f of hub) {
      test(`${f.id} em ${f.rota}`, async ({ page }) => {
        if (PROTEGIDAS.some((p) => f.rota!.startsWith(p))) await entrarComoCoordenacao(page);
        const res = await page.goto(f.rota!);
        expect(res?.status() ?? 0, `${f.rota} precisa abrir`).toBeLessThan(400);
        for (const nome of f.links_visiveis ?? []) {
          const link = page.getByRole('link', { name: nome, exact: true }).filter({ visible: true }).first();
          if (!(await link.isVisible())) {
            const menu = page.getByRole('button', { name: /menu/i }).first();
            await expect(menu, `"${nome}" escondido e sem botão Menu em ${l.width}px`).toBeVisible();
            await menu.click();
          }
          await expect(
            page.getByRole('link', { name: nome, exact: true }).filter({ visible: true }).first(),
            `"${nome}" precisa ser alcançável em ${l.width}px`,
          ).toBeVisible();
        }
      });
    }
  });
}
