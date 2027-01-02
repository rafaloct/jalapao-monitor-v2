import { defineConfig, devices } from '@playwright/test';

// Testes de navegador das páginas do turista contra o PocketBase falso
// (e2e/mock-pb.mjs). Rodar com `npm run e2e` (e2e/run.sh sobe tudo).
// E2E_CHAIN=1 (e2e/run-cadeia.sh): só o spec da cadeia, contra o PocketBase
// LOCAL de teste com schema real. Sem ela: só os specs do mock.
const chain = process.env.E2E_CHAIN === '1';

export default defineConfig({
  testDir: './e2e',
  testMatch: chain ? 'cadeia.spec.ts' : '**/*.spec.ts',
  testIgnore: chain ? [] : ['cadeia.spec.ts'],
  timeout: 30_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3100',
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: chain
    ? [{ name: 'celular', use: { browserName: 'chromium' } }]
    : [
        { name: 'celular', testIgnore: ['cadeia.spec.ts', 'i18n.spec.ts'], grepInvert: /@servidor/, use: { browserName: 'chromium' } },
        // Quem derruba, atrasa ou muda os dados do PocketBase falso (POST /__e2e/…)
        // leva a marca `@servidor`: ele é um só, e em paralelo o teste de um
        // arquivo via o servidor caído pelo de outro. Aqui vai um de cada vez.
        { name: 'servidor', testIgnore: ['cadeia.spec.ts', 'i18n.spec.ts'], grep: /@servidor/, workers: 1, dependencies: ['celular'], use: { browserName: 'chromium' } },
        // Depois dos outros: eles ligam e desligam o PocketBase falso, e a
        // varredura de idioma precisa do cenário completo do começo ao fim.
        // Sozinho: bash e2e/run.sh --project i18n --no-deps
        { name: 'i18n', testMatch: 'i18n.spec.ts', dependencies: ['celular', 'servidor'], use: { browserName: 'chromium' } },
      ],
});
