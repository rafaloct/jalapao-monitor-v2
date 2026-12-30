import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
// Fonte única do cenário: os mesmos ids que o seed grava no PB local.
import { E2E, PLACES, USERS } from '../../tooling/e2e-chain/fixtures.mjs';

/**
 * E2E da cadeia, elo PocketBase → Hub. Roda SÓ via e2e/run-cadeia.sh, contra o
 * PocketBase LOCAL com schema real (ops/pocketbase/pb_migrations) e o cenário
 * "situacao" de tooling/e2e-chain/seed.mjs. O resultado esperado de cada
 * atrativo está na matriz de docs/operations/E2E_CHAIN.md §6 (linhas H-*).
 *
 * Ao contrário de turista.spec.ts (mock que ignora filtros), aqui os filtros
 * reais do PocketBase (dia BRT, status != "removido", regras de API) contam.
 */

const PB = process.env.E2E_PB_URL || 'http://127.0.0.1:8090';
const A = PLACES.fervedouroA;
const B = PLACES.fervedouroB;

type Situacao = { level: string; occupancy: number; limit: number | null; queueGroups: number; queuePax: number };

/** Minutos desde a meia-noite BRT — o cenário é relativo a "agora". */
function minutosBRT(): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date()).split(':').map(Number);
  return (h % 24) * 60 + m;
}

test.beforeAll(async ({ request }) => {
  // Guarda: só roda contra PB de loopback com o cenário sintético semeado.
  expect(new URL(PB).hostname).toBe('127.0.0.1');
  // Leitura anônima fechada (SEC-3): a guarda entra com a conta sintética.
  const login = await request.post(`${PB}/api/collections/users/auth-with-password`, {
    data: { identity: USERS[0].email, password: USERS[0].password },
  });
  expect(login.ok(), 'gestor sintético não entra no PB local').toBeTruthy();
  const { token } = await login.json();
  const res = await request.get(`${PB}/api/collections/places/records/${A.id}`, {
    headers: { Authorization: token },
  });
  expect(res.ok(), 'PB local sem o cenário — rode via e2e/run-cadeia.sh').toBeTruthy();
});

test.beforeEach(() => {
  // Registros de até 80 min atrás precisam cair no MESMO dia BRT.
  test.skip(minutosBRT() < 90, 'logo após a meia-noite BRT o cenário cruza a virada do dia');
});

async function situacoes(page: Page): Promise<Record<string, Situacao>> {
  const res = await page.request.get('/api/atrativos/situacao');
  expect(res.status()).toBe(200);
  return (await res.json()).situacoes;
}

test.describe('H-1 situação pública (API) = dados semeados no PB real', () => {
  test('cada atrativo com o nível e os números esperados', async ({ page }) => {
    const s = await situacoes(page);
    // Fervedouro A: G-001 na água (legado + espelho em place_visits = 4, não 8);
    // fila G-002 (3) + G-006 (2); G-005 removido não conta.
    expect(s[A.id]).toMatchObject({ level: 'movimentado', occupancy: 4, limit: 10, queueGroups: 2, queuePax: 5 });
    // Fervedouro B: só um grupo na fila há 4 h → esquecido, fora da fila pública.
    if (minutosBRT() >= 250) {
      expect(s[B.id]).toMatchObject({ level: 'sem_registro', occupancy: 0, queueGroups: 0 });
    }
    expect(s[PLACES.cachoeiraA.id]).toMatchObject({ level: 'livre', occupancy: 4, limit: 20, queueGroups: 0 });
    expect(s[PLACES.cachoeiraB.id]).toMatchObject({ level: 'lotado', occupancy: 10, limit: 10 });
    // D-01 virada BRT: grupo "no local" desde ontem 23:30 BRT (02:30 UTC de
    // hoje) não é de hoje. Filtro por meia-noite UTC daria ocupação 2.
    expect(s[PLACES.cachoeiraC.id]).toMatchObject({ level: 'sem_registro', occupancy: 0 });
    // Pousada e restaurante não têm página pública nesta entrega.
    expect(s[PLACES.pousada.id]).toBeUndefined();
    expect(s[PLACES.restaurante.id]).toBeUndefined();
  });
});

