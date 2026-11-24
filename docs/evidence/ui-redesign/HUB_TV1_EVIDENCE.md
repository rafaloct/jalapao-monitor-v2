# Evidência TV-1 — Modo TV Kiosk no Hub Next.js (`/tv`)

- **Data:** 2026-11-24
- **Tarefa:** TV-1 (`FILA-AUTO-DESENVOLVIMENTO.md`)
- **Notas de decisão e crítica visual:** [`docs/design/NOTES-UI-TV.md`](../../design/NOTES-UI-TV.md)

## Capturas (Chromium Headless, build de produção `next build` + `next start`, Iteração 2)

| Superfície / Modo | Resolução | Captura |
|---|---|---|
| Territorial (`/tv`, bilheteria) — TV Full HD | `1920×1080` | [`tv-territorio-1920.png`](tv-territorio-1920.png) |
| Territorial (`/tv`, bilheteria) — Desktop | `1440×900` | [`tv-territorio-1440.png`](tv-territorio-1440.png) |
| Territorial (`/tv`, bilheteria) — Mobile | `390×844` | [`tv-territorio-mobile-390.png`](tv-territorio-mobile-390.png) |
| Foco atrativo (`/tv?place=plc_buritis`) — TV Full HD | `1920×1080` | [`tv-place-1920.png`](tv-place-1920.png) |
| Foco atrativo (`/tv?place=plc_buritis`) — Desktop | `1440×900` | [`tv-place-1440.png`](tv-place-1440.png) |
| Foco atrativo (`/tv?place=plc_buritis`) — Mobile | `390×844` | [`tv-place-mobile-390.png`](tv-place-mobile-390.png) |
| Movimento reduzido (`prefers-reduced-motion: reduce`) | `1440×900` | [`tv-reduced-motion-1440.png`](tv-reduced-motion-1440.png) |

## Verificações executadas

- **Hub Unit Tests (`cd hub && npm test`):** PASS (`21/21` testes, 4 suites, inclui `tv-metrics.test.ts`)
- **Hub TypeScript (`cd hub && npx tsc --noEmit`):** PASS
- **Hub ESLint (`cd hub && npm run lint`):** PASS (`No ESLint warnings or errors`)
- **Hub Build (`cd hub && npm run build`):** PASS (`/tv` = `10.1 kB`, First Load JS `121 kB`, static prerender 6/6)
- **DOM Audit Headless (`1920`, `1440`, `390`, `320`, `?place=` inválido, `prefers-reduced-motion`):** PASS (`0` console errors, `0` horizontal overflow, números principais `52–64 px ≥ 48 px`, `dotAnim` reduzido para `0.01ms` sob `reduced-motion`)
- **Taste Skill Performance (`perf.mjs --runs 2`, 1440px + 390px):** PASS (`0 FAIL, 0 WARN`, CLS `0.000`, transfer `214.7 KiB`, broken requests `0`)
- **Taste Skill Copy (`copy-lint.mjs --kind software`):** PASS (`0 FAIL, 0 WARN`)
- **CI Ratchets Flutter (`analyze_ratchet.sh`, `format_ratchet.sh`, `flutter test test/models`):** PASS (`50/50` testes verdes, `page.tsx` e `package.json` intocados)
