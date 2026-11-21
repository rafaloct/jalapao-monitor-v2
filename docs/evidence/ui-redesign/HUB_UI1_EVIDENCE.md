# Evidência UI-1 — Redesign e Otimização do Hub Next.js

- **Data:** 2026-11-21
- **Spec:** [`docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md`](../../design/REDESIGN-UI-JALAPAO-2026-11-21.md)
- **Notas de decisão e teoria:** [`docs/design/NOTES-UI-HUB.md`](../../design/NOTES-UI-HUB.md)

## Capturas Antes × Depois (Chromium Headless, build de produção)

| Superfície | Antes (Baseline) | Depois (Redesign UI-1) |
|---|---|---|
| Desktop (`1440×900`) | [`hub-before-desktop-1440.png`](hub-before-desktop-1440.png) | [`hub-after-desktop-1440.png`](hub-after-desktop-1440.png) |
| Mobile (`390×844`) | [`hub-before-mobile-390.png`](hub-before-mobile-390.png) | [`hub-after-mobile-390.png`](hub-after-mobile-390.png) |

## Verificações executadas

- **Hub TypeScript (`cd hub && npx tsc --noEmit`):** PASS
- **Hub ESLint (`cd hub && npm run lint`):** PASS (`No ESLint warnings or errors`)
- **Hub Build (`cd hub && npm run build`):** PASS (`/` = `29.9 kB`, First Load JS `117 kB` vs baseline `135 kB` / `222 kB`)
- **Taste Skill Performance (`perf.mjs --runs 3`, 1440px + 390px):** PASS (`0 FAIL, 0 WARN`, CLS `0.000`, JS parsed `410.1 KiB`, broken requests `0`, blocking time `0 ms`)
- **Taste Skill Copy (`copy-lint.mjs --kind software`):** PASS (`0 FAIL, 0 WARN`)
- **CI Ratchets Flutter (`analyze_ratchet.sh`, `format_ratchet.sh`, `flutter test test/models`):** PASS (35/35 testes verdes, nenhuma regressão fora do escopo)
- **Integridade de diff (`git diff --check`):** PASS
