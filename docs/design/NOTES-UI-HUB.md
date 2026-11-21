# Notas de Decisão UI-1 — Redesign e Otimização do Hub Next.js

- **Data:** 2026-11-21
- **Tarefa:** UI-1 (`FILA-AUTO-DESENVOLVIMENTO.md`)
- **Spec:** [`docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md`](REDESIGN-UI-JALAPAO-2026-11-21.md) (seção Hub)
- **Base teórica:** [`docs/research/LITERATURE_MAP.md`](../research/LITERATURE_MAP.md)
- **Evidência visual:** [`docs/evidence/ui-redesign/HUB_UI1_EVIDENCE.md`](../evidence/ui-redesign/HUB_UI1_EVIDENCE.md)

## 1. Divergência de alternativas (brainstorming)

Antes de editar código, três direções foram avaliadas para o Hub (`hub/src/`):

1. **Direção A — Console Dark Telemetry:** fundo escuro (`#0F1419`) estilo Grafana/DevOps. **Descartada:** rompe continuidade com a identidade Cerrado (`JalapaoTheme` no app Flutter), prejudica leitura em ambientes claros de coordenação de campo e soa como painel genérico de infraestrutura em vez de governança ambiental.
2. **Direção B — Landing Editorial com dashboard abaixo da dobra:** hero institucional amplo seguido de cartões de resumo. **Descartada:** o coordenador precisa ler lotação, alertas e fila nos fervedouros em menos de 3 segundos ao abrir o painel.
3. **Direção C (Adotada) — Caderno de Campo & Comando Territorial:** console operacional claro de alto contraste WCAG AA, alinhado aos tokens do `JalapaoTheme` (`#FAF6F3` papel/areia, `#FFFFFF` superfícies com linha fina `1px #DDD1CB`, tinta `#2C1B17`, `primaryDeep #9C4A1E`, `secondaryDeep #006064`, semáforo `#1B5E20` / `#8D4E00` / `#B71C1C`), tipografia `Outfit` (títulos) + `Inter` (`tabular-nums`), zero emojis, zero sombras pesadas, zero alertas piscantes.

## 2. Fundamentação teórica aplicada às decisões de UI

Cada decisão estrutural do Hub deriva diretamente da literatura mapeada em `docs/research/LITERATURE_MAP.md`:

| Autor / Estudo | Conceito aplicado | Decisão concreta no Hub (`hub/src/`) |
|---|---|---|
| **Bollenbach et al. (2024)** — previsão local de ocupação em POI | Ocupação e próximo ciclo **glanceables** (número grande + variação) em vez de tabela densa | `TerritoryOverview.tsx` destaca `Ocupação agora` (`104 / 146 vagas · 71%`) com delta da última faixa horária; `FervedouroPipeline.tsx` exibe estimativa determinística de próxima troca baseada no maior tempo na água frente ao ciclo de 20 min. |
| **Neubig et al. (2024)** — orientação de visitantes baseada em regras e baixo custo | Operação 100% explicável por **regras visíveis**, sem depender de ML ou sensores densos | `getOperationalDirective()` em `places-service.ts`, rótulos explícitos (`Regra: lotação >= 100%`, `Regra: ocupação 70–99%`) e pipeline explícito `1. Fila de espera -> 2. Na água agora` com legenda de limiares (`Até 20 min`, `21–30 min`, `Acima de 30 min`). |
| **Putjorn et al. (2025, SAFER)** — capacidade de carga dinâmica em áreas naturais | Capacidade como **limite vs. ocupação** com semáforo e **diretriz de ação** | Cards em `OccupancyGrid.tsx` e faixa prioritária em `TerritoryOverview.tsx` exibem semáforo WCAG AA e instrução operacional direta (*"Redirecionar para Fervedouro Macaúbas (40%)"*, *"Controlar entrada de novos grupos"*, *"Entrada liberada"*). |
| **de Almeida et al. (2025)** — calculadora de capacidade física com OSM | Restrição física do atrativo explícita na interface | Cada atrativo informa limite físico e unidade real (`banhistas`, `pessoas`, `lugares`, `leitos`) e, nos fervedouros, o limite do poço e o ciclo de 20 min no cabeçalho do card. |
| **Sarigiannidis et al. (2024, 2025)** — contabilidade ambiental e BI para turismo sustentável | Linguagem de gestão ambiental (**pressão/giro por visitante**), não métricas de vaidade | Os antigos KPIs estáticos ("Locais Ativos", "Tipos Monitorados") foram substituídos por **Pressão diária (giro)** (`visitantes hoje / capacidade física`, ex. `1,5x` territorial e `4,5x` no Fervedouro Buritis), fila ativa e permanência média. |
| **Alderighi et al. (2025, MONTUR)** — dataset aberto de fluxos turísticos | Honestidade de série temporal sem suavização ou precisão fictícia | `FlowAnalytics.tsx` usa barras horárias discretas (06h–20h BRT) com contagem de registros, rótulo explícito de coleta manual via tablet e estados vazios honestos. |
| **Tzitziou et al. (2024)** & **Jusak et al. (2023)** — variabilidade externa / conectividade irregular | Degradação honesta quando falta sincronização | Banner de conexão degradada em `TerritoryOverview.tsx` esclarece que tablets seguem offline em Hive e que os números exibidos refletem a última coleta sincronizada. |
| **Calvaresi et al. (2021)** — SLR de chatbots em turismo | Postura informativa passiva | `MethodologyFooter.tsx` explicita o escopo informativo passivo sem prometer assistente conversacional nem previsão automatizada. |

