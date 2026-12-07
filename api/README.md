# jalapao-api — scaffold da API v1 (FastAPI + PostgreSQL)

Scaffold mínimo do backend autoritativo definido pela ADR 0001 (Opção C) —
issue [#116](https://github.com/rafaloct/jalapao-monitor-v2/issues/116),
promovida à fila pelo mantenedor. Este diretório é novo e não altera
`lib/`, `hub/`, `ops/` nem o backend PocketBase atual, que permanecem
intocados e operacionais.

## O que o scaffold contém

- `app/main.py` — aplicação FastAPI com lifespan que cria o schema
  (`create_all`; Alembic/migrations são tarefa posterior).
- `GET /health` — endpoint de saúde; responde `200` com `db: "up"` ou
  `503` com `db: "down"`.
- `POST /v1/commands` — recebe o envelope de comando de
  `docs/contracts/schema/command-envelope.schema.json`, persiste o evento
  na série imutável `events` e responde o envelope de confirmação
  (`applied | duplicate | rejected`), conforme
  `docs/contracts/monitoring-session.md` §1–§3.
- `GET /v1/commands/{idempotency_key}` — consulta de resultado F3: reproduz
  a confirmação original (`monitoring-session.md` §7).
- `app/models.py` — modelo de eventos persistido: série imutável com
  dedup por `actor_id + device_id + idempotency_key` (constraint real, com
  tratamento de corrida via `IntegrityError`).
- `tests/` — pytest + httpx contra SQLite em memória (o modelo usa
  `JSON().with_variant(JSONB, "postgresql")` para portabilidade; o alvo de
  produção é PostgreSQL).

## Como subir localmente

```bash
cd api
python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"
docker compose up -d db        # postgres:16-alpine descartável
cp .env.example .env           # opcional — default já aponta para o compose
.venv/bin/uvicorn app.main:app --port 8000
```

Verificação:

```bash
curl localhost:8000/health
curl -X POST localhost:8000/v1/commands -H 'content-type: application/json' -d '{
  "schema_version": "1.0.0", "command": "session.open",
  "idempotency_key": "3f8b2c1a-aaaa-4bbb-8ccc-111111111111",
  "actor_id": "act_synth01", "device_id": "dev_synth01",
  "occurred_at": "2026-10-08T13:10:00Z",
  "payload": {"place_id": "plc_synth01", "shift": "morning"}}'
```

Testes: `.venv/bin/pytest` (não exige Postgres — usa SQLite em memória).

## Backend `shadow` — produtor do pipeline GCP (GCP-3B)

Com `JALAPAO_API_BACKEND=shadow`, `POST /v1/commands` vira **produtor** da
Fase 1 Sombra GCP (`docs/architecture/GCP-SOUTHAMERICA-EAST1.md` §1): em vez
de persistir no Postgres, publica o envelope no Pub/Sub para a Cloud
Function `ingest_idempotente` (em `ops/gcp/shadow/function/`) aplicar a
dedup e gravar no Firestore. O caminho `postgres` é o default e permanece
inalterado — todo código Google usa import lazy e só é exigido via extra
`pip install ".[shadow]"`.

Variáveis (prefixo `JALAPAO_API_`):

| Env | Default | Uso |
|---|---|---|
| `BACKEND` | `postgres` | `postgres` = autoritativo GH-116; `shadow` = produtor Pub/Sub |
| `GCP_PROJECT` | `""` | **obrigatório** em `shadow` — projeto GCP (topic path + aud JWT) |
| `PUBSUB_TOPIC` | `jalapao-ingest` | tópico de ingestão |
| `FIRESTORE_LEDGER_COLLECTION` | `idempotency_ledger` | coleção do ledger da função |
| `FIRESTORE_LOOKUP_COLLECTION` | `idempotency_lookup` | coleção auxiliar da API: `TENANT#t#LOOKUP#{key}` → actor/device, para resolver o doc id `TENANT#t#IDEMP#actor#device#key` do ledger no GET (os campos persistidos pela função não permitem `.where` pela chave) |
| `DEFAULT_TENANT` | `jalapao` | tenant quando a auth não fornece claim `tenant_id` |
| `AUTH_MODE` | `none` | `none` = sem verificação; `identity_platform` = Bearer JWT Identity Platform (RS256, `iss=https://securetoken.google.com/<GCP_PROJECT>`, `aud=GCP_PROJECT`; custom claims `tenant_id`/`role`) — 401 em token ausente/inválido |

Semântica do POST em `shadow`:

- Schema major incompatível → `rejected` (nada publicado). Chave já
  confirmada no ledger → `duplicate`/`422` por fingerprint, sem republicar
  — paridade com a dedup da função.
- Comando novo → publica com `ordering_key = {tenant_id}#{place_id}`,
  `tenant_id`/`place_id`/`actor_id`/`device_id` em message attributes (o
  envelope público é `additionalProperties:false` — contexto não vai no
  body) e `place_id = payload["place_id"] or "unknown"` (mesma derivação da
  função). Resposta: `status="accepted"` com `event_id` nulo — o enum do
  contrato não tem status de fila e `applied` confirmaria antes do evento
  existir; a confirmação autoritativa chega via `GET /v1/commands/{key}`
  quando a função grava o ledger (404 enquanto não houver confirmação ou
  após o sweep da TTL do ledger — o GET só resolve chaves publicadas por
  esta API).
- Chamadas aos SDKs Google são síncronas e rodam via `asyncio.to_thread`.

## Docker (Cloud Run `jalapao-ingest-api`)

`Dockerfile` multi-stage `python:3.12-slim` (venv com `".[shadow]"`,
usuário não-root, `uvicorn` em `${PORT:-8080}` — contrato Cloud Run).
Contexto de build: `api/` (ver `.dockerignore`).

```bash
docker build -t jalapao-ingest-api api/
docker run -p 8080:8080 \
  -e JALAPAO_API_BACKEND=shadow \
  -e JALAPAO_API_GCP_PROJECT=<projeto> \
  jalapao-ingest-api
# ADC via service account do Cloud Run (Sem segredos no env file em produção)
```

## Limites do scaffold (fora de escopo, tarefas seguintes)

- **Semântica por comando:** pré-condições, transições de estado, chaves
  naturais com unicidade e códigos de conflito de `session.open/close/correct`,
  `queue.*`, `visit.*` etc. O scaffold valida o **envelope**, persiste o
  evento e resolve `entity`/`entity_id` por mapeamento genérico
  (`app/targets.py`); correcções (`*.correct`) e comandos sem ref no payload
  recebem `entity_id` gerado — ver docstring do módulo.
- **Autenticação/autorização:** `actor_id`/`device_id` ainda não são
  conferidos contra credenciais de transporte nem contra a matriz #13 —
  dependência declarada na issue (`DEPENDS_ON=#13`). O scaffold roda sem
  auth apenas em desenvolvimento local.
- **Realtime (SSE), projeções por audiência, projeção pública e exportação
  de pesquisa** — ADR §6/§8, tarefas próprias.
- **Migrations versionadas (Alembic), CI do serviço Python e deploy
  (Dokploy/staging)** — provisionamento é decisão D-E da ADR; `docker-compose.yml`
  aqui é só dev local.
- Nenhum acesso a dados reais, hardware de campo ou ambiente operacional.