test.describe('H-2 páginas do turista', () => {
  test('/atrativos: selo de cada atrativo', async ({ page }) => {
    await page.goto('/atrativos');
    await expect(page.getByRole('link', { name: new RegExp(A.name) })).toContainText('Movimentado');
    await expect(page.getByRole('link', { name: new RegExp(PLACES.cachoeiraA.name) })).toContainText('Livre');
    await expect(page.getByRole('link', { name: new RegExp(PLACES.cachoeiraB.name) })).toContainText('Lotado');
    await expect(page.getByRole('link', { name: new RegExp(PLACES.cachoeiraC.name) })).toContainText('Sem registro recente');
    await expect(page.getByRole('link', { name: new RegExp(PLACES.pousada.name) })).toHaveCount(0);
  });

  test('/atrativos/<fervedouro>: água e fila sem dupla contagem nem removido', async ({ page }) => {
    await page.goto(`/atrativos/${A.id}`);
    const dd = (rotulo: string) => page.locator('dt', { hasText: rotulo }).locator('xpath=following-sibling::dd[1]');
    await expect(dd('Na água agora')).toContainText(/^\s*4\s*banhistas/);
    await expect(dd('Na fila')).toContainText(/^\s*2\s*grupos/);
    await expect(page.getByText('5 pessoas aguardando')).toBeVisible();
  });

  test('/fila/<token>: QR do G-002 mostra 1º da fila', async ({ page }) => {
    const api = await page.request.get(`/api/fila/posicao?token=${E2E.queueToken}`);
    expect(api.status()).toBe(200);
    expect(await api.json()).toMatchObject({ status: 'queued', code: 'G-002', position: 1, groupsAhead: 0 });

    await page.goto(`/fila/${E2E.queueToken}`);
    await expect(page.getByText('Grupo G-002')).toBeVisible();
    await expect(page.getByText(/^Você é o próximo|próximo/i).first()).toBeVisible();
  });

  test('/fila por código: G-006 é o 2º, com 1 grupo (3 pessoas) à frente', async ({ page }) => {
    const api = await page.request.get(`/api/fila/posicao?code=G-006&place=${encodeURIComponent(A.name)}`);
    expect(api.status()).toBe(200);
    expect(await api.json()).toMatchObject({ status: 'queued', code: 'G-006', position: 2, groupsAhead: 1, paxAhead: 3 });
  });

  test('/fila por código: G-005 removido não está na fila', async ({ page }) => {
    const api = await page.request.get(`/api/fila/posicao?code=G-005&place=${encodeURIComponent(A.name)}`);
    const body = await api.json();
    expect(body.status).not.toBe('queued');
  });
});

test.describe('H-3 telão (1920×1080)', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });

  test('quadro: mesma situação da página pública', async ({ page }) => {
    await page.goto('/tv?layout=quadro');
    const linha = (id: string) => page.locator(`li[data-board-row="${id}"]`);
    await expect(linha(A.id)).toContainText(/movimentado/i, { timeout: 15_000 });
    await expect(linha(PLACES.cachoeiraA.id)).toContainText(/livre/i);
    await expect(linha(PLACES.cachoeiraB.id)).toContainText(/lotado/i);
    await expect(linha(PLACES.cachoeiraC.id)).toContainText(/sem registro/i);
    await expect(linha(PLACES.cachoeiraC.id)).not.toContainText(/livre/i);
    await expect(linha(B.id)).not.toContainText(/movimentado/i);
  });
});

test.describe('H-5 PocketBase fora do ar e de volta (N-05)', () => {
  // Para o processo real do PB local (dados preservados) e o retoma.
  const PB_SH = path.resolve(__dirname, '../../tooling/e2e-chain/pb-local.sh');
  const pb = (acao: 'pausar' | 'retomar') => execFileSync('bash', [PB_SH, acao], { stdio: 'pipe' });
  test.describe.configure({ mode: 'serial' });
  test.afterEach(() => pb('retomar'));

  test('fora: API 503 e página "indisponível", nunca zeros; de volta: mesma situação', async ({ page }) => {
    pb('pausar');
    const fora = await page.request.get('/api/atrativos/situacao');
    expect(fora.status()).toBe(503);
    const res = await page.goto(`/atrativos/${A.id}`);
    expect(res?.status()).not.toBe(404);
    await expect(page.getByRole('heading', { name: 'Situação temporariamente indisponível' })).toBeVisible();

    pb('retomar');
    const s = await situacoes(page);
    expect(s[A.id]).toMatchObject({ level: 'movimentado', occupancy: 4, queueGroups: 2 });
  });
});