## 3. Protocolo de crítica visual (Baseline → Iteração 1 → Iteração 2)

Todas as capturas foram feitas em Chromium headless sobre build de produção (`next build` + `next start`) em `1440×900` (desktop) e `390×844` (mobile), usando um cenário operacional realista baseado nos atrativos reais do PocketBase de staging (`Fervedouro Buritis`, `Fervedouro Beija Flor`, `Fervedouro Macaúbas`, `Cachoeira do Formiga`, `Restaurante Dona Minervina`).

### Baseline (Antes)
Screenshots: [`hub-before-desktop-1440.png`](../evidence/ui-redesign/hub-before-desktop-1440.png) · [`hub-before-mobile-390.png`](../evidence/ui-redesign/hub-before-mobile-390.png)

- **Rubrica (a) 3 segundos:** Falha parcial — topo dominado por 2 métricas de vaidade ("5 Locais Ativos", "3 Tipos Monitorados"); alertas usam `animate-pulse` distrativo sem indicar o que fazer.
- **Rubrica (b) Estado inequívoco:** **Falha grave no mobile 390px** — o grid `grid-cols-[1fr_auto_1fr]` do pipeline de fervedouros corta a coluna `NA ÁGUA` fora da tela; tabelas `Visitas Ativas` e `Histórico` cortam colunas no celular; registros `queued` apareciam erroneamente como `Concluído` no histórico e `convertLegacyVisits` descartava `group_name`.
- **Rubrica (c) Produto real de campo vs. template:** 14+ tipos de emojis espalhados, sombras pesadas (`shadow-lg`), contraste abaixo de WCAG AA (`#FF9800` e `#00ACC1` sobre branco), link `/docs` quebrado (404 no prefetch do Next.js).
- **Rubrica (d) Teoria visível:** Sem giro/pressão ambiental (Sarigiannidis), sem diretriz de redirecionamento (Putjorn), sem estimativa de próximo ciclo (Bollenbach) nem regras explícitas (Neubig).

### Iteração 1 → Crítica visual e achados objetivos
- **O que melhorou de imediato:** Bundle JS da rota `/` caiu de `135 kB` para `29.5 kB` (-78%) ao substituir `recharts` por visualizações SVG/HTML nativas acessíveis; zero emojis; contraste WCAG AA; pipeline de fervedouros e tabela de registros legíveis sem recorte em 390px.
- **Defeitos detectados na inspeção visual dos PNGs e no `perf.mjs`:**
  1. **CLS = `0.251` (FAIL em 1440px no `perf.mjs`):** o estado inicial `loading` era um bloco curto de ~140px, fazendo o `<footer>` saltar para fora do viewport quando o fetch resolvia.
  2. **Eixo X do gráfico horário no mobile 390px:** `hidden sm:inline` diretamente nos filhos do CSS Grid fazia os 8 rótulos pares se agruparem na metade esquerda em vez de alinharem sob suas barras.
  3. **Pills de filtro órfãs no desktop 1440px:** `Restaurantes (1)` caía sozinho para uma segunda linha à direita.
  4. **Mobile 390px:** marca `"Jalapão Monitor"` quebrava em 2 linhas no header; nome `Restaurante Dona Minervina` truncava com reticências; abas `Ativos agora` / `Histórico` empilhavam verticalmente; heatmap semanal sem coluna `Dia` fixa nem dica de rolagem horizontal.

### Iteração 2 (Final) — Correções e verificação
Screenshots: [`hub-after-desktop-1440.png`](../evidence/ui-redesign/hub-after-desktop-1440.png) · [`hub-after-mobile-390.png`](../evidence/ui-redesign/hub-after-mobile-390.png)

- **Correções aplicadas:**
  - `main` com `min-h-[calc(100vh-4rem)]` + skeleton de altura reservada em `PlacesTab.tsx` → **CLS zerado (`0.000` em 1440px e 390px)**.
  - Rótulos do eixo X em `FlowAnalytics.tsx` mantidos dentro de células fixas do grid → alinhamento exato sob cada barra em 390px; coluna `Dia` sticky + dica mobile no heatmap; rótulos visíveis (`Tipo` e `Atrativo`) nos `<select>` (corrige `field-label`).
  - Header compacto em linha única em 390px (`TopBar.tsx`), `.skip-link` sem `left: -9999px` (usa `clip-path: inset(50%)` + `min-height: 44px`), filtros em linha única no desktop (`OccupancyGrid.tsx`), abas segmentadas lado a lado no mobile (`VisitsLedger.tsx`), espaços indivisíveis (`20&nbsp;min`, `30&nbsp;min`) em `FervedouroPipeline.tsx`.
