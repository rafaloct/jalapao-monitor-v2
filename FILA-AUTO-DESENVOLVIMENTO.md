# Fila Auto-desenvolvimento — Jalapão Monitor v2

> **AUTONOMY_ALLOWED=LOOP** — declaração permanente do mantenedor (Rafael,
> 2026-11-17) autorizando o loop autônomo definido em `AGENTS.md` §"Modo LOOP
> autônomo". Agente executor: Devin CLI com modelo SWE-2 (`loop-devin.sh`).
> Protocolo completo: `docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md`.

## Como o loop consome esta fila

- O loop pega a **primeira** linha `- [ ]` da seção **Pendente**, de cima para
  baixo, e trabalha somente nela.
- Tags no fim da linha são metadados de roteamento, não parte da tarefa:
  `#P0`–`#P3` prioridade · `#manual` nunca executar · `#docs` `#infra`
  `#backend` `#hub` `#app` `#ci` área.
- Ao concluir: marcar `- [x]` **na mesma linha** com sufixo ` → commit <sha>`.
- Se a tarefa exigir ação humana (segredo, dashboard, hardware, dados reais,
  decisão de produto): mover a linha para **Bloqueadas — exigem humano**,
  adicionar `#manual` e registrar o motivo no log do ciclo.
- Nunca executar duas tarefas no mesmo ciclo; nunca promover item de
  Bloqueadas para Pendente sem o humano remover `#manual`.

## Pendente

