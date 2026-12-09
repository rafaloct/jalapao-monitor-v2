# PAY-7a — Evidência: migration RBAC `users` (issue #167, fatia 1/4)

Data: 2026-12-08 · Executor: Devin CLI / SWE-2 (modo LOOP)

## O que foi feito

Migration [`1796200000_pay7a_users_rbac.js`](../../../ops/pocketbase/pb_migrations/1796200000_pay7a_users_rbac.js):

- `users.place_id` — `text`, opcional (vínculo da conta ao empreendimento;
  base do RBAC por-place do proxy pay-api no PAY-7c).
- `users.role` — enum recebeu `agente_arrecadador` (aditivo; preserva o
  enum existente de cada ambiente).
- Guarda estendida: `createRule`/`updateRule` rejeitam `place_id` no body
  (mesmo padrão da guarda de `role` — impede auto-vínculo a outro place).
- Seed sintético `agente-e2e@example.invalid` (role `agente_arrecadador`,
  `place_id=hg806minn0x4irp`, senha `e2e-agente-sintetico`) — guardado: só
  criado onde o place existe (staging). Em prod é no-op.

## Aplicação

| Env | Backup pré-migration | Aplicação | Resultado |
|---|---|---|---|
| staging (`jalapao-pb-staging`) | `pre_pay7a_20261208154845.zip` via `POST /api/backups` | `docker cp` → `/pb_migrations` + `docker restart` (automigrate no boot) | aplicada |
| prod (`jalapao-pb-prod`) | `pre_pay7a_20261208155012.zip` via `POST /api/backups` | idem | aplicada |

Superuser ad-hoc `pay7a-ops@example.invalid` criado para backup/verificação
e **removido ao final** nos dois ambientes.

## Verificação via API HTTP

`verify_pay7a_rbac.py` — nenhuma leitura sqlite (WAL pode esconder estado);
todas as checagens batem na API da instância viva (saída em
`verify_staging_20261208.txt` e `verify_prod_20261208.txt`).

```bash
PB_URL=https://pb-jalapao-staging.ipexdesenvolvimento.cloud \
PB_ADMIN_EMAIL=<superuser> PB_ADMIN_PASSWORD=<senha> \
SEED_EMAIL=agente-e2e@example.invalid SEED_PASSWORD=e2e-agente-sintetico \
python verify_pay7a_rbac.py
```

- **staging: 14 PASS / 0 FAIL** — schema (place_id text opcional, enum com
  `agente_arrecadador`, guardas), auth do seed com role+place_id corretos,
  self-update de `role`/`place_id` rejeitado (404), update comum permitido,
  create anônimo com `role`/`place_id` rejeitado (400).
- **prod: 7 PASS / 0 FAIL** — schema idêntico; seed corretamente ausente
  (auth → 400), pois o place `hg806minn0x4irp` não existe em prod.

## Observações

- Migrations são aplicadas no boot (`serve` com `--automigrate` default) —
  o restart (~2s) aplica e recarrega o cache de schema do servidor.
- Staging tem ainda `1796100000_pay5_rules_fix.js` (aplicada ad-hoc no ciclo
  PAY-5 e **não versionada**); divergência preexistente, fora do escopo.
- `verified=true` no seed: conta de teste, não exige e-mail real.
