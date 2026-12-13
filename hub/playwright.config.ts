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
  projects: [{ name: 'celular', use: { browserName: 'chromium' } }],
});
