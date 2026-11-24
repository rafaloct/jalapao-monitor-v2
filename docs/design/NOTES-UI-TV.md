# Notas de Decisão TV-1 — Modo TV Kiosk no Hub Next.js (`/tv`)

- **Data:** 2026-11-24
- **Tarefa:** TV-1 (`FILA-AUTO-DESENVOLVIMENTO.md`)
- **Spec de referência:** [`docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md`](REDESIGN-UI-JALAPAO-2026-11-21.md)
- **Base teórica:** [`docs/research/LITERATURE_MAP.md`](../research/LITERATURE_MAP.md)
- **Evidência visual:** [`docs/evidence/ui-redesign/HUB_TV1_EVIDENCE.md`](../evidence/ui-redesign/HUB_TV1_EVIDENCE.md)

## 1. Divergência de alternativas (brainstorming)

Antes de implementar a rota aditiva `/tv` (preservando `hub/src/app/page.tsx` intocada), três direções foram avaliadas para o modo telão sem interação:

1. **Direção A — Espelho escuro do dashboard `/` com abas e filtros:** reaproveitar `PlacesTab.tsx` invertendo cores. **Descartada:** mistura controles interativos de coordenação (filtros, ledger, backup) com leitura à distância de 3–5 metros, obriga rolagem vertical e dilui o foco operacional em bilheteria/atrativo.
2. **Direção B — Carrossel rotativo automático entre atrativos:** alternar um atrativo por tela a cada 10 s. **Descartada:** viola a diretriz anti-carrossel (`design-taste-frontend`), exige espera passiva para ler o atrativo desejado na bilheteria e prejudica acessibilidade sob `prefers-reduced-motion`.
3. **Direção C (Adotada) — Telão Cerrado Escuro Dual-Mode (`/tv` + `/tv?place=<id>`):** superfície escura quente de altíssimo contraste (`#0D0B0A` fundo, `#171412` cartões, `#FAF6F3` tinta principal >15:1, sem roxo/lavanda), tipografia `Outfit` + `Inter` já carregada pelo Hub com `tabular-nums` e números principais `≥ 52 px` (`56–64 px` em desktop/TV Full HD), sem interação obrigatória, atualização contínua por PocketBase Realtime + polling de 20 s e códigos efêmeros anônimos (`G-###` / `G-L###`, LGPD).

## 2. Fundamentação teórica aplicada às decisões de UI

| Autor / Estudo | Conceito aplicado | Decisão concreta em `/tv` |
|---|---|---|
| **Bollenbach et al. (2024)** — ocupação local em POI | Leitura **glanceable** à distância ("lotação agora → próximo ciclo") | Números principais de `52–64 px` (`tabular-nums`), balanço de entradas/saídas/fluxo líquido da última hora e estimativa determinística da próxima troca em fervedouros (`tv-metrics.ts`). |
| **Neubig et al. (2024)** — orientação baseada em regras | Regras visíveis sem depender de ML ou sensores densos | `getOperationalDirective()` e painel **Alertas e regras ativas** exibem limiares explícitos (`≤ 20 min`, `21–30 min`, `> 30 min`, `70%`, `80%` cota, `100%`). |
| **Putjorn et al. (2025, SAFER)** & **de Almeida et al. (2025)** | Capacidade dinâmica com semáforo + restrição física explícita | Faixa semântica superior e selos de status (`FLUXO LIVRE`, `CAPACIDADE ALTA`, `LIMITE ATINGIDO`, `COTA DIÁRIA ESGOTADA`) com unidade física real (`banhistas`, `lugares`, `pessoas`) e redirecionamento protegido pela trava ecológica (AUD-4 / Anexo XII). |
| **Sarigiannidis et al. (2024, 2025)** | Pressão por visitante e giro diário | Cartão de cota/visitantes hoje destaca giro diário (`4,6x`), média de permanência e referência normativa. |
| **Alderighi et al. (2025, MONTUR)** | Série temporal discreta e honesta | Barras horárias discretas (06h–20h BRT) no foco de atrativo, sem suavização artificial nem dependências novas. |
| **Jusak et al. (2023)** & **Tzitziou et al. (2024)** | Degradação honesta sob conectividade irregular | Fallback automático de realtime para polling de 20 s e indicador explícito `Offline · última coleta HH:MM BRT` quando a sincronização falha. |
| **Calvaresi et al. (2021)** & **LGPD Art. 6º III (AUD-3)** | Postura informativa passiva e minimização de PII | Rodapé informa caráter passivo e todos os grupos exibidos no telão passam por `toPublicGroupCode()` (nenhum nome pessoal em tela pública). |

