import { defineConfig, devices } from '@playwright/test';

// Testes de navegador das páginas do turista contra o PocketBase falso
// (e2e/mock-pb.mjs). Rodar com `npm run e2e` (e2e/run.sh sobe tudo).
export default defineConfig({
  testDir: './e2e',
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
