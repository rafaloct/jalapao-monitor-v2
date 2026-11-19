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
  -Ptarget=integration_test/baseline_operational_walkthrough_test.dart \
  -Pdart-defines=<base64 k=v>                                        # app APK c/ entrypoint do teste
```

Nota: `-Ptarget` resolve relativo à raiz do projeto Flutter (onde fica
`pubspec.yaml`), não ao diretório `android/` — `../integration_test/...`
falha com "No such file or directory". `-Pdart-defines` aceita uma lista
de pares `k=v` codificados individualmente em base64 e unidos por vírgula
(mesmo formato do `--DartDefines` interno do flutter tool).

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

### Galaxy Tab S8 A12 — `74540c2a` (rerun 2026-11-19, gestor provisionado) — **PASSED**

Reexecução do mesmo walkthrough com `TEST_GESTOR_EMAIL`/`TEST_GESTOR_PASSWORD`
embutidos no APK (`-Pdart-defines`), após o provisionamento da conta sintética
`gestor-e2e@example.invalid` (role `coordenador`, verified) no staging.
Run: **PASSED, 3/3 counters, 196.5s, `OK (1 test)`** — primeira execução verde
ponta a ponta, incluindo o gate da issue #24 que antes falhava deliberadamente.

Evidência curada em `devicefarm/j6-rerun-74540c2a/`:

| Shot | O que prova |
|---|---|
| `shots/01-onboarding.png` | App lançado pelo instrumentation: "Configuração do Tablet" |
| `shots/02-counter-cachoeira-do-formiga.png` | CounterScreen contra dados reais do staging |
| `shots/03-dashboard-fervedouro-beija-flor.png` | Dashboard fervedouro: banhista NA ÁGUA, timer 19:59 |
| `shots/04-gestor-login.png` | Tela "Acesso do Gestor" (email+senha) antes do login |
| `shots/05-gestor-ativos-logado.png` | **Painel do Gestor logado como `gestor-e2e@example.invalid`** — aba ATIVOS com dados reais do staging (4 locais, Cachoeira/Fervedouros) |
| `shots/06-gestor-place-form.png` | FAB "Novo Local" → PlaceFormScreen |
| `shots/07-pos-logout-session-selector.png` | Logout concluído → SessionSelector com os 4 locais reais |
| `Video.mp4` | Gravação integral da sessão no device físico |
| `instrument-log.txt` | `OK (1 test)` — Time: 196.487 |
| `logcat-tail.txt` | `[SCREEN_CAPTURE]: 38_pos_logout_session_selector` → `99_fim_walkthrough` — prova que a seção gestor executou até o fim (o marcador 38 só é emitido dentro do ramo `pendentes != empty`, após login real) |

Verificação da credencial antes do run (read-only):
`POST /api/collections/users/auth-with-password` no staging → 200,
`role:"coordenador"`, `verified:true`, id `eg0oggjhrjfjmbw`.

## Migrations × staging/prod (verificação da linha da fila)

Sonda `GET /api/collections/<col>/records` em 2026-11-19 — 403 "Only
superusers" prova existência com regras null; 404 prova ausência:

| Collection | staging | prod |
|---|---|---|
| `Visitsas` | **existe (403)** | **existe (403)** |
| `fluxo_turistico` | existe (403) | existe (403) |
| `places` | existe, com dados (200) | existe, com dados (200) |

Conclusões:

- **`1791518600_users_role.js`**: já aplicada manualmente no staging
  (campo `role` comprovado na resposta de auth acima). Em **prod** a
  existência do campo não é verificável externamente (sem superuser);
  como o schema de prod veio do mesmo snapshot sem `role`, provavelmente
  também precisa dela — aplicação manual = `#manual` (dados reais).
- **`1794933300_reconcile_drop_visitsas.js`**: **deve rodar em staging e
  prod** — `Visitsas` existe nos dois. A guarda da migration (só drop se
  vazia, senão WARN + skip) torna a aplicação segura; rodará sozinha no
  próximo deploy/restart desde que `1791517999` não bloqueie a sequência.
- **`1791517999_collections_snapshot.js`** (`importCollections(snapshot,
  false)`): desenhada para base nova/CI. Em bases já povoadas ela pode
  falhar no `importCollections` (conflito de campos/regras) — e como as
  migrations rodam em ordem de nome no `serve`, um `1791517999` pendente
  e falhando **bloqueia `1791518600` e `1794933300` a cada boot**. É a
  hipótese mais provável para `role` ter faltado no staging. Não deve ser
  "reexecutada" cegamente: se está falhando, precisa de decisão humana —
  marcar como aplicada em `_migrations` ou ajustar a migration para
  no-op quando o schema já converge (superuser/DB = `#manual`).

## O que NÃO está provado (limites honestos)

- ~~**Walkthrough verde ponta a ponta**~~ — **PROVADO** no run `74540c2a`
  (seção acima).
- **`app_test.dart`**: desatualizado vs. onboarding de 1 campo — precisa de
  manutenção de teste (não é defeito do app: o onboarding atual é o do
  refactor 1.10).
- **Pool "Top Devices"**: não existe device pool AWS-managed acessível via
  `list-device-pools` neste projeto; usados pools privados de 1 device
  (`j3-pixel8pro-1dev`, `j6-tab-s8-1dev`) — mesmo critério do J-3.

## Consumo AWS

9 runs × 1 device: **14.61 device-min totais, 13.06 metered**
(~US$2,25 a US$0,17/min estimado; cap da fila: US$50). Runs SKIPPED não
consomem device-minutes.

| Run | Device | min (metered) |
|---|---|---|
| 63ec4401 / aa43df2b / e0e6003e | — skipped | 0 |
| b0f329cf | Pixel 8 Pro | 0.43 (0.27) |
| 282c45d8 | Pixel 8 Pro | 3.07 (2.82) |
| 1a759914 | Tab S8 | 0.87 (0.59) |
| 1f0e8786 | Tab S8 | 3.11 (2.82) |
| 95b4dbe7 | Tab S8 | 3.14 (2.85) |
| 74540c2a | Tab S8 | 3.99 (3.71) |
