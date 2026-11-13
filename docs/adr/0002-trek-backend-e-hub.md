# ADR 0002 — TREK como backend e hub do monitor

- **Status:** `PROPOSED` — aguarda aprovação explícita de Rafael.
  Nenhuma decisão está tomada; a implementação existente é protótipo de
  ideação na branch `agent/idea-trek-backend` ([draft PR #81](https://github.com/rafaloct/jalapao-monitor-v2/pull/81))
  e não altera o comportamento padrão do app.
- **Data:** 2026-11-13
- **Base de evidência:** protótipo + análise em
  [`docs/research/TREK_BACKEND_ADAPTER.md`](../research/TREK_BACKEND_ADAPTER.md);
  backend TREK já implementado no fork `/home/codespace/TREK`
  (módulo `src/nest/monitor`, migração das 4 coleções, dashboard BRT).

## 1. Contexto

A arquitetura observada ([ADR 0001](./0001-authoritative-backend.md)) é:

- **App Flutter** offline-first: Hive local, sync-up a cada 30s e
  sync-down de `places` a cada 60s, via SDK PocketBase.
- **PocketBase** na VPS: 4 coleções (`places`, `visits`, `place_visits`,
  `reservations`), regras abertas, auth de gestor.
- **Hub Next.js**: dashboard do coordenador lendo o PocketBase.

Manter três serviços (PocketBase + Hub + futuro backend autoritativo da
ADR 0001) tem custo operacional para o contexto da pesquisa (UFT/FAPT/SEPLAN,
equipe pequena, VPS única, auditabilidade exigida). O projeto **TREK**
(NestJS + SQLite + React PWA) já oferece, num único serviço:

- API REST com auth JWT e validação Zod de contrato único;
- hub web com dashboard de ocupação/pipeline já implementado;
- upserts idempotentes por id — compatível com o modelo de sync do app.

## 2. Proposta

Adotar o **TREK como backend autoritativo e hub** do Jalapão Monitor, em
migração faseada e reversível:

1. **Adapter no app** (entregue no protótipo): `MonitorBackend` abstrai a
   escrita (`upsert`) e a leitura do catálogo (`listPlaces`);
   `PocketBaseMonitorBackend` preserva o comportamento atual como padrão;
   `TrekMonitorBackend` (`PUT /api/monitor/<col>/<id>` + Bearer) é opt-in
   por `SyncService.trek`/`PlaceProvider.trek` + `--dart-define=TREK_URL`.
2. **Piloto**: um tablet com o backend TREK em paralelo à operação
   PocketBase — dados sintéticos ou de um atrativo de teste.
3. **Cutover**: `TREK_URL` no build de campo, Hub aposentado após
   validar paridade de dashboard com o coordenador.
4. **Descomissionamento**: export final do PocketBase para auditoria;
   coleções congeladas somente-leitura.

## 3. Decisões embutidas que precisam de validação

- **Autorização por papel**: hoje o app filtra gestor/coordenador/admin
  lendo `role` do usuário PocketBase. O TREK tem login JWT e api-tokens,
  mas não o modelo de papéis — a matriz de acesso (#19/#13) precisa ser
  mapeada antes do cutover, incluindo o fluxo de aprovação de places
  (`approvePlace`/`rejectPlace`/`fetchPendingPlaces` ainda falam
  PocketBase no protótipo).
- **Offline-first preservado**: o ADR 0001 considera "backend autoritativo
  sem banco local" como alvo a testar. Esta proposta não decide isso: o
  protótipo mantém Hive + fila idempotente, e a remoção do store local —
  se confirmada — é decisão separada da ADR 0001, independente do backend.
- **Semáforo/UX do coordenador**: o hub TREK replica os KPIs do Hub
  Next.js (ocupação, pipeline fervedouro, chegadas/hora, origem) com a
  mesma política de timezone UTC→BRT; paridade visual deve ser validada
  com o coordenador antes de aposentar o Hub.

## 4. Consequências

**Positivas**

- Um serviço no lugar de dois (PocketBase + Hub): menos superfície de
  deploy, backup e credenciais na VPS.
- Contrato Zod único entre app, API e hub — divergências de schema viram
  erro de compilação/teste, não bug de produção.
- Upsert por id elimina a classe de erro "update retornou 404" e o
  limite de 15 chars de id do PocketBase.
- Auth real no backend (JWT + api-tokens revogáveis por tablet), contra
  coleções abertas atuais.

**Negativas / riscos**

- O app fica dependente de um segundo SDK HTTP (hoje `dart:io` — o
  protótipo evita dep nova, mas produção pede `http` com retry/timeout).
- Migração de dados históricos exige export do PocketBase → carga no
  TREK (script a escrever; schema já é campo-a-campo compatível).
- Dois backends durante o piloto — janela em que um write pode cair em
  um e a leitura no outro; mitigado rodando o piloto em atrativo de
  teste, nunca em produção mista.
- O TREK é um fork externo ao repo: versionamento/pin do commit consumido
  precisa entrar no plano de release.

## 5. Alternativas consideradas

- **Manter PocketBase + Hub**: custo zero de migração, mas perpetua
  coleções abertas, schema sem contrato e dois serviços. Rejeitada como
  destino; é o fallback se o piloto falhar.
- **Backend autoritativo novo (ADR 0001) sem TREK**: reinventa auth,
  validação e dashboard que o TREK já tem implementados e testados.

## 6. Critérios de sucesso do piloto

- Tablet roda um turno inteiro (fila→água→concluído) contra o TREK sem
  perda de linha — verificado comparando a contagem local com
  `GET /api/monitor/dashboard`.
- Recuperação após 30 min sem rede: fila drena sem duplicata (PUT
  repetido é retry seguro).
- Dashboard do TREK mostra os mesmos números do Hub para o mesmo dia.
- Aprovação de place pelo gestor aparece no tablet do operador em ≤60s.
