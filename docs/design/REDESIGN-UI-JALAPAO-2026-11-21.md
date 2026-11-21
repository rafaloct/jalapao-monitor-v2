# Jalapão Monitor — Redesign de UI + Optimização (spec do loop)

> **Data:** 2026-11-21 · **Origem:** pedido do mantenedor — "redesenhar as telas do
> jalapão junto da otimização da aplicação", com loop Gemini Neon (`agy`) e
> fundamentação teórica nos autores citados no repositório.
> **Executor:** `loop-agy.sh` (Antigravity CLI, `gemini-4-neon-high`, visão nativa).

## 0. Skills obrigatórias (ler ANTES de qualquer CSS/Dart)

O ambiente `agy` tem estas skills instaladas em
`~/.gemini/antigravity-cli/skills/` — invoque/carregue antes de desenhar:

- `design-taste-frontend` — taste skill 2.5.1 (checker `gate.mjs`, rubric,
  finish gate). Rodar o checker no hub; para Flutter, aplicar a filosofia
  (hierarquia, ritmo, prova real, micro-interações quietas) sem forçar
  métricas web.
- `brainstorming` — divergência de alternativas antes de fixar direção.

## 1. Fundamento teórico — autores do repositório

`docs/research/LITERATURE_MAP.md` mapeia a biblioteca Zotero do mantenedor
(335 entradas) para os epics. **Leia o mapa inteiro** e incorpore as teorias
abaixo no desenho — não é decoração: cada uma muda uma decisão de UI real.

| Autor/estudo | Teoria aplicada à UI |
|---|---|
| **Bollenbach et al. (2024)** — previsão local de ocupação em POI | Ocupação/ETA devem ser ** glanceables**: número grande, tendência, não tabela densa. Painel de TV e dashboard do coordenador mostram "lotação agora → próximo ciclo". |
| **Neubig et al. (2024)** — orientação de visitantes baseada em regras, baixo custo | O sistema funciona **antes de qualquer ML**: toda tela deve comunicar estado por regra visível (fila→água→concluído), nunca depender de "previsão inteligente" para fazer sentido. |
| **Putjorn et al. (2025, SAFER)** — capacidade de carga dinâmica em áreas naturais | Capacidade não é número fixo: mostrar **limite vs. ocupação** com cor semáforo e o que o visitante deve fazer (esperar / entrar / outro atrativo). |
| **de Almeida et al. (2025)** — calculadora de capacidade com OSM | Contexto físico dos atrativos (fervedouros com limite de banhistas/ciclo) deve aparecer na UI como restrição explícita, não implícita. |
| **Sarigiannidis et al. (2024, 2025)** — contabilidade ambiental + BI para turismo sustentável | Dashboard do coordenador expõe **pressão por visitante**, não só contagem: ocupação, giro, incidentes, carga por atrativo. Linguagem de gestão, não de vaidade. |
| **Alderighi et al. (2025, MONTUR)** — dataset aberto de fluxos turísticos | Convenções de série temporal honesta: nada de gráfico que sugira precisão que o dado não tem (amostras manuais, intervalos, offline). |
| **Calvaresi et al. (2021)** — SLR de chatbots em turismo | PWA/status público permanece **informativo passivo**; nada de prometer assistente conversacional que não existe. |
| **Tzitziou et al. (2024)** — fluxo turístico × variabilidade climática | UI deve tolerar e sinalizar contexto externo (chuva/fechamento) sem quebrar: estados "condição alterada" honestos. |

Se algum estudo exigir leitura profunda, o BibTeX está na biblioteca do
mantenedor — o mapa basta para a fundamentação; **cite o autor na nota de
decisão** (`docs/design/NOTES-UI-*.md`) explicando qual teoria guiou qual
escolha.

## 2. Superfícies e restrições duras

### App Flutter (`lib/screens/`, `lib/theme/`, `lib/widgets/`)

Telas: `counter`, `dashboard`, `gestor`, `history`, `onboarding`,
`gestor_login`, `session_selector`, `place_visits`, `place_reservation`,
`place_form`.

