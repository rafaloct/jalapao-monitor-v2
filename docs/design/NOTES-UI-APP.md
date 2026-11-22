# Notas de Decisão UI-2 — Redesign e Otimização do App Flutter

- **Data:** 2026-11-21
- **Tarefa:** UI-2 (`FILA-AUTO-DESENVOLVIMENTO.md`)
- **Spec:** [`docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md`](REDESIGN-UI-JALAPAO-2026-11-21.md) (seção App Flutter)
- **Base teórica:** [`docs/research/LITERATURE_MAP.md`](../research/LITERATURE_MAP.md)
- **Evidência visual:** [`docs/evidence/ui-redesign/APP_UI2_EVIDENCE.md`](../evidence/ui-redesign/APP_UI2_EVIDENCE.md)

## 1. Divergência de alternativas (brainstorming)

Antes de alterar código em `lib/`, três direções foram avaliadas para o app de tablet em campo (`1280×800` landscape, uso sob sol direto e com luvas):

1. **Direção A — Polimento incremental Material 3:** manter a estrutura atual dos cartões e apenas aumentar fontes e espaçamentos. **Descartada:** não resolve redundância visual nos cartões do fervedouro (`×4` + `4 PAX`), mantém `GestureDetector` sem feedback visual/tátil, preserva sombras pesadas com artefatos escuros e deixa invisíveis os conceitos centrais da literatura (regra explícita de capacidade, próxima troca determinística, giro/pressão).
2. **Direção B — Cockpit Dark de alto contraste:** fundo escuro (`#1E1410`) com acentos claros. **Descartada:** viola a restrição dura da spec (*"SEM trocar paleta terra/fervedouro/capim sobre `JalapaoTheme` existente"*) e prejudica legibilidade em telas reflexivas sob sol direto do Cerrado.
3. **Direção C (Adotada) — Caderno de Campo Tátil:** mantém integralmente os tokens de cor do `JalapaoTheme` (`background #FBE9E7`, `surface #FFFFFF`, `surfaceMuted #F3E0DC`, `outline #8D6E63`, `primaryDeep #9C4A1E`, `secondaryDeep #006064`, `accentDeep #7A5A00`, `textPrimary #3E2723`, `cardQueue #FFCCBC`, `cardWater #B2EBF2`, semáforo `ok/warn/danger/info` WCAG AA ≥4.5:1), elimina sombras turvas em favor de bordas nítidas (`1.5–2.5px`), padroniza tipografia local `Outfit` com números tabulares (`tabularFigures`), substitui gestos silenciosos por `Material` + `InkWell` + `HapticFeedback` com alvos ≥48–64dp e torna explícito o estado operacional em todas as 10 telas.

## 2. Fundamentação teórica aplicada às decisões de UI

Cada escolha estrutural nas telas do app deriva diretamente da literatura mapeada em `docs/research/LITERATURE_MAP.md`:

| Autor / Estudo | Conceito aplicado | Decisão concreta no App (`lib/`) |
|---|---|---|
| **Bollenbach et al. (2024)** — previsão local de ocupação em POI | Ocupação e próximo ciclo **glanceables** (número grande tabular, sem tabela densa) | `OccupancyGaugePill` em `screen_header.dart` exibe `ocupação / capacidade`, percentual, barra e estado semáforo no cabeçalho; `_NextCycleIndicator` em `dashboard_screen.dart` calcula de forma determinística `Próxima troca em ~X min` ou `Ciclo vencido · liberar N pax` a partir do grupo mais antigo na água. |
| **Neubig et al. (2024)** — orientação de visitantes baseada em regras, baixo custo | Operação 100% inteligível por **regras visíveis**, sem depender de ML ou sensores | Fluxo numerado explícito `1. FILA DE ESPERA` → affordance `ÁGUA →` → `2. NA ÁGUA` → `Toque p/ saída`; limiares explícitos (`LIVRE` <80%, `ATENÇÃO` 80–99%, `LOTADO` ≥100%) em `JalapaoTheme.occupancyStatusLabel` e `FieldDirectiveBanner`. |
| **Putjorn et al. (2025, SAFER)** — capacidade de carga dinâmica em áreas naturais | Limite vs. ocupação com cor + ícone semáforo e **diretriz de ação** | `FieldDirectiveBanner` (`lib/widgets/field_status_widgets.dart`) exibe estado e instrução direta (`Entrada liberada · N vagas disponíveis`, `Próximo do limite · controlar entrada de grupos`, `Limite atingido · aguardar saída antes de chamar`); `SessionSelectorScreen` destaca imediatamente locais `LOTADO` e `ATENÇÃO`. |
| **de Almeida et al. (2025)** — calculadora de capacidade física com OSM | Restrição física do atrativo explícita na interface | `PlaceTypeStyle.unitLabel()` unifica unidades físicas reais (`banhistas`, `pessoas`, `hóspedes`, `campistas`, `visitantes`) nos cabeçalhos (`Ciclo de Banho: 20min · Limite: 10 banhistas`), seletores e formulário de cadastro (`place_form_screen.dart`). |
| **Sarigiannidis et al. (2024, 2025)** — contabilidade ambiental + BI para turismo sustentável | Linguagem de gestão (**pressão/giro por visitante**), não métricas de vaidade | `GestorScreen` (aba `MONITORAR`) substituiu o KPI estático "Locais Ativos" por **Ocupação Agora (`occ / cap` + `%`)**, **Pressão Diária / Giro (`X,Y×`)** e **Atenção / Lotados**; `CounterScreen` exibe o cartão `HOJE` + `GIRO DIÁRIO` ao lado do contador. |
| **Alderighi et al. (2025, MONTUR)** — dataset aberto de fluxos turísticos | Honestidade de série e contagem manual sem precisão fictícia | `HistoryScreen` apresenta faixa de resumo factual (`visitantes`, `fila`, `na água`, `concluídos`, `banho médio` ou `--`, `pendentes de sync`) e exibe nome do grupo, cidade de origem e estado real de sincronização em cada cartão. |
| **Jusak et al. (2023)** & **Tzitziou et al. (2024)** — UX sob conectividade irregular e variabilidade de campo | Degradação honesta sob operação offline | `SyncBadge` em `screen_header.dart` exibe pílula legível (`Sync OK` / `N pend.` / `Offline`) com alvo ≥48dp; `OnboardingScreen` e banner de erro de sync reforçam explicitamente que os registros seguem salvos localmente no Hive. |

