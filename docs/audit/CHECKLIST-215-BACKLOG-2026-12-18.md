# Auditoria checklist #215 + `docs/BACKLOG.md` vs `main` `b612645` (2026-12-18)

Auditoria docs-only (Frente B) do checklist da issue #215 e de
`docs/BACKLOG.md` contra o código da `main` em `b612645`
(`Merge pull request #353`, glossário do Hub), em clone fresco.
**Nenhuma issue foi fechada e nenhum merge foi feito** — fechar e
integrar continuam decisão do mantenedor. Escopo deste PR: só
`docs/**` (este arquivo + checkboxes/notas em `docs/BACKLOG.md`).

Método: corpo da #215 no GitHub, código e testes na `main`
`b612645`, com evidência `arquivo:linha`. Painel externo, produção e
aparelho físico **não** foram verificados aqui; "comprovado" abaixo
significa comprovado no repositório, não ativado em produção nem
validado em campo. Complementa a
[auditoria de fechamentos](FECHAMENTOS-170-215-320-323-324-2026-12-18.md)
(base `50b8574`), que já cobria #170/#320/#323/#324; o delta desde ela
é o glossário #353 (`de6e0ad`).

## Checklist #215 — itens auditados nesta frente

| Item | Veredito em `b612645` | Evidência `arquivo:linha` |
|---|---|---|
| **W14** — esconder controles do telão sem mouse; "Configurar" fora da vista no quiosque | Comprovado no código | `hub/src/components/tv/TvControls.tsx:6` (controles escondidos; mouse/toque/tecla mostra "Configurar"), `:44` (`IDLE_HIDE_MS = 6_000`), `:148` (timer que esconde), `:177` (listener `mousemove`) |
| **W15/W16** — campo da fila com "G-" fixo e exemplo "42"; foco visível; links do rodapé ≥24 px | Comprovado no código | `hub/src/components/fila/FilaLookupClient.tsx:117` (prefixo fixo `G-`), `:124` (`placeholder="42"`), `:116` (`focus-within` no contorno do campo), `:156`/`:177` (`focus-visible:outline` em select/botão), `:188` e `:196` (`min-h-[24px]` nos links do rodapé) |
| **H-F01** — limite de taxa em `/api/fila/posicao` | Comprovado no código | `hub/src/app/api/fila/posicao/route.ts:20` (120 req/60 s por cliente), `:28`–`:36` (resposta 429 + `Retry-After`); implementação em `hub/src/lib/rate-limit.ts:19`; teste `hub/tests/rate-limit.test.ts:4`. A rota de push tem limite próprio: `hub/src/app/api/fila/push/route.ts:28` (30/60 s) |
| **Push real da fila** (#324; código #337 + watcher #349) | Código comprovado; **ativação é gate humano** | `hub/src/lib/push-queue.ts:36` (`web-push`), `:64`–`:82` (VAPID lido do ambiente; sem chaves degrada), `:382` (`sendNotification`); watcher realtime `hub/src/lib/push-watcher.ts:114` (`startQueuePushWatcher`), ligado no boot por `hub/src/instrumentation.ts`; migration no repo `ops/pocketbase/pb_migrations/1798400000_push01_queue_push.js`; testes `hub/tests/push-queue.test.ts` e `hub/tests/push-watcher.test.ts`. Sem evidência aqui de chaves VAPID de produção, migration aplicada ou push real recebido — não afirmar "pode sair da página" em produção |
| **i18n `/atrativos`** EN/ES reaproveitando a fila | Comprovado no código | `hub/src/lib/atrativos-i18n.ts:213` (`ATRATIVOS_I18N` pt/en/es: `:215` en, `:409` es), usado em `hub/src/app/atrativos/page.tsx:20`; base da fila em `hub/src/lib/fila-i18n.ts:15` (`'pt' \| 'en' \| 'es'`); teste `hub/tests/atrativos-i18n.test.ts` |
| **Glossário único** A03/A08/A10/A12, sem "giro"/"pax" na interface (#353) | Comprovado no Hub; resíduo no app não auditado aqui | `hub/src/lib/glossario.ts:2` (glossário único), `:9` ("Visitas hoje ÷ capacidade" no lugar de "giro"), `:12` (`pessoasLabel`, nunca "pax"), `:27` (leitura por extenso A08); aplicado nos componentes do Hub no commit `de6e0ad`; teste `hub/tests/glossario.test.ts`. "pax" restante em `hub/src` é nome de campo/prop interno (ex.: `hub/src/components/FervedouroPipeline.tsx:9`), não rótulo de tela |
| **Remoção com motivos predefinidos** sem teclado (#351, contador; antes #311 Registros) | Comprovado no código | `lib/screens/counter_screen.dart:371` (diálogo de motivos predefinidos, 1 toque), `:381` (`showQueueRemovalReasonDialog`), `:397` (desfazer de 30 s); teste `test/widgets/field_ux_01_test.dart` (commit `db48a8c`) |
| **A01** — ÁGUA ≥48 dp longe do X de remover | Comprovado no código | `lib/screens/dashboard_screen.dart:1904` (affordance ≥48 dp), `:1914` (`minWidth/minHeight: JalapaoTheme.minTouch`), `:1944` (respiro de 48 dp), `:1946` (remoção isolada ≥48 dp longe de ÁGUA); `lib/theme/jalapao_theme.dart:56` (`minTouch = 48`) |
| **A02** — "Registrar saída" explícito + barra "Desfazer" | Comprovado no código | `lib/screens/counter_screen.dart:1216` (botão "Registrar saída"), `:234` (ação "Desfazer"); também `lib/screens/dashboard_screen.dart:2218` e `:672` |
| **A05** — rótulo sob ícones do cabeçalho; "1 registro aguardando envio" | Comprovado no código | `lib/widgets/screen_header.dart:489`–`:494` (`formatPendingOutboxLabel`: "1 registro aguardando envio"), `:497` (`HeaderActionButton` ícone + rótulo ≥48 dp, texto 14 sp em `:543`), `:557` (faixa de pendências) |
| **A04** — texto mínimo de 14 sp (item vizinho ao A05) | **Parcial**: cabeçalho cumpre; app inteiro não | Cabeçalho em 14 sp (`lib/widgets/screen_header.dart:543`), mas há `fontSize` 11–13 em várias telas (ex.: `lib/screens/gestor_screen.dart:881`, `lib/screens/history_screen.dart:386`, `lib/screens/catalog_manage_screen.dart:458`). Não marcar A04 como cumprido global sem varredura/decisão do mantenedor |

## `docs/BACKLOG.md` — checkboxes vs código

Atualizados neste PR apenas onde o código comprova; o resto fica
aberto com nota, sem inflar estado.

| Item do BACKLOG | Veredito | Evidência |
|---|---|---|
| Remoção de grupo por engano: "Desfazer" 30 s | **Comprovado** → `[x]` | `lib/providers/visit_provider.dart:33` e `lib/providers/place_provider.dart:45` (`undoWindow = Duration(seconds: 30)`); snackbars em `lib/screens/counter_screen.dart:397`, `lib/screens/dashboard_screen.dart:1411`, `lib/screens/records_screen.dart:471` (#322) |
| Indicador de sync com timestamp | **Comprovado** → `[x]` | `lib/widgets/screen_header.dart:481` (`formatLastSyncLabel`, "Sincronizado às HH:MM" em `:486`, #321); fonte `lib/providers/place_provider.dart:232` (`lastSyncAt`) |
| Autenticação por usuário no Hub | **Comprovado no código** → `[x]` (provisionamento de contas é operação) | `hub/src/app/login/page.tsx:9` (login e-mail/senha contra `users` do PocketBase), `hub/src/lib/auth.ts:5` |
| Proteção de duplicata multi-tablet | Parcial — manter aberto | Folio: sync-down + convergência (`lib/services/folio/folio_sync_down.dart`; auditoria #320) e `pullPeers` periódico (`lib/providers/place_provider.dart:258`, `:401`). Lock otimista genérico de `visits`/janela de 30 s do item original não comprovado aqui |
| Foto na sessão: upload para PocketBase | Código comprovado; ativação humana — manter aberto | Galeria até 5 fotos (#341): `lib/services/places/place_gallery.dart:16`, migration `ops/pocketbase/pb_migrations/1798500000_gal1_places_gallery.js:3`. Aplicar migration + validar tablet→Hub é gate humano (#323) |
| Alertas em tempo real 80%/100% ao coordenador | Não comprovado — aberto | Existem níveis de capacidade/filtro de alerta (`hub/src/components/PlacesTab.tsx:395`), mas nenhuma notificação ao coordenador localizada em `hub/src` |
| Dashboard mobile do coordenador | Parcial — aberto | Classes responsivas existem (ex.: `hub/src/app/page.tsx:21`), sem evidência de visualização mobile dedicada do painel |
| Relatório PDF além do CSV | Não comprovado — aberto | Nenhuma geração de PDF localizada em `hub/src`/`hub/package.json` |
| Histórico de capacidade | Não comprovado — aberto | Nenhuma collection/registro de histórico de capacidade localizado |
| Modo offline do Hub | Parcial — aberto | Service workers só das páginas públicas: `hub/public/sw-atrativos.js`, `hub/public/sw-queue.js`, registro em `hub/src/components/atrativos/AtrativosServiceWorker.tsx:16`; painel do coordenador offline não comprovado |
| Ciclo de banho configurável por fervedouro | Não comprovado — aberto | Segue fixo: `hub/src/lib/tv-metrics.ts:28` (`FERVEDOURO_CYCLE_MIN = 20`); decisão/schema é gate da #215 |
| Internacionalização (EN) | Parcial — aberto | Hub público pt/en/es (ver i18n acima); app declara locales (`lib/main.dart:155`, pt-BR/en) sem evidência de strings traduzidas para operador de tablet |
| Fase 3 (API pesquisadores, comparativo, ingressos, preditiva) | Sem evidência — abertos | Nada localizado no código auditado |

## Restante humano / externo (não é código)

Da #215 e das frentes vizinhas, sem evidência de conclusão nesta
auditoria — extrair para issues próprias ou registrar decisão antes
de fechar a #215 como fila cumprida:

1. **Beija-Flor:** consolidar duplicado pelo app gestor em dado real,
   após teste nos tablets.
2. **Regras do PocketBase no painel:** conferir `place_visits`/`visits`
   (suspeita de `updateRule`/`deleteRule` anônimos pelas migrations).
3. **Naturatins:** máximo de pessoas por guia (10 ou 12); logo oficial
   FAPT/SEPLAN para o telão, se ainda pendente.
4. **Decisões de campo:** barreira (pessoas × veículos), restaurante
   (recibo × consumo), validação W18 com a equipe, ciclo de banho
   configurável (ADR/schema antes de implementar).
5. **Ativações:** push da fila (VAPID de produção + migration
   `1798400000` + push real, #324) e galeria de fotos (migration
   `1798500000` + tablet→Hub, #323).
6. **A04 global:** decidir se o mínimo de 14 sp vale para o app inteiro
   (hoje há 11–13 sp fora do cabeçalho) e abrir tarefa própria se sim.

Nada neste documento autoriza merge, fechamento de issue, migration,
secret ou ação em painel/aparelho — são gates do mantenedor.
