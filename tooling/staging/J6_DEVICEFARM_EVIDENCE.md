# J-6 — integration_test em device físico via AWS Device Farm

Evidência da suíte `integration_test/` do app Flutter
(`br.gov.to.jalapao.jalapao_monitor.staging`) executada em dispositivos
físicos reais contra `https://pb-jalapao-staging.ipexdesenvolvimento.cloud`,
via `aws devicefarm` profile `devicefarm` (us-west-2), projeto `e2e-agents`,
1 device/run — conforme a linha J-6 da fila.

## Plumbing adicionado (versionado)

| Arquivo | Função |
|---|---|
| `android/app/build.gradle.kts` | `testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"` no `defaultConfig`. Sem deps `androidTestImplementation` explícitas: o plugin `integration_test` já expõe `androidx.test`/`junit` via `api()` com `strictly` pins (1.3.0/1.2.0/4.12) — versões próprias quebram a resolução consistente do Gradle. |
| `android/app/src/androidTest/java/.../MainActivityTest.java` | `@RunWith(FlutterTestRunner.class)` + `ActivityTestRule<MainActivity>` + um `@Test` placeholder (ver seção "Modo standard"). Escrito em Java: dex simples para o dex-test-parser. |
| `tooling/staging/devicefarm_instrumentation.sh` | Driver: `create-upload` ANDROID_APP + INSTRUMENTATION_TEST_PACKAGE (+ TEST_SPEC) → `schedule-run` INSTRUMENTATION → poll → `list-artifacts`/download por job. |
| `tooling/staging/devicefarm_instrumentation.spec.yaml` | Test spec de custom environment (`amazon_linux_2023`): executa `adb shell am instrument -r -w` direto, captura screenshots a ~8s durante o teste, `instrument.log`, `logcat-tail.txt` e screenshot final em `Customer Artifacts.zip`. |

Build (skill `jalapao-flutter-emulator-e2e`):

```bash
cd android && ./gradlew app:assembleStagingDebugAndroidTest          # test APK (~8KB)
./gradlew app:assembleStagingDebug \
  -Ptarget=../integration_test/baseline_operational_walkthrough_test.dart \
  -Pdart-defines=<base64 k=v>                                        # app APK c/ entrypoint do teste
```

## Modo standard não funciona com integration_test (achado)

Quatro tentativas de run `INSTRUMENTATION` padrão (sem spec custom):

| Run | Tentativa | Resultado |
|---|---|---|
| `63ec4401` | `MainActivityTest.kt` (Kotlin) | SKIPPED — `PARSING_FAILED` ("signing error", mensagem enganosa) |
| `aa43df2b` | Reescrito em Java | SKIPPED — `PARSING_FAILED` |
| `b0f329cf` | Java + `@Test` placeholder | Executou, mas `OK (0 tests)` — FAILED |
| `e0e6003e` | `--filter` por classe | SKIPPED — `PARSING_FAILED` |

Causa: o dex-test-parser do Device Farm agenda `am instrument -e class
X#metodo` por método JUnit extraído estaticamente. O `FlutterTestRunner`
gera a description dinamicamente (`"Flutter Tests"`), então nenhum filtro
por método casa — com placeholder, o run passa a executar mas reporta
zero testes. Solução: **custom environment** (spec YAML) rodando
`am instrument` sem filtro — caminho documentado pela AWS para Flutter.

## Runs em custom environment

### Pixel 8 Pro A14 — `282c45d8` (baseline walkthrough) — FAILED

Execução real de ~147s do `Jalapão Monitor — Full Walkthrough v2.2`.
Falhas: 2+ `RenderFlex overflowed` em `dashboard_screen.dart` (~l.813,
constraint ~w=471 h<=70 — layout de tablet em tela de phone) + o gate de
credencial gestor abaixo. O app é tablet-oriented; rerodado em tablet.

### Galaxy Tab S8 A12 — `1a759914` (`app_test.dart`) — FAILED