## 3. Protocolo de crítica visual (Baseline → Iteração 1 → Iteração 2)

Todas as capturas foram renderizadas em `1280×800` (escala `1.0`, tablet landscape alvo do CI Nexus 10 / campo) via harness determinístico (`test/widgets/ui_redesign_capture_test.dart`) carregando as fontes reais do bundle (`Outfit-Regular/SemiBold/Bold.ttf`) e `MaterialIcons-Regular.otf`.

### Baseline (Antes)
Capturas: `app-before-dashboard.png`, `app-before-counter.png`, `app-before-reservations.png`, `app-before-session-selector.png`, `app-before-gestor-monitorar.png`, `app-before-history.png`.

- **Rubrica (a) 3 segundos:** Falha parcial — no `DashboardScreen`, o topo exibia pílula genérica `5 locais | 4 ativos` e 6 ícones soltos; no `CounterScreen`, os nomes dos grupos (`Grupo Jalapão Sul`, `Excursão Dunas`) não apareciam nas linhas; no `HistoryScreen`, todas as linhas diziam apenas `Chegada: HH:mm` sem identificar o grupo.
- **Rubrica (b) Estado inequívoco:** Falhas objetivas —
  1. `DashboardScreen` mostrava `9 / 10` (90%) ainda em azul-petróleo (`secondaryDeep`) em vez de alerta âmbar (`warn`), repetia `×4` e `4 PAX` no mesmo cartão, ocultava `groupName` nos cartões da água e renderizava timer `+3:16` em caixa translúcida lavada sem comando explícito de saída.
  2. `PlaceReservationScreen` usava dois botões gigantes idênticos em verde escuro (`CHECK-IN` na esquerda e `CHECK-OUT` na direita), gerando confusão sob pressa e sol.
  3. `HistoryScreen` invertia a semântica de cores (`NA FILA` em azul e `NA ÁGUA` em âmbar, oposto ao `DashboardScreen`).
- **Rubrica (c) Produto real de campo vs. template:** Sombras pesadas (`elevation: 4/8`) geravam anéis pretos ao redor dos CTAs (`CHEGOU`, `CHECK-IN`, `CHECK-OUT`, `ENTRADA RÁPIDA`, `Aprovar`); `ScreenHeader` não herdava `Outfit` (gerando blocos Ahem em testes de widget); cartões usavam `GestureDetector` sem feedback visual de toque.
- **Rubrica (d) Teoria visível:** Sem diretriz de capacidade (Putjorn), sem próxima troca determinística (Bollenbach), sem giro/pressão diária (Sarigiannidis) e sem unidade física explícita (de Almeida).

### Iteração 1 → Crítica visual e defeitos encontrados nos PNGs
Ao abrir e inspecionar os 6 PNGs da Iteração 1, foram detectados **3 defeitos visuais reais** mais **2 overflows sob fonte larga (`Ahem` / acessibilidade)**:

1. **`app-after-counter.png` — Chips do `PaxSelector` esticados na vertical:** `alignment: Alignment.center` no `AnimatedContainer` fez os 4 chips (`1`, `2`, `4`, `10`) expandirem para a largura total do painel esquerdo em vez de formarem uma linha horizontal compacta.
2. **`app-after-gestor-monitorar.png` — Glifo ausente (`□`) na fonte `Outfit`:** o caractere Unicode `≥` em `"Locais em ≥80% da capacidade"` não existe no arquivo `assets/fonts/Outfit-*.ttf`, renderizando um quadrado tofu `□`.
3. **`app-after-gestor-monitorar.png` — Sobreposição do FAB `"Novo Local"`:** o botão flutuante no canto inferior direito cobria parcialmente o chip `Giro` e a barra da linha `Loja Capim Dourado`.
4. **Overflow sob fonte larga (`flutter test` padrão com Ahem):** o `Row` de badges em `_WaterCard` (`dashboard_screen.dart`) e o `Row` `[-] 1 / 25 [+]` em `PaxSelector` (`pax_selector.dart`) estouravam em 28px e 4.5px sob métricas de fonte larga.

