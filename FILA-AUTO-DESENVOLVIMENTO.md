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

- [x] Hub — Validar wiring `NEXT_PUBLIC_PB_URL` (build-time) em `hub/src/lib/pb.ts`, `places-service.ts` e `next.config.mjs` contra `https://pb-jalapao-staging.ipexdesenvolvimento.cloud`; documentar divergências e corrigir o que estiver no escopo #P1 #hub #infra → commit ad6eceb
- [x] Docs — Atualizar `docs/operations/ENVIRONMENTS.md` com os domínios reais `pb-jalapao[-staging].ipexdesenvolvimento.cloud` e `jalapao[-staging].ipexdesenvolvimento.cloud`, o fluxo `--dart-define-from-file=env/*.local.json` e o mapa staging/produção #P1 #docs → commit 114e3b8
- [x] Tooling — Criar `tooling/ci/smoke_staging.sh`: valida `GET /api/health` do PocketBase staging e produção via HTTPS + HTTP 200 do hub; saída clara PASS/FAIL por endpoint #P2 #infra → commit 57476ed
- [x] PocketBase — Auditar `ops/pocketbase/pb_migrations` vs schema esperado em `docs/POCKETBASE_SCHEMA.md`; documentar drift e propor migration de reconciliação se houver gap real #P1 #backend → commit fe0e980
- [x] App — Revisar `lib/config/app_config.dart` e `android/app/build.gradle*` para garantir flavors `staging`/`production` funcionando com `--dart-define-from-file`; corrigir o que estiver quebrado no escopo #P2 #app → commit 58410db
- [x] Docs — Escrever `docs/operations/DOKPLOY_RUNBOOK.md`: deploy via `ops/dokploy`, volumes, domínios, backup de `pb_data`, rollback e procedimento de migração entre VPS #P1 #docs #infra → commit 3a910e8
- [x] Ideação — Revisar epics #6–#15 e issues abertas e propor decomposição em tarefas `agent:ready` de escopo pequeno; registrar propostas como comentário nas issues ou draft PR de docs #P2 #docs → commit d85ff6f

## Bloqueadas — exigem humano

_(vazio — o loop move itens para cá com `#manual` + motivo)_

## Concluídas

_(o loop marca as tarefas concluídas movendo-as para cá, ou marca `- [x]` na mesma linha)_
