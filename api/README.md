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
- `app/auth.py` — autenticacao/autorizacao dos comandos de governanca
  (`maintenance.*`, `maintenance_plan.*`, `supplier.*`, `incident.*`,
  `decision.*`, `workflow.*`) conforme a `ACCESS_MATRIX.md` emendada
  (#170/#340): token Bearer cujo SHA-256 esta registrado em
  `JALAPAO_API_COMMAND_TOKENS_JSON` (actor/papel/escopo vem do registro,
  nunca do cliente), escrita territorial de `coordenador`/`admin`,
  `operador`/`gerente` restritos ao proprio `place_id` e aos verbos da
  matriz, `workflow.close`/`start_recovery`/`reopen` exigindo
  `decision_ref`, administracao backend so para `admin`. Sem registro
  configurado, comando de governanca e recusado (401, fail-closed).
  Testes T11/T12 em `tests/test_commands_auth.py`.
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
curl -X POST localhost:8000/v1/commands -H 'content-type: application/json' \
  -H "Authorization: Bearer <token-do-registro>" -d '{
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
- **Autenticação/autorização (parcial, #170):** comandos de governanca
  exigem token Bearer registrado e papel/escopo da matriz emendada
  (T11/T12). Comandos fora dessas familias (ex.: `session.open`) ainda nao
  impoem T1/T2/T5 quando nenhum `Authorization` e enviado, e o registro de
  tokens por env nao e o provisionamento final da matriz §5 (pareamento de
  dispositivo, contas pessoais, MFA/D6). `device_id` ainda nao e conferido
  contra credencial de dispositivo.
- **Realtime (SSE), projeções por audiência, projeção pública e exportação
  de pesquisa** — ADR §6/§8, tarefas próprias.
- **Alembic completo e deploy (Dokploy/staging)** — as migrations leves
  atuais cobrem apenas upgrades críticos autocontidos; provisionamento é
  decisão D-E da ADR e `docker-compose.yml` aqui é só dev local. O CI do
  serviço Python existe: job `ci/api` em `.github/workflows/ci.yml` roda
  `pytest` (SQLite em memória, sem segredos) em todo PR/push para `main`.
- Nenhum acesso a dados reais, hardware de campo ou ambiente operacional.
