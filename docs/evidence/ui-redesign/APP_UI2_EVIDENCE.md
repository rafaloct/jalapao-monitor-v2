# Evidência UI-2 — Redesign e Otimização do App Flutter

- **Data:** 2026-11-21
- **Spec:** [`docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md`](../../design/REDESIGN-UI-JALAPAO-2026-11-21.md) (seção App Flutter)
- **Notas de decisão, crítica visual e teoria:** [`docs/design/NOTES-UI-APP.md`](../../design/NOTES-UI-APP.md)

## Capturas Antes × Depois (`1280×800`, tablet landscape, fontes `Outfit` + `MaterialIcons` reais)

| Tela operacional | Antes (Baseline) | Depois (Redesign UI-2 — Iteração 2) |
|---|---|---|
| Fervedouro (`DashboardScreen`) | [`app-before-dashboard.png`](app-before-dashboard.png) | [`app-after-dashboard.png`](app-after-dashboard.png) |
| Contador (`CounterScreen` — Cachoeira) | [`app-before-counter.png`](app-before-counter.png) | [`app-after-counter.png`](app-after-counter.png) |
| Reservas (`PlaceReservationScreen` — Restaurante) | [`app-before-reservations.png`](app-before-reservations.png) | [`app-after-reservations.png`](app-after-reservations.png) |
| Seleção de Local (`SessionSelectorScreen`) | [`app-before-session-selector.png`](app-before-session-selector.png) | [`app-after-session-selector.png`](app-after-session-selector.png) |
| Painel do Gestor (`GestorScreen` — Monitorar) | [`app-before-gestor-monitorar.png`](app-before-gestor-monitorar.png) | [`app-after-gestor-monitorar.png`](app-after-gestor-monitorar.png) |
| Histórico Diário (`HistoryScreen`) | [`app-before-history.png`](app-before-history.png) | [`app-after-history.png`](app-after-history.png) |

## Verificações executadas

- **Lock check (`./tooling/ci/lock_check.sh`):** PASS (`pubspec.lock` imutável sob Flutter 3.47.7 / Dart 3.13.5)
- **Analyze ratchet (`./tooling/ci/analyze_ratchet.sh`):** PASS (`achados=7`, baseline `112`, `erros=0`; redução de `18 → 7`, `0` achados em `lib/screens/`, `lib/widgets/`, `lib/theme/` e `lib/main.dart`)
- **Format ratchet (`./tooling/ci/format_ratchet.sh`):** PASS (`0` arquivos fora do baseline)
- **Testes unitários, contraste WCAG AA e widgets (`flutter test`):** PASS (`82/82` testes verdes, incluindo `test/theme/jalapao_theme_contrast_test.dart`, `test/widgets/field_controls_test.dart`, `test/widgets/ui_redesign_capture_test.dart` e `test/models/*`)
- **Integridade de diff (`git diff --check`):** PASS
- **Schema PocketBase / sync / contratos de eventos:** Intocados (zero alterações em `lib/models/`, `lib/services/`, `lib/providers/`, `ops/pocketbase/`, `docs/contracts/`)