- [x] GH-110 Restore drill de pb_data em staging com evidência (issue #110) #P1 #infra → commit 460a873
- [x] GH-111 Plano de observabilidade para a stack Dokploy (issue #111) #P1 #infra → commit 0ae2c70
- [x] GH-112 Política de atualização da frota OTA/janelas/rollback (issue #112) #P1 #infra → commit 41638b1
- [x] GH-113 Plano de piloto draft — recorte, gates e métricas (issue #113) #P1 #docs → commit 18da63b
- [x] GH-114 Spec de dataset sintético de campo para staging (issue #114) #P1 #docs → commit dd06b0e
- [x] GH-115 Checklists de validação de campo por etapa do piloto (issue #115) #P1 #docs → commit 044eb76
- [x] GH-87 Spec da interface PrinterAdapter LAN/USB/Bluetooth (issue #87) #P1 #docs → commit 61958db
- [x] GH-88 Spec de fechamento diário e conciliação por atrativo (issue #88) #P1 #docs → commit b1f27ce
- [x] GH-89 Schema de métodos de pagamento configuráveis por empreendimento (issue #89) #P1 #docs → commit 31550be
- [x] GH-116 Scaffold da API v1 FastAPI+PostgreSQL — gap estrutural (issue #116) #P1 #infra → commit 5f0aaa0

- [x] GH-105 Estender THREAT_MODEL às superfícies futuras e promover aprovação (corpo em ) #P0 #docs → commit 5183488
- [x] GH-108 Inventário de dispositivos — schema e registro inicial (corpo em ) #P1 #infra → commit 53b7854
- [x] GH-97 Taxonomia canônica de eventos da plataforma (corpo em ) #P1 #docs → commit 347dc5b
- [x] GH-85 Contrato de recibo operacional não-fiscal — senha/grupo (corpo em ) #P1 #docs → commit ddf4648
- [x] GH-94 Contrato de limite operacional e indicadores ambientais (corpo em ) #P2 #docs → commit d20829f
- [x] GH-90 Contrato de conteúdo público do atrativo (corpo em ) #P2 #docs → commit 8680f15
- [x] GH-106 Spec de provisionamento e ciclo de vida de dispositivos (issue #106) #P0 #docs → commit a124468
- [x] GH-107 Draft de política de retenção e minimização de PII (issue #107) #P0 #docs → commit 679f74f
- [x] GH-98 Contratos queue.enter/leave/call e visit.enter/exit (issue #98) #P1 #docs → commit b863ca9
- [x] GH-86 Contrato dos eventos payment_event e print_event (issue #86) #P1 #docs → commit 68af37d
- [x] GH-99 Spec de qualidade e completude de dados (issue #99) #P1 #docs → commit ea91444
- [x] GH-100 Dicionário de dados + regras de anonimização para pesquisa (issue #100) #P1 #docs → commit d437b78
- [x] GH-101 Spec de export reproduzível e lineage para pesquisa (issue #101) #P1 #docs → commit 7b019d6
- [x] GH-109 Spec de heartbeat e alerta de offline da frota (issue #109) #P1 #infra → commit 8d4b884


- [x] Hub — Validar wiring `NEXT_PUBLIC_PB_URL` (build-time) em `hub/src/lib/pb.ts`, `places-service.ts` e `next.config.mjs` contra `https://pb-jalapao-staging.ipexdesenvolvimento.cloud`; documentar divergências e corrigir o que estiver no escopo #P1 #hub #infra → commit ad6eceb
- [x] Docs — Atualizar `docs/operations/ENVIRONMENTS.md` com os domínios reais `pb-jalapao[-staging].ipexdesenvolvimento.cloud` e `jalapao[-staging].ipexdesenvolvimento.cloud`, o fluxo `--dart-define-from-file=env/*.local.json` e o mapa staging/produção #P1 #docs → commit 114e3b8
- [x] Tooling — Criar `tooling/ci/smoke_staging.sh`: valida `GET /api/health` do PocketBase staging e produção via HTTPS + HTTP 200 do hub; saída clara PASS/FAIL por endpoint #P2 #infra → commit 57476ed
- [x] PocketBase — Auditar `ops/pocketbase/pb_migrations` vs schema esperado em `docs/POCKETBASE_SCHEMA.md`; documentar drift e propor migration de reconciliação se houver gap real #P1 #backend → commit fe0e980
- [x] App — Revisar `lib/config/app_config.dart` e `android/app/build.gradle*` para garantir flavors `staging`/`production` funcionando com `--dart-define-from-file`; corrigir o que estiver quebrado no escopo #P2 #app → commit 58410db
- [x] Docs — Escrever `docs/operations/DOKPLOY_RUNBOOK.md`: deploy via `ops/dokploy`, volumes, domínios, backup de `pb_data`, rollback e procedimento de migração entre VPS #P1 #docs #infra → commit 3a910e8
- [x] Ideação — Revisar epics #6–#15 e issues abertas e propor decomposição em tarefas `agent:ready` de escopo pequeno; registrar propostas como comentário nas issues ou draft PR de docs #P2 #docs → commit d85ff6f


- [x] J-1 Issues agent:ready — Converter a decomposicao dos epics (#6-#15, ver docs/ideation do commit d85ff6f) em issues GitHub `type:task` + `agent:ready` + criterios de aceite, alimentando a fila real do projeto #P1 #docs → commit 19d3b74
- [x] J-2 Deploy Hub Next.js — Conectar source Git no Dokploy (compose `ops/dokploy` ja versionado), subir hub staging em `jalapao-staging.ipexdesenvolvimento.cloud` com `NEXT_PUBLIC_PB_URL` correto e validar /api/health + pagina inicial #P1 #infra → commit 85152d1
- [x] J-3 Verificacao app↔PB staging — Rodar app Flutter em modo staging contra `pb-jalapao-staging.ipexdesenvolvimento.cloud` com dados migrados (places/visits reais): login, lista de atrativos, check-in e sync offline→online. **Decisao do usuario: evidencia do app via AWS Device Farm (Pixel 8 Pro, projeto arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf, profile `devicefarm`, pool Top Devices, 1 device/run) — NAO usar AVD/emulador local.** Camada de dados ja provada (8/8 PASS); falta evidencia visual: schedule-run BUILTIN_EXPLORER ou instrumentation no APK staging ja compilado, list-artifacts p/ screenshots/video #P1 #flutter → commit 94e16f5
- [x] J-6 E2E AWS Device Farm — Rodar integration_test do app Flutter em device FISICO real (us-west-2) via `aws devicefarm` profile `devicefarm` no runner: `create-upload` APK staging + instrumentation test APK, `schedule-run` no projeto arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf (pool Top Devices, ex.: Pixel 8 Pro A14), `list-artifacts` p/ screenshots/logcat/video do agente. Budget cap US$50 armado; usar 1 device/run #P1 #infra #flutter → commit 07454dc
- [x] J-4 Reconciliar PRs abertas — Avaliar PRs #80, #81, #82 (drafts antigos): fechar obsoletos com comentario OU rebasear e concluir se ainda relevantes #P2 #docs → commit 289bd71
- [x] J-5 Smoke test pos-merge main — Validar que o merge #83+#84 nao quebrou o deploy Dokploy (pb prod + pb staging healthy, domains respondendo) #P1 #infra → commit 9739205

- [x] J-7 Deploy Hub producao — Espelhar J-2 em producao: compose `ops/dokploy` com app `jalapao-hub` apontando domínio `jalapao.ipexdesenvolvimento.cloud` (hoje 404), `NEXT_PUBLIC_PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud`, TLS valido, /api/health e home 200 #P1 #infra → commit c8ca3fb
- [x] J-8 Smoke app↔PB producao — Build flavor `production` (dart-define `PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud`) + harness de camada de dados contra pb prod: health, sync-down places, auth gate; documentar se base prod esta vazia (staging tinha 5 places migrados) #P1 #flutter → commit 5748a89
- [x] J-9 Video+screenshots do app em uso — AWS Device Farm no APK `production` (arm64): schedule-run BUILTIN_EXPLORER (crawl automatico gera video+screens sem credencial) OU instrumentation se conta gestor existir; projeto arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf, pool Top Devices (1 device/run); `list-artifacts` + download do VIDEO mp4 e PNGs p/ `docs/evidence/app-prod-*/` (ou artefato acessivel ao usuario) — entregavel e o video/prints, nao so exit code #P1 #flutter #infra → commit 211b19a

- [x] Re-rodar walkthrough J-6 INSTRUMENTATION em staging real — conta gestor sintética JÁ provisionada por Devin em 2026-11-19 (`gestor-e2e@example.invalid` / `e2e-gestor-sintetico`, role `coordenador`, verified=true, id `eg0oggjhrjfjmbw` — credenciais também no env do compose staging no Dokploy + superuser e2e-admin@ipexdesenvolvimento.cloud criado). Migration `1791518600_users_role.js` aplicada manualmente no staging (campo `role` não existia — verificar se `1791517999_collections_snapshot.js` e `1794933300` também devem rodar em staging/prod). Re-rodar: `flutter test integration_test/baseline_operational_walkthrough_test.dart --flavor staging --dart-define=PB_URL=https://pb-jalapao-staging.ipexdesenvolvimento.cloud --dart-define=TEST_GESTOR_EMAIL=gestor-e2e@example.invalid --dart-define=TEST_GESTOR_PASSWORD=e2e-gestor-sintetico` para run verde ponta a ponta (issue #24, `baseline_operational_walkthrough_test.dart:540`) #P1 #flutter #backend → commit 635e6fc
- [x] UI-1 Redesign Hub Next.js + otimizacao — spec docs/design/REDESIGN-UI-JALAPAO-2026-11-21.md (secao hub): taste skill + teoria de docs/research/LITERATURE_MAP.md (Bollenbach ocupacao glanceable, Neubig estado por regra visivel, Putjorn capacidade dinamica, Sarigiannidis pressao por visitante); screenshots Playwright desktop+mobile, critica visual com visao do agy, evidencia em docs/evidence/ui-redesign/; performance: bundle/fonts/imagens medidos antes-depois #P1 #hub → commit 33eadab
- [x] UI-2 Redesign telas app Flutter + otimizacao — mesma spec (secao app): elevar hierarquia sobre JalapaoTheme existente SEM trocar paleta (terra/fervedouro/capim), alvos de toque >=48dp, estados de ocupacao/fila inequivocos para operador com luva e sol; zero regressao de sync offline/fila PocketBase/contratos de eventos; flutter analyze + flutter test verdes (inclui jalapao_theme_contrast_test); evidencia visual before/after #P1 #app #flutter → commit a572597

## Onda AUDITORIA-AWS — da auditoria docs/audit/AUDITORIA-AWS-FAPT-2026-11-21.md

> Auditoria tecnica do mantenedor cruzando as 8 telas com o Edital FAPT/SEPLAN 02/2024 (Anexo XII) e a legislacao vigente de voucher/TTS. Ordem obrigatoria: AUD-1 (validacao normativa) ANTES de qualquer regra legal; depois fixes de codigo; depois arquitetura AWS. Invariante: zero regressao de sync offline/contratos; LGPD minimizacao e CLPI sao requisitos de aceite.

- [x] AUD-1 Verificacao normativa das leis citadas na auditoria — validar cada diploma em fonte oficial antes de codar regra legal: Mateiros Lei 154/2017 (Voucher Unico), Decreto 131/2019 (app offline + envio diario SEDEMATUR), LC 003/2026 + Decreto 099/2026 (TTS, papeis, isencoes, areas controladas), Lei 174/2019 + IN Naturatins 010/2023 (condutor), Estado INC 03/2021 + IN Sectur-TO 001/2022 (capacidade diaria 200/dia, Voucher Digital), Lei 1.558/2023 Dianopolis, Decretos 025-027/2026 Lizarda, Leis 294/2021 e 349/2026 Sao Felix, Decreto 068/2026 Aurora, Lei 9.985/2000, Lei 12.651/2012, LGPD arts 6/11, Lei 14.129/2021, Lei 15.180/2025. Fontes: Diario Oficial de Mateiros/API Barco Digital, ALETO, planalto, Legislacao Secundaria, sites Naturatins/Sectur-TO. Saida: docs/research/NORMAS-VERIFICADAS-JALAPAO.md com matriz norma-vigencia-artigo-exato-requisito-sistema-status #P0 #docs #backend → commit 37180e1
- [x] AUD-2 Schema: tipos praia_fluvial + barreira_controle e tabela de capacidade normativa unificada — adicionar os 2 tipos de atrativo exigidos pelo territorio (prainhas ASCOFAGAITA, postos TTS do Dec. 099/2026); criar tabela versionada unica de capacidade por atrativo (instantanea + cota diaria, fonte normativa) consumida por app Flutter e Hub — eliminar divergencia Formiga 25 vs 100. Migration PocketBase + app + hub; contratos de eventos intactos #P0 #backend #app #hub → commit 5a54042
- [x] AUD-3 Codigos efemeros de grupo + ajustes manuais auditaveis — substituir rotulos livres de grupo ("Familia Veredas" etc., risco LGPD Art.6 III) por codigos efemeros G-### gerados no registro; todo ajuste manual de contagem vira evento auditavel imutavel com motivo obrigatorio (poder de policia Dec.099/2026 + baseline limpo para IA futura). App + sync + hub #P0 #app #backend → commit 61a98d6
- [x] AUD-4 Trava ecologica no redirecionamento do Hub — getOperationalDirective/diretriz de acao deve respeitar: cota diaria restante, distancia/tempo de estrada real entre atrativos, status active e aprovacao comunitaria; PROIBIDO redirecionar para atrativo >80% da cota diaria ou sem status active (trava etica do Anexo XII anti-concentracao algoritmica) #P1 #hub #backend → commit 19765a0
- [x] AUD-5 CLPI: aprovacao comunitaria obrigatoria no pending->active + segregacao de dados comunitarios — endurecer o funil de consentimento: pending->active exige registro de aprovacao da associacao comunitaria (ASCOFAGAITA/Povoado do Prata); preparar segregacao dos dados comunitarios (pontos_mapa_falado.geojson, audios, TCLEs) em estrutura isolada da camada publica, alinhada ao bucket WORM da AWS-2 #P1 #backend #hub → commit a3b315c
- [x] AWS-1 Plano de arquitetura AWS sa-east-1 — docs/architecture/AWS-SA-EAST-1.md baseado na auditoria secao AWS: 4 camadas (Flutter offline+validacao QR voucher por chave publica KMS ECDSA sem CPF; API Gateway HTTP+SQS FIFO+Lambda idempotente substituindo polling 30s; DynamoDB On-Demand Fase 1A ou RDS PostGIS Fase 1B + S3 Object Lock WORM para ASCOFAGAITA; Hub Amplify/CloudFront + Cognito RBAC 6 papeis), custos ~US$32/mes Fase 1A vs ~US$18 VPS atual, separacao EC2-dev vs producao, roadmap Horizontes 1-3, criterios de migracao e rollback. DEPENDE de AUD-1 (normas verificadas) para a camada voucher/TTS #P1 #docs #infra → commit fc16af8
- [x] TV-1 Modo TV kiosk no Hub (fluxo em telao para entrada e atrativo) — Nova rota /tv em hub/src/app/ (Next.js, aditiva — nao alterar page.tsx existente): visao para TV de parede sem interacao, tipografia grande (numeros >=48px), alto contraste, fundo escuro, auto-refresh 15-30s via polling/realtime PocketBase existente. Dois modos via query param: sem param = visao territorial (resumo por atrativo: lotacao atual, entradas/saidas ultima hora, fluxo liquido, status) para TV da bilheteria; ?place=<id> = foco em um atrativo especifico (fila, dentro, fluxo, alertas) para TV no local. Respeitar prefers-reduced-motion, usar helpers tz.ts (BRT) e places-service.ts existentes, zero dependencias novas. Criterio: npm run build do hub/ verde + rota /tv renderiza sem erros + mobile/desktop ok. #P1 → commit b6aa854

- [x] AWS-2 Fundacao AWS Fase 1A (parcial, seguro) — executar docs/architecture/AWS-SA-EAST-1.md secao 9 (handoff) + criterios Go/No-Go da secao 7.1 Fase 0: IaC versionado em ops/aws/foundation/ (Terraform; backend S3 bootstrap em bucket jalapao-tfstate-* criado antes do apply), tags project=jalapao-monitor + managed_by=iac, regiao sa-east-1. CONTEXTO: ciclo anterior ja criou ops/aws/foundation/{main.tf,variables.tf} (WIP commitado) — CONTINUAR e corrigir, nao recomeçar. aws_account_id = "634781127625" (identificador publico da conta, nao e segredo — usar como default da variable ou terraform.tfvars). CHECKLIST OBRIGATORIO da spec §9 que o WIP pode ter deixado de fora — verificar um a um: (1) chave KMS alias/jalapao-clpi-community-vault com rotacao anual; (2) bucket jalapao-clpi-worm-sa-east-1-<account-id> com BlockPublicAccess 100% + versioning + SSE-KMS apontando para a chave KMS + ObjectLock COMPLIANCE 3650 dias; (3) bucket versionado jalapao-normative-watch-sa-east-1-<account-id>; (4) Lambda Python monitor_delta.py (vigilancia normativa semanal: API Barco Digital Mateiros + DOE-TO + portais COMURJA — verificar se ja existe monitor_delta.py no repo para portar) + agendamento semanal (EventBridge Scheduler ou rule — o plano cita Scheduler) + topico SNS de alertas ao Hub; (5) AWS Budgets com alertas 50%/80%/100%. EXECUCAO: TODA chamada aws/terraform com prefixo AWS_PROFILE=jalapao-aws (AWS_PROFILE=bedrock do env e exclusivo do modelo do agente — NAO usar para infra); binarios em ~/.local/bin/ (aws e terraform estao instalados); role de execucao jalapao-lambda-exec JA EXISTE — iam:Passrock liberado somente para ela, NAO criar outras roles. MODO HEADLESS: NUNCA pedir input ao usuario — todo comando e nao-interativo; valores faltantes use defaults sensatos documentados (account_id acima). G1 APROVADO pelo mantenedor em 2026-11-24 (~US$32/mes Fase 1A). PROIBIDO: carregar dados reais da comunidade no cofre WORM (G7 pendente — bucket fica vazio), tocar PocketBase/Hub/Dokploy/producao/staging, commitar segredos ou terraform.tfstate, criar recursos fora de sa-east-1 ou fora do prefixo jalapao-*. ESTADO REAL VERIFICADO 2026-11-24: NENHUM recurso jalapao-* existe na AWS ainda (0 buckets, 0 aliases KMS) — terraform apply NUNCA rodou com sucesso; commit 4ea465d e so WIP de codigo. PROXIMO PASSO OBRIGATORIO: revisar main.tf completo vs checklist, terraform init+plan+apply com AWS_PROFILE=jalapao-aws, depois Go/No-Go: IaC revisavel commitado, DeleteObject recusado no bucket WORM comprovado (aws s3api delete-object deve falhar), BlockPublicAccess verificado, 1a execucao do monitor_delta gera snapshot S3 + notificacao SNS, Budgets ativos — registrar evidencias no corpo do commit. #P1 #infra #backend → commit 1611500
## Bloqueadas — exigem humano



## Concluídas

_(o loop marca as tarefas concluídas movendo-as para cá, ou marca `- [x]` na mesma linha)_
