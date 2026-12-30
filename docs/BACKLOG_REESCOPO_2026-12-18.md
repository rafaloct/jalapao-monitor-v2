# Reescopo do backlog — auditoria de 2026-12-18

Auditoria das issues **#215, #46, #268, #320 e #323** contra a `main` em
`084ab17` (`docs(playbook): playbook oficial Jalapão Monitor PT/EN com galeria
de campo (#346)`), feita em clone fresco em 2026-12-18. Escopo desta frente:
somente `docs/**` (sem tocar `ACCESS_MATRIX` nem os docs de push). Nenhuma
issue foi fechada e nenhum merge foi feito por esta auditoria; fechar continua
decisão do mantenedor, com evidência por item.

Método: corpo e comentários de cada issue no GitHub, histórico da `main`
(merges e arquivos) e leitura do código/documentos citados. Onde a evidência é
só de repositório, o texto diz isso — painel externo, produção e aparelho
físico **não** foram verificados aqui e não são afirmados como feitos.

## Entregas recentes que mudam o quadro

| PR | Merge na `main` | O que entregou | Efeito neste reescopo |
|---|---|---|---|
| #337 | `4f3128c` | Push real da fila via Web Push/VAPID (#324): `hub/src/lib/push-queue.ts`, rotas `/api/fila/push` e `/api/fila/push/dispatch`, migration `1798400000_push01_queue_push`, testes e e2e | Item "Push real da fila" do #215 sai da fila de código; resta ativação operacional (abaixo) |
| #341 | `890b8ce` | Galeria de até 5 fotos do cadastro do local (GAL-1, #323): `lib/services/places/place_gallery.dart`, migration `1798500000_gal1_places_gallery`, exibição no Hub | #323 deixa de ser "upload não implementado"; resta aplicar migration e validar em campo |
| #345 | `e8a7076` | Auth de governança em `POST /v1/commands` com testes T11/T12 (#170): `api/app/auth.py` | Contexto de segurança; não fecha nenhuma das cinco issues auditadas. Limites declarados no PR: comandos fora das famílias de governança ainda não impõem T1/T2/T5 sem `Authorization`, e o registro de tokens por env não é o provisionamento final (pareamento, contas pessoais, MFA) |
| #293 | `3b98417` | Página estática `/participar` (HUB-CAPT-01) + link no rodapé de `/fila`, com e2e | Captação entregue no código; não fecha nenhuma das cinco. Itens omitidos da página pública até confirmação estão listados no próprio PR (frase de saída do piloto, quem fornece tablet/impressora e custo, meta numérica, logos adicionais) |