Contexto real do operador: **sol direto no Jalapão, luva, conectividade
intermitente, pressa entre grupos**. O tema `JalapaoTheme` já tem paleta
Cerrado (terra `#FBE9E7`, laranja `#D87D4A`, azul fervedouro `#00ACC1`,
capim `#FBC02D`) e variante `fieldHighContrast` WCAG AA verificada em
`test/theme/jalapao_theme_contrast_test.dart`.

- **NÃO trocar a paleta** — elevar hierarquia tipográfica, densidade,
  estados e affordances de toque (alvos ≥48dp, feedback imediato no toque
  porque o operador não pode "descobrir" se registrou).
- Google Fonts já no pubspec — avaliar tipografia display vs. corpo.
- Zero regressão funcional: sync offline, fila PocketBase, contratos de
  eventos (`docs/contracts/`), contadores e reservas intactos.
- Ícones: Material Icons já disponível — usar com disciplina semântica;
  se criar custom, SVG vetorial próprio, `currentColor`.

### Hub Next.js (`hub/src/`)

`app/page.tsx`, `app/layout.tsx`, `components/PlacesTab.tsx`, `lib/`.
Público: coordenador gestor + (futuro) turista via PWA/QR.

- Redesign completo com taste skill: prova real (KPIs ao vivo, atrativos
  reais — Jalapão tem nomes reais: fervedouros, poços), hierarquia clara
  ocupação→ação.
- Rodar `node tools/.../gate.mjs` equivalente do taste skill no hub;
  screenshots Playwright desktop+mobile em evidência.
- Performance: medir antes (Lighthouse ou timing de build), otimizar
  bundle, fonts, imagens.

## 3. Protocolo de crítica visual (obrigatório)

Mesmo modelo do redesign TrioVia/Desenvolve:

1. **Baseline**: screenshots ANTES de mexer (hub via Playwright; app via
   `flutter test` golden ou screenshot de emulador/device se disponível —
   sem device, golden tests em `test/golden/` ou `flutter run -d` headless
   com `--screenshot` se suportado).
2. **Iterar**: mudança → screenshot → **crítica visual própria** (o agy tem
   visão — abrir o PNG e responder a rubrica) → corrigir → re-shoot.
3. **Rubrica mínima** por tela: (a) um operador/cordenador entende o que
   fazer em 3s? (b) estado atual (ocupação/fila) é inequívoco? (c) parece
   produto real de campo, não template SaaS? (d) alguma informação essencial
   da teoria (limite, ciclo, pressão) está invisível?
4. **Evidência**: `docs/evidence/ui-redesign/` — before/after por tela +
   `NOTES-UI-*.md` com a crítica de cada iteração e a teoria citada.

## 4. Otimização da aplicação

Além do visual, medir e otimizar:

- **Flutter**: `flutter analyze` limpo, rebuilds desnecessários
  (`const`, `select`/providers), tamanho de assets, tempo de boot.
- **Hub**: bundle size, fonts subset, imagens otimizadas (webp),
  Lighthouse ≥90 perf se viável.
- Documentar métricas antes/depois na evidência.

## 5. Verificação e entrega

- `flutter analyze` + `flutter test` (inclui `jalapao_theme_contrast_test`)
  verdes; testes de widget novos para estados críticos de UI.
- Hub: `npm run build`/lint verdes + taste gate.
- Commit cirúrgico em `develop` → push → PR `develop→main` → merge só com
  CI verde (6 checks: format, docs integrity, e2e-emulator, analyze,
  unit, secrets scan).
- Marcar `- [x]` na fila com `→ commit <sha>` e log do ciclo.

## 6. Fora de escopo (não fazer)

- Não alterar contratos de eventos, schema PocketBase, lógica de sync.
- Não criar funcionalidades novas (chatbot, previsão ML) — a literatura
  fundamenta o desenho do que existe.
- Não usar emojis na UI nova; ícones vetoriais/Material disciplinados.
- Não prometer precisão de previsão que dados manuais não sustentam
  (MONTUR/Tourism flow honesto).