`RangeError` em `app_test.dart:35` aos ~11s: o teste assume 2 `TextField`s
no onboarding (`onboardingFields.at(1)`) e o refactor atual deixou 1.
Teste desatualizado — registrado, não corrigido neste ciclo.

### Galaxy Tab S8 A12 — `1f0e8786` (baseline) — FAILED só no gate gestor

Walkthrough **completo**: 147s, todas as seções até
`[SCREEN_CAPTURE]: 23_history_screen`, **zero overflows** no formato
tablet. Única falha: `TestFailure` deliberado em
`baseline_operational_walkthrough_test.dart:540` — a seção gestor exige
`--dart-define=TEST_GESTOR_EMAIL/PASSWORD` (política da issue #24: não
fingir cobertura sem login real).

### Galaxy Tab S8 A12 — `95b4dbe7` (baseline + loop de screenshots) — FAILED só no gate gestor

Mesma execução com captura de 18 screenshots durante o teste.
Evidência curada em `devicefarm/j6-run-95b4dbe7/`:

| Shot | O que prova |
|---|---|
| `shots/01-onboarding.png` | App lançado pelo instrumentation: "Configuração do Tablet" (TAB-01) |
| `shots/02-counter-cachoeira-do-formiga.png` | CounterScreen contra **dados reais do staging** — Cachoeira do formiga, contador 0/100, botão CHEGOU |
| `shots/03-dashboard-fervedouro-beija-flor.png` | DashboardScreen fervedouro: banhista NA ÁGUA com timer 19:59 (ciclo 20min), 4 locais/1 ativo |
| `shots/04-capacidade-fervedouro.png` | Diálogo "Capacidade do Fervedouro" (ajuste de capacidade) |
| `shots/05-dashboard-pos-ciclo.png` | Pós-ciclo: banhista concluído, "Fervedouro Vazio", diálogo "Trocar local?" |
| `Video.mp4` | Gravação integral da sessão no device físico |
| `instrument-log.txt` / `logcat-tail.txt` | Protocolo de instrumentation + marcadores `SCREEN_CAPTURE` até `23_history_screen` |

Raw de todos os runs (ignorado pelo git): `tooling/staging/devicefarm/raw/`.

## O que NÃO está provado (limites honestos)

- **Walkthrough verde ponta a ponta**: falta `TEST_GESTOR_EMAIL/PASSWORD`
  de uma conta gestor **no PocketBase staging**. `gestor-e2e@example.invalid`
  existe só no PB sintético de CI (`ops/pocketbase/seed_ci.sh`); consulta ao
  staging retorna 400. Provisionar exige admin do PB staging = ação humana
  (registrado na fila como `#manual`). O J-3 já documentava o mesmo limite.
- **`app_test.dart`**: desatualizado vs. onboarding de 1 campo — precisa de
  manutenção de teste (não é defeito do app: o onboarding atual é o do
  refactor 1.10).
- **Pool "Top Devices"**: não existe device pool AWS-managed acessível via
  `list-device-pools` neste projeto; usados pools privados de 1 device
  (`j3-pixel8pro-1dev`, `j6-tab-s8-1dev`) — mesmo critério do J-3.

## Consumo AWS

8 runs × 1 device: **10.62 device-min totais, 9.35 metered**
(~US$1,60 a US$0,17/min estimado; cap da fila: US$50). Runs SKIPPED não
consomem device-minutes.

| Run | Device | min (metered) |
|---|---|---|
| 63ec4401 / aa43df2b / e0e6003e | — skipped | 0 |
| b0f329cf | Pixel 8 Pro | 0.43 (0.27) |
| 282c45d8 | Pixel 8 Pro | 3.07 (2.82) |
| 1a759914 | Tab S8 | 0.87 (0.59) |
| 1f0e8786 | Tab S8 | 3.11 (2.82) |
| 95b4dbe7 | Tab S8 | 3.14 (2.85) |