test.describe('H-4 painel do coordenador (/painel)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('ocupação por atrativo, inclusive pousada e restaurante', async ({ page }) => {
    // /painel exige login de gestão: entra com a conta sintética do PB local.
    await page.goto('/painel');
    await expect(page).toHaveURL(/\/login\?next=%2Fpainel/);
    await page.getByLabel('E-mail').fill(USERS[0].email);
    await page.getByLabel('Senha').fill(USERS[0].password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/painel$/);
    // As barras por atrativo ficam na aba Capacidade.
    await page.getByRole('navigation', { name: 'Abas do painel' }).getByRole('link', { name: 'Capacidade' }).click();
    const barra = (nome: string) => page.getByRole('progressbar', { name: new RegExp(`^${nome}: \\d+% da capacidade$`) });
    await expect(barra(A.name)).toHaveAttribute('aria-valuenow', '40', { timeout: 20_000 });
    await expect(barra(PLACES.cachoeiraA.name)).toHaveAttribute('aria-valuenow', '20');
    await expect(barra(PLACES.cachoeiraB.name)).toHaveAttribute('aria-valuenow', '100');
    await expect(barra(PLACES.pousada.name)).toHaveAttribute('aria-valuenow', '13');
    await expect(barra(PLACES.restaurante.name)).toHaveAttribute('aria-valuenow', '15');
  });

  test('/painel/fontes: bloqueia anônimo e papel sem acesso, libera gestão autenticada com os 4 manifestos reais', async ({ page }) => {
    // 1. Anônimo é redirecionado para /login preservando next=/painel/fontes.
    await page.goto('/painel/fontes');
    await expect(page).toHaveURL(/\/login\?next=%2Fpainel%2Ffontes$/);

    // 2. Sessão ativa com papel fora de PAINEL_ROLES (ex.: operador) é bloqueada com motivo=papel.
    const baseUrl = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:3101');
    const cookieSemAcesso = Buffer.from(
      JSON.stringify({
        token: 'e2e-token-papel-sem-acesso',
        model: { id: 'e2eoperador0001', email: 'operador-e2e@example.invalid', role: 'operador' },
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    await page.context().addCookies([
      { name: 'jm_pb_auth', value: cookieSemAcesso, domain: baseUrl.hostname, path: '/' },
    ]);
    await page.goto('/painel/fontes');
    await expect(page).toHaveURL(/\/login\?next=%2Fpainel%2Ffontes&motivo=papel$/);
    await page.context().clearCookies();

    // 3. Login real no PocketBase local como coordenador sintético (senha efêmera via E2E_MANAGER_PASSWORD).
    await page.goto('/painel/fontes');
    await expect(page).toHaveURL(/\/login\?next=%2Fpainel%2Ffontes$/);
    await page.getByLabel('E-mail').fill(USERS[0].email);
    await page.getByLabel('Senha').fill(USERS[0].password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/painel\/fontes$/);

    await expect(page.getByRole('heading', { level: 1, name: 'Fontes do mapa' })).toBeVisible();
    await expect(page.getByText('2 públicas · 2 restritas à gestão')).toBeVisible();

    // 4. Catálogo com os 4 cards/manifestos reais, badges de sensibilidade e frescor avaliado.
    const catalogo = page.getByRole('region', { name: 'Catálogo de fontes geoespaciais' });
    const cards = catalogo.locator('article');
    await expect(cards).toHaveCount(4);

    const esperadas = [
      {
        titulo: 'Malha municipal (IBGE)',
        sensibilidade: 'Pública (não sensível)',
        manifesto: '/geo/manifest-ibge.json',
      },
      {
        titulo: 'Unidades de Conservacao (ICMBio)',
        sensibilidade: 'Pública (não sensível)',
        manifesto: '/geo/manifest-icmbio.json',
      },
      {
        titulo: 'Queimadas agregadas (INPE)',
        sensibilidade: 'Sensível · só gestão',
        manifesto: '/geo/manifest-inpe.json',
      },
      {
        titulo: 'Estacoes hidrometeorologicas (ANA)',
        sensibilidade: 'Sensível · só gestão',
        manifesto: '/geo/manifest-ana.json',
      },
    ];

    for (const f of esperadas) {
      const card = catalogo.locator('article', { has: page.getByRole('heading', { level: 2, name: f.titulo }) });
      await expect(card).toBeVisible();
      await expect(card).toContainText(f.sensibilidade);
      await expect(card).toContainText('Camada desligada por padrão');
      await expect(card).toContainText(f.manifesto);
      await expect(card).toContainText(/Vigente|Expirado/);
      await expect(card).not.toContainText('Sem manifesto');
    }

    const cardAna = catalogo.locator('article', {
      has: page.getByRole('heading', { level: 2, name: 'Estacoes hidrometeorologicas (ANA)' }),
    });
    await expect(cardAna).toContainText('18 estações no inventário');
    await expect(cardAna).toContainText('Telemetria indisponível:');
  });
});