- **Veredicto na rubrica:**
  - **(a) 3s:** PASS — em 1440px e 390px o coordenador lê carga territorial, fila, pressão diária e ação imediata acima da dobra.
  - **(b) Estado inequívoco:** PASS — fila → água, semáforo e registros ativos/históricos legíveis sem corte em desktop e mobile; bug `queued → Concluído` corrigido.
  - **(c) Produto de campo real:** PASS — identidade Cerrado coerente com o app Flutter, zero emojis, copy operacional limpa (`copy-lint.mjs`: `0 FAIL, 0 WARN`).
  - **(d) Teoria visível:** PASS — Bollenbach, Neubig, Putjorn/de Almeida, Sarigiannidis, MONTUR, Tzitziou e Calvaresi refletidos em componentes concretos.

## 4. Otimização medida (Antes vs. Depois)

Medições executadas localmente sobre build de produção (`next build`, `perf.mjs --runs 3` com Chromium headless):

| Métrica | Antes (Baseline) | Depois (Iteração 2) | Variação |
|---|---:|---:|---:|
| Next.js Route `/` JS | 135 kB | **29.9 kB** | **-77,9%** |
| Next.js First Load JS | 222 kB | **117 kB** | **-47,3%** |
| Transfer total (gzip, `perf.mjs`) | 310.3 KiB | **230.3 KiB** | **-25,8%** |
| JS parseado (`perf.mjs`) | 768.2 KiB (WARN) | **410.1 KiB (PASS)** | **-46,6%** |
| Requisições na carga | 39 | **27** | **-30,8%** |
| Requisições quebradas | 1 (`FAIL`, `/docs` 404) | **0 (`PASS`)** | **Corrigido** |
| Fontes | 1 família / 1 arquivo (47.6 KiB) | 2 famílias (`Inter` + `Outfit`) / 2 arquivos (79.4 KiB, `PASS`) | Dentro do orçamento (`≤4` arquivos / `≤160 KiB`) |
| Long tasks / Blocking time | 3–4 tasks / 171–172 ms | **0 tasks / 0 ms** | **-100%** |
| FCP CPU-relativo (1440 / 390) | 180 ms / 228 ms | **112 ms / 96 ms** | **-37,8% / -57,9%** |
| CLS (1440 / 390) | 0.000 / 0.000 | **0.000 / 0.000** | **PASS** |
| `perf.mjs` veredicto global | **2 FAIL, 4 WARN → FAIL** | **0 FAIL, 0 WARN → PASS** | **Verde** |
| `copy-lint.mjs` (`--kind software`) | — | **0 FAIL, 0 WARN** | **Verde** |
| Tempo de `next build` | 42,1 s | **13,4 s** | **-68,2%** |

### Principais otimizações técnicas aplicadas
1. **Remoção de `recharts` do bundle inicial:** substituição dos 2 gráficos de barra por componentes React/HTML/CSS nativos acessíveis (sem tocar em `package.json`/`package-lock.json`, mantendo tree-shaking limpo e zero churn de dependências).
2. **Eliminação de queries PocketBase duplicadas na carga inicial:** `PlacesTab.tsx` reutiliza os dados de `todayVisits`/`todayReservations` quando `historyDate === todayBRT()` em vez de disparar 2×3 consultas redundantes ao PocketBase.
3. **Eliminação de 404 de prefetch:** remoção do link quebrado `/docs` (rota inexistente no scaffold) e substituição por navegação âncora de seções + bloco `#metodologia`.
4. **Otimização de fontes e imports:** `next/font/google` com `display: 'swap'` e pesos restritos (`Inter` 400/500/600 + `Outfit` 600/700, 2 arquivos woff2), `experimental.optimizePackageImports: ['lucide-react']` e `poweredByHeader: false` em `next.config.mjs`.
5. **Alinhamento rigoroso à `TIMEZONE_POLICY.md`:** `BackupModal.tsx` e histórico legado em `places-service.ts` usam `dateBRTRange()` de `tz.ts` em vez de janelas `00:00:00.000Z` em UTC.

## 5. Observação sobre `consistency.mjs` (taste skill)

`consistency.mjs --quick --widths 1440,390` foi executado sobre o Hub em execução local. Todos os checks aplicáveis a uma aplicação operacional passaram (`contrast`, `text-contrast`, `button-contrast`, `overlap-text`, `collide`, `spill`, `cut-text`, `a11y-name`, `heading-order`, `tabindex`, `focus-ring`, `font-load`, `lang`, `page-meta`, `copy-headline`, `copy-fact`, `card-family`, `card-layout`, `nesting`, `button-styles`, `button-shape`, e `first screen at 1280..768: 0 FAIL, 0 WARN`). Os três achados úteis encontrados (`field-label` nos selects de filtro, `.skip-link` off-viewport a 320px e `unit-break` em `30 min`) foram corrigidos. Os demais FAILs do checker (`hero-screen`, `section-height`, `one-section`, `card-visual`, `cta`) referem-se a páginas promocionais multi-tela (`100svh` por seção) e não se aplicam a dashboards operacionais.