## 3. Protocolo de crítica visual (Iteração 1 → Iteração 2)

Capturas executadas em Chromium headless sobre build de produção (`next build` + `next start`) em TV Full HD (`1920×1080`), desktop (`1440×900`), mobile (`390×844`), largura mínima (`320×640`) e `prefers-reduced-motion: reduce`, com cenário operacional baseado nos atrativos reais do Jalapão (`Fervedouro Buritis`, `Cachoeira do Formiga`, `Fervedouro Beija Flor`, `Fervedouro Macaúbas`, `Prainha do Rio Novo`, `Restaurante Dona Minervina`).

### Achados objetivos da Iteração 1 (inspeção direta dos PNGs)
1. **Quebra órfã no banner do atrativo (`1920px` e `1440px`):** `4×4)` caía isolado em segunda linha à direita da diretriz de redirecionamento em `TvPlaceView.tsx`.
2. **Prefixo duplicado no card de cota/norma:** `Estimativa operacional · Estimativa operacional (ciclo 20 min)...` repetia o rótulo do status antes da fonte normativa.
3. **Desalinhamento vertical entre cartões em 1440px (`TvTerritoryView.tsx`):** nomes de 1 linha (`Fervedouro Buritis`) vs. 2 linhas (`Cachoeira do Formiga`) deslocavam a linha base dos números gigantes entre colunas adjacentes.
4. **Truncamento no subtítulo mobile (`390px`) e setas ASCII:** subtítulo do cabeçalho cortava no meio da palavra (`horári...`) em 390px e `PLACE_TYPE_CONFIG.flowRule` exibia `->`, `Agua`, `Concluido`, `Saida` sem acento/seta tipográfica.

### Correções aplicadas na Iteração 2 e veredicto da rubrica
- `TvPlaceView.tsx`: aplicado `[text-wrap:balance]` + `lg:max-w-2xl` (diretriz de redirecionamento em linha única em 1920px e 1440px), deduplicação de prefixo em `formatNormCaption()` e formatação limpa de `flowRule` (`formatFlowRuleDisplay()`).
- `TvTerritoryView.tsx`: altura mínima alinhada no topo dos cartões (`md:min-h-[4.5rem]`) e rótulos `whitespace-nowrap`, alinhando a grade numérica em desktop/TV.
- `TvHeader.tsx`: subtítulo dedicado para mobile (`Capacidade e fluxo · horário oficial BRT`), eliminando truncamento em `390px`.

**Rubrica final (Iteração 2):**
- **(a) Leitura em 3 segundos:** PASS — lotação, balanço da última hora, fila e ação imediata legíveis à distância com números `52–64 px`.
- **(b) Estado inequívoco:** PASS — semáforo de alto contraste, fila→água separadas, zero overflow em `1920`, `1440`, `390` e `320 px`, e fallback explícito para `?place=` inválido.
- **(c) Produto real de campo:** PASS — identidade Cerrado escura coerente com o Hub e o app Flutter, zero emojis, zero dependências novas, `copy-lint.mjs` com `0 FAIL, 0 WARN`.
- **(d) Teoria e governança visíveis:** PASS — Bollenbach, Neubig, Putjorn/de Almeida, Sarigiannidis, MONTUR, Jusak/Tzitziou, Calvaresi, AUD-3 (LGPD) e AUD-4 (trava ecológica) refletidos na tela.

## 4. Métricas medidas (build de produção)

- **Bundle Next.js (`/tv`):** `10.1 kB` (First Load JS `121 kB`; rota `/` preservada intocada em `16.1 kB` / `127 kB`).
- **Taste Skill `perf.mjs` (`1440px` + `390px`):** `0 FAIL, 0 WARN → PASS` — Transfer `214.7 KiB`, CLS `0.000`, broken requests `0`, blocking time `2.5 ms` (`1440px`) / `0 ms` (`390px`), FCP `170 ms` / `98 ms`.
- **Taste Skill `copy-lint.mjs`:** `0 FAIL, 0 WARN`.
- **Acessibilidade e movimento reduzido:** `prefers-reduced-motion: reduce` derruba animação do indicador de `2s` para `0.01ms` (`1e-05s`); todos os números principais entre `52 px` e `64 px` (`≥ 48 px`).