Também relevantes, já na `main`: #328 (sync-down do folio, #320), #294
(usabilidade de campo A01/A02/A04/A05/A07 do #215), #339 (auditoria documental
de `docs/operations/CLOUDFLARE_BACKEND.md` e `docs/product/PLAY_STORE_LISTING.md`
para #268/#46) e #269/#272/#273/#275/#281 (TWA do turista, #268).

## #215 — Próximas etapas (dez/2026): fila de trabalho para o Copilot

Estado: **aberta**, corpo atualizado em 13/12/2026; os comentários posteriores
registram entregas que o corpo não reflete. A issue virou fila histórica: a
maior parte já foi entregue e o restante é decisão humana ou item pequeno
isolado. Recomendação: não reabrir como fila genérica; extrair o restante real
(abaixo) para issues próprias e fechar a #215 como fila cumprida, se o
mantenedor concordar.

### Já entregue (evidência)

- Rascunhos da sessão: #233, #235, #236 e #237 mesclados (comentários de
  13–14/12 na própria issue); triagem de PRs concluída (#75, #79, #82, #80,
  #159 e #66 fechados; aproveitamento do #66 segue na #234).
- Hub/telão: W07/W03/W11/W12/W17, servidor-fora ≠ vazio, fila honesta, QR na
  virada do dia, telão em padrão de saguão, situação única, W09 (#238) e
  W13/W04 (#239) marcados no corpo; depois dele: W14 — esconder controles do
  telão (#241, `hub/src/components/tv/TvControls.tsx` some sozinho parado),
  W15/W16 (#244), `/atrativos` em pt/en/es (#245), situação pública separada
  do selo operacional no telão (#246), logo oficial da FAPT (#247) e H-F01 —
  limite de taxa em `/api/fila/posicao` (#243), todos registrados no
  comentário de 13/12 23h52.
- Push real da fila: #337 (acima). O texto "pode sair da página" só vale com a
  ativação operacional feita; sem VAPID/migration, a página mantém o aviso
  honesto de que o alerta é só nela.
- App de campo: A01/A02/A04/A05/A07 entregues no #294 (FIELD-UX-01), com
  `test/widgets/field_ux_01_test.dart`; "Registrar saída" e "Desfazer" existem
  em `lib/screens/counter_screen.dart` e `lib/screens/dashboard_screen.dart`
  (o desfazer auditado de 30 s é o #322, PR #335).
- Ação humana — migration de thumbs: comentário de 14/12 registra
  `1797200000` (e `1797300000`, `1797400000`) aplicadas no PocketBase de
  produção com backup antes e contagens iguais. Firewall GCP: o comentário de
  13/12 23h52 informa regras `default-allow-ssh`/`default-allow-rdp`
  removidas/restritas (informado pelo mantenedor, não verificado pelo agente).

### Restante real

- **Beija-Flor:** consolidar o cadastro duplicado pelo app gestor (mover
  visitas do cadastro antigo para o recente) depois do teste nos tablets —
  comentário de 14/12: "continua para ser feita pelo app". Ação em dado real:
  gate humano.
- **Segurança do PocketBase:** conferir no painel as regras reais de
  `place_visits`/`visits` (o corpo suspeita `updateRule`/`deleteRule`
  anônimos pelas migrations). Não há evidência no repositório de que essa
  conferência foi feita; painel é gate humano.
- **Naturatins:** confirmar máximo de pessoas por guia (10 ou 12) — decisão
  externa, sem evidência de resposta.
- **A03/A08/A10/A12 (glossário):** sem PR identificado nesta auditoria; "giro"
  ainda aparece em comentário de código (`lib/screens/counter_screen.dart`).
  Tratar como não entregue até evidência contrária.
- **Testes de widget que falhavam** (`field_controls_test`,
  `ui_redesign_capture_test`): os arquivos existem e o #294 tocou
  `ui_redesign_capture_test`, mas esta auditoria não rodou a suíte; não afirmar
  correção sem CI/rodada registrada.
- **Motivos predefinidos na remoção auditada** (teclado do tablet): sem
  evidência de entrega; avaliar se o desfazer do #322 muda a necessidade.
- **Dados/lógica:** barreira de controle (pessoas × veículos — definir com a
  equipe, não implementar antes), restaurante (conferir com o estabelecimento),
  W18 (conflitos de município/tipo, lista para validação de campo, cruzar com
  o catálogo da #234) e ciclo do fervedouro configurável (#206 item 4; segue
  hardcoded em 20 min, também listado em `docs/BACKLOG.md`) — todos dependem de
  decisão/validação externa antes de código.

### Critérios de fechamento sugeridos

1. Restante acima extraído para issues próprias (ou registrado como decisão de
   não fazer), com link de volta.
2. Beija-Flor e regras do PocketBase com evidência datada (quem fez, quando,
   resultado) ou transferidos para issue de operação.
3. Fechamento pelo mantenedor citando este documento e os PRs — não por
   checkbox antigo do corpo.

### Gates humanos

Consolidação Beija-Flor em dado real; regras no painel do PocketBase;
respostas Naturatins/equipe de campo/estabelecimento; decisão de fechar a fila.

## #46 — Cloudflare: remover cleartext do Android + rebuild produção + hardening Zero Trust

Estado: **aberta**, labels `agent:blocked` + `human-gate`. O corpo descreve a
implantação de 2026-10-09 (`*.neruds.org`, VPS `srv1011336`), que já não é o
mapa canônico: `docs/operations/CLOUDFLARE_BACKEND.md` (atualizado no #339)
aponta `*.ipexdesenvolvimento.cloud` (produção na VM GCP `jalapao-prod`,
staging/Hub no Dokploy) e `guia.triovia.org` para a TWA. Comentário do
mantenedor em 16/12: "utilizar o ipexdesenvolvimento.cloud conforme o restante
ou triovia.org".

### Já entregue (evidência)

- Item 1 (cleartext) no repositório: PR #48 removeu
  `android/app/src/main/res/xml/network_security_config.xml` e a referência no
  manifesto principal; hoje `android/app/src/main/res/xml/` só tem
  `device_filter.xml` e restam exceções cleartext apenas nos flavors `staging`
  (emulador) e `e2e` (loopback). Handoff de 14/10 na issue confirma.
- Item 5 (staging): staging existe hoje no Dokploy (mapa em
  `docs/operations/ENVIRONMENTS.md`, citado pelo runbook); a rota
  `pb-staging` original foi superada pelo mapa atual.

### Restante real

- **Validação em tablet real** do sync via HTTPS no domínio atual (o item 1 só
  encerra o risco R4 depois da cutover confirmada em campo, segundo o próprio
  runbook §5). Sem evidência datada nesta auditoria.
- **Item 2 (build de produção + redeploy nos tablets):** é operação contínua,
  não tarefa única; reescopar como checklist de release ou fechar com a
  evidência do último redeploy.
- **Itens 3–4 (Cloudflare Access e rate limit em `auth-with-password`):** o
  runbook §4 recomenda inclusive proteger
  `pb.*/api/collections/_superusers/auth-with-password`, mas declara que "o
  repositório não comprova essas regras no painel". Sem evidência de painel,
  seguem abertos como gate humano/infra.
- Atualizar o corpo da issue para o domínio atual (o texto ainda fala em
  `pb.neruds.org`/`hub.neruds.org` e no IP antigo).

### Critérios de fechamento sugeridos

1. Evidência datada de tablet real sincronizando via HTTPS no domínio atual.
2. Evidência do painel Cloudflare (Access cobrindo admin e API de superuser;
   rate limit em `auth-with-password`) ou decisão registrada de não aplicar,
   com risco aceito.
3. Corpo da issue atualizado ou substituído por issue nova no mapa atual.

### Gates humanos

Painel Cloudflare/Zero Trust; build e redeploy em tablets físicos; qualquer
mudança de DNS/firewall.

## #268 — App do turista na Play Store (TWA de /atrativos)

Estado: **aberta**, mas o escopo de código foi entregue e as decisões que o
corpo marca "pendente" foram tomadas. O corpo está desatualizado em relação à
`main`; `docs/product/PLAY_STORE_LISTING.md` (atualizado no #339) é a fonte
mais recente e mesmo ele pede confirmações ao vivo.

### Já entregue (evidência)

- Código da TWA no #269 (merge `a17de42`), com ajustes #272 (privacidade e
  envio à Play), #273 (CI `twa-release`), #275 (variáveis do Hub no compose) e
  release automatizada #281, conforme a ficha.
- Manifesto próprio em `/atrativos/manifest.webmanifest`
  (`hub/src/app/atrativos/manifest.webmanifest/route.ts`, ligado só no layout
  de `/atrativos`), `/.well-known/assetlinks.json` lendo `TWA_PACKAGE` e
  `TWA_SHA256_FINGERPRINTS` do ambiente (devolve `[]` sem elas), página
  `/privacidade`, página offline `/atrativos/offline` com
  `hub/public/sw-atrativos.js`, e `robots.txt` liberando `/.well-known/`.
- Decisões do mantenedor registradas em `apps/tourist-twa/README.md`
  (14/12/2026): pacote `org.triovia.jalapao.atrativos`, origem
  `guia.triovia.org`, conta da Play do mantenedor, chave de upload nova fora
  do repositório com Play App Signing. `apps/tourist-twa/twa-manifest.json`
  já traz pacote/origem reais; o único placeholder é o caminho local da chave.
- A ficha marca os itens técnicos do §9 como feitos, com ressalvas de
  confirmação ao vivo (assetlinks na origem, ferramenta oficial do Google,
  teste em aparelho).

### Restante real

- **Publicação na Play:** conta, taxa, termos, faixas de teste e questionários
  no Play Console são gate do mantenedor; a ficha declara que **não foram
  verificados** nesta auditoria (main `6bd1a2e`) e esta frente também não os
  verificou. Não afirmar app publicado.
- **Confirmações ao vivo:** resposta de `assetlinks.json` em
  `guia.triovia.org`, listagem na ferramenta oficial de Digital Asset Links,
  teste em aparelho com/sem Chrome atualizado e link externo (Maps) fora da
  TWA — itens abertos no §9 da ficha.
- **Ficha da loja:** capturas finais, retenção de registros do servidor e
  e-mail de contato da política de privacidade, responsável declarado
  (UFT/FAPT/SEPLAN a confirmar) — pendências listadas na própria ficha.
- `/fila` na TWA continua fora de escopo (v2); com o push do #337, revisitar a
  decisão é do mantenedor, não desta auditoria.

### Critérios de fechamento sugeridos

1. Evidência de publicação (link da Play ou faixa de teste ativa) ou decisão
   registrada de adiar, com o restante movido para issue de lançamento.
2. Assetlinks ao vivo confirmado (resposta 200 JSON + ferramenta do Google).
3. Ficha sem pendências de contato/retenção/responsável.

### Gates humanos

Conta e publicação na Play; chave de upload e Play App Signing; questionários
de segurança de dados; decisão sobre `/fila` na TWA.

## #320 — Folio multi-tablet: sync-down de folios/charges e proteção contra duplicata

Estado: **aberta**, mas a implementação foi mesclada. Os critérios de aceite da
issue foram atendidos no código; o que falta é a evidência complementar que a
própria issue declara não bloquear o PR.

### Já entregue (evidência)

- PR #328 mesclado em 17/12 (`de71918`, com `ebcbe16`
  `feat(folio): sync-down multi-tablet e convergencia de duplicata (#320)`):
  `lib/services/folio/folio_sync_down.dart` com escopo por `place_id`, fusão
  sem regressão de estado, proteção de mutação pendente na outbox e convergência
  de abertura duplicada offline para o folio aceito pelo servidor.
- Ligado no ciclo existente: `syncDownFolios()` em
  `lib/providers/place_provider.dart` no mesmo ciclo de 20 s do `pullPeers`,
  também no `forceSync` e ao assumir o local — sem reiniciar o app.
- Testes: `test/services/folio/folio_sync_down_test.dart` (e
  `folio_settlement_sync_test.dart` para o settlement). O PR registra ainda a
  correção de formato de id do PocketBase que bloqueava o sync-down.

### Restante real

- **Validação em 2 tablets físicos** no mesmo atrativo (folio aberto num,
  lançado/fechado no outro, conflito offline e reconexão) — evidência
  complementar posterior segundo a issue; sem registro datado nesta auditoria.
- Nenhum item de código do escopo original foi identificado como faltante.
  Riscos de cobrança em produção (preço server-side, conta de serviço,
  ativação do `/conta/<token>`) são de outras frentes/issues, não do #320.

### Critérios de fechamento sugeridos

1. Registro da validação em 2 tablets (data, aparelhos, cenário, resultado) ou
   decisão do mantenedor de fechar só com a evidência automatizada do #328.
2. Fechamento citando #328 e este documento.

### Gates humanos

Validação em aparelhos físicos e dado de campo; decisão de fechar.

## #323 — Upload de fotos do cadastro do local (PlaceFormScreen) para o PocketBase

Estado: **aberta**; a decisão humana prévia foi tomada e a implementação
mesclada. O corpo ainda descreve o estado anterior ("upload não implementado",
gate de schema pendente) e deve ser atualizado ou substituído pela evidência.

### Já entregue (evidência)

- Decisão do mantenedor em 18/12: opção (b), galeria com até 5 fotos (registrada
  no PR #341 e no cabeçalho de `lib/services/places/place_gallery.dart`).
- PR #341 mesclado (`890b8ce`): migration idempotente
  `1798500000_gal1_places_gallery` (`places.gallery`, até 5 arquivos, 5 MiB,
  `image/jpeg|png|webp`, thumbs do IMG-2), rascunho persistido em documentos do
  app (fechar/reabrir não perde), upload pela outbox P1 com nome determinístico
  por hash SHA-256 e retry sem duplicar, erros visíveis ao operador, e Hub
  exibindo a 1ª foto da galeria quando não há `places.image`.
- Testes: `test/services/places/place_gallery_test.dart` e
  `hub/tests/place-gallery.test.ts` (validação por assinatura, teto, dedup,
  retry idempotente, precedência de imagem).

### Restante real

- **Aplicar a migration** `1798500000` em staging e produção (com backup) —
  o PR declara explicitamente que nada foi aplicado; sem ela, a galeria fica
  vazia e nada quebra, mas também nada sobe.
- **Validação ponta a ponta:** foto escolhida num tablet real subindo e
  aparecendo no Hub/atrativos, inclusive offline → reconexão sem duplicar.
  Sem evidência datada nesta auditoria.
- **Fora do recorte entregue** (declarado no PR): editar galeria de local já
  existente e remover foto remota. Se o mantenedor quiser, é issue nova.

### Critérios de fechamento sugeridos

1. Migration aplicada em staging (e produção, quando o mantenedor decidir) com
   registro datado e backup.
2. Evidência de validação em tablet + Hub (foto visível, retry sem duplicar).
3. Fechamento citando #341 e este documento; edição/remoção remota, se
   desejada, em issue própria.

### Gates humanos

Aplicar migration em staging/produção; validação com foto e aparelho reais;
decisão sobre editar/remover galeria existente.

## Resumo para decisão do mantenedor

| Issue | Código na `main` | Restante real | Fecha quando |
|---|---|---|---|
| #215 | Fila quase toda entregue (#233–#247, #294, #337) | Beija-Flor, regras PB no painel, Naturatins, glossário, decisões de campo | Restante extraído + evidências de operação |
| #46 | Cleartext removido (#48); staging no mapa atual | Tablet real via HTTPS, Access/rate limit no painel, corpo desatualizado | Evidência de campo + painel (ou risco aceito) |
| #268 | TWA completa no código (#269 e ajustes); decisões tomadas | Publicação na Play, assetlinks ao vivo, ficha | Evidência de publicação ou adiamento registrado |
| #320 | Sync-down mesclado (#328) com testes | Validação em 2 tablets físicos | Registro da validação ou fechamento só com testes |
| #323 | Galeria mesclada (#341) com testes | Migration aplicada + validação tablet→Hub | Migration + evidência ponta a ponta |

Nada neste documento autoriza merge, fechamento de issue, migration em
produção, publicação ou ação em painel/aparelho — são gates do mantenedor.
