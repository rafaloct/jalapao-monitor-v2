# jalapao-api — scaffold da API v1 (FastAPI + PostgreSQL)

Scaffold mínimo do backend autoritativo definido pela ADR 0001 (Opção C) —
issue [#116](https://github.com/rafaloct/jalapao-monitor-v2/issues/116),
promovida à fila pelo mantenedor. Este diretório é novo e não altera
`lib/`, `hub/`, `ops/` nem o backend PocketBase atual, que permanecem
intocados e operacionais.

## O que o scaffold contém

- `app/main.py` — aplicação FastAPI com lifespan que cria o schema em bancos
  novos (`create_all`) e aplica upgrades leves versionados em bancos já
  existentes (`app/schema_migrations.py`; Alembic completo segue como tarefa
  posterior).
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
- **Alembic completo, CI do serviço Python e deploy (Dokploy/staging)** —
  as migrations leves atuais cobrem apenas upgrades críticos autocontidos;
  provisionamento é decisão D-E da ADR e `docker-compose.yml` aqui é só dev
  local.
- Nenhum acesso a dados reais, hardware de campo ou ambiente operacional.