### Iteração 2 (Final) — Correções e verificação
- **Correções aplicadas:**
  - `PaxSelector`: substituído `alignment: Alignment.center` por `Center(widthFactor: 1, heightFactor: 1, child: ...)` nos chips rápidos (agora em linha horizontal limpa `[1] [2] [4] [10]` com ≥48dp) e `Flexible` + `FittedBox(fit: BoxFit.scaleDown)` no contador central `1 / 25`.
  - `GestorScreen`: substituído `≥80%` por `"Locais com 80% ou mais da capacidade"` (zero glifos ausentes) e movido o CTA `Novo Local` (`Icons.add_location_alt`) para `AppBar.actions` (zero sobreposição em todas as 3 abas, preservando o finder do E2E).
  - `DashboardScreen`: trocado `Row` de badges de `_WaterCard` por `Wrap(spacing: 8, runSpacing: 6)` para suportar escalas de fonte maiores sem overflow.
- **Veredicto final na rubrica (6 telas inspecionadas em PNG):**
  - **(a) 3 segundos:** PASS — operador lê imediatamente atrativo, limite, ocupação, diretriz, fila ordenada e próxima troca.
  - **(b) Estado inequívoco:** PASS — `9 / 10 ATENÇÃO · 90%`, `+3:15 CHAMAR SAÍDA` sólido em vermelho, `CHECK-IN` (verde) distinto de `CHECK-OUT` (azul fervedouro), `ENTROU` (azul) distinto de `SAIU` (vermelho), cores do `HistoryScreen` alinhadas ao `DashboardScreen`.
  - **(c) Produto real de campo:** PASS — paleta Cerrado preservada 100%, contraste WCAG AA validado, alvos ≥48–64dp, `InkWell` + `HapticFeedback`, zero emojis, zero sombras turvas, zero glifos quebrados.
  - **(d) Teoria visível:** PASS — Bollenbach, Neubig, Putjorn/SAFER, de Almeida, Sarigiannidis, MONTUR e Jusak/Tzitziou materializados em componentes concretos.

## 4. Otimização medida (Antes vs. Depois)

| Métrica | Antes (Baseline) | Depois (Iteração 2) | Impacto |
|---|---:|---:|---|
| `flutter analyze` (UI: `lib/screens`, `lib/widgets`, `lib/theme`, `lib/main.dart`) | 11 achados (2 warnings, 9 infos) | **0 achados** | **-100%** |
| `flutter analyze` (repositório total, baseline CI = 112) | 18 achados (0 erros) | **7 achados (0 erros)** | **-61,1%** |
| `dart format` ratchet (`format_ratchet.sh`) | 0 arquivos fora do baseline | **0 arquivos fora do baseline** | **PASS** |
| `pubspec.lock` (`lock_check.sh`) | Imutável | **Imutável** | **PASS** |
| Rebuilds de tela inteira por timer em `DashboardScreen` | **60 rebuilds/min** (`setState` 1Hz no `Scaffold` inteiro, mesmo com tela vazia) | **0 rebuilds/min da tela** (`ValueNotifier<DateTime>` isolado, só dispara com visitas/erro ativos e atualiza apenas badges de tempo) | **-100% full-tree** |
| Rebuilds de tela inteira por timer em `PlaceReservationScreen` | **2 rebuilds/min** (`setState` 30s na tela inteira) | **0 rebuilds/min da tela** (`ValueNotifier<DateTime>` isolado) | **-100% full-tree** |
| Rebuilds do `HomeRouter` (`lib/main.dart`) | A cada `notifyListeners()` de `VisitProvider` ou `PlaceProvider` | Granular via `context.select` (somente troca de `isConfigured`/sessão/status/tipo) | **Isolado** |
| Alocação de `ThemeData` + fontes no boot offline | Reconstruía `ThemeData` e 16 chamadas `GoogleFonts.outfit()` a cada acesso | `ThemeData` em cache (`static final`) + `Outfit` registrada via `pubspec.yaml` (`assets/fonts/`) + `allowRuntimeFetching = false` | **Zero HTTP no boot** |
| Vazamento de `TextEditingController` em diálogos | Controllers de `DashboardScreen`, `CounterScreen`, `PlaceReservationScreen` não eram descartados | `.dispose()` garantido no `.then(...)` de cada `showDialog` | **Corrigido** |
| Suíte `flutter test` | 76/76 PASS | **82/82 PASS** (+6 testes de widget/estados críticos de campo) | **+6 testes** |
