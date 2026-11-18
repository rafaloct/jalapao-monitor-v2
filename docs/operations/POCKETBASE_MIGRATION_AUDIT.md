# Auditoria de schema — `pb_migrations` × `POCKETBASE_SCHEMA.md`

Auditoria da tarefa da fila auto-desenvolvimento (#P1 #backend), executada em
2026-11-17 sobre `develop` (SHA base `ce25b1b`).

**Fontes comparadas:**

- `ops/pocketbase/pb_migrations/1791517999_collections_snapshot.js` —
  snapshot completo importado via `app.importCollections` (PB 0.23+)
- `ops/pocketbase/pb_migrations/1791518600_users_role.js` — adiciona
  `users.role` (select) e endurece `createRule`/`updateRule`
- `docs/POCKETBASE_SCHEMA.md` — schema esperado documentado
- `lib/models/*.dart` + `lib/services/sync_service.dart` — campos que o app
  efetivamente escreve/lê

## Veredito

**Não há gap funcional que quebre o app:** todos os campos que os `toJson()`
dos modelos enviam existem nas collections do snapshot. O drift encontrado é
de três tipos: (1) collections presentes no schema real e ausentes do doc;
(2) campos presentes no schema real e ausentes do doc; (3) regras de acesso
divergentes do que o doc afirma ("todas abertas").

Reconciliação entregue neste ciclo:

- Doc `POCKETBASE_SCHEMA.md` atualizado para o estado observado.
- Migration `1794933300_reconcile_drop_visitsas.js` remove a collection órfã
  `Visitsas` **somente se vazia**.
- `fluxo_turistico` (legado v1) **não** é reconciliada automaticamente —
  pode conter dados do teste de campo; remoção fica como decisão humana
  (ver §"Pendências humanas").

## Inventário de collections

| Collection | No snapshot | No doc | Status |
|---|---|---|---|
| `_mfas`, `_otps`, `_externalAuths`, `_authOrigins`, `_superusers` | sim (system) | não | OK — sistema, fora do escopo do doc |
| `users` (auth) | sim | **não** | drift documental — doc não cobre `users` nem `role` |
| `places` | sim | sim | drift de campos (ver abaixo) |
| `visits` | sim | sim | drift de campos (`origin_city` falta no doc) |
| `place_visits` | sim | sim | drift de campos (`duration_minutes` falta no doc) |
| `reservations` | sim | sim | conforme |
| `fluxo_turistico` | sim | **não** | órfã legado v1 — regras todas `null` (só superuser) |
| `Visitsas` | sim | **não** | órfã apócrifa — provável typo na admin UI; sem consumidor |

`Visitsas` e `fluxo_turistico` têm zero referências em `lib/`, `hub/`,
`ops/` e `docs/` (grep no checkout).

## Drift campo a campo

### `places` — migration tem 3 campos a mais + 1 valor de select a mais

| Campo | Tipo real | No doc? | Nota |
|---|---|---|---|
| `photo_ids` | `json` | **não** | app envia (`place.dart` toJson) |
| `approved_by_user_id` | `text` | **não** | app envia |
| `created_by_tablet_id` | `text` | **não** | existe no schema; app não envia |
| `status` (select) | `pending\|approved\|rejected\|active\|archived` | parcial | doc omite `approved` |
| `latitude` | `number` min -30, max 10 | parcial | doc diz só "< 10.0" |
| `longitude` | `number` min -60, max -40 | parcial | doc diz só "< -40.0" |
| `name`, `type`, `capacity_total`, `owner_name`, `created_at_v2` | `required: true` | parcial | doc não marca obrigatórios |

### `visits` — migration tem 1 campo a mais

| Campo | Tipo real | No doc? | Nota |
|---|---|---|---|
| `origin_city` | `text` | **não** | app envia (`visit.dart` toJson) |

Demais campos batem com o doc. `status` é `text` livre (não select) — doc diz
"string", coerente.

### `place_visits` — migration tem 1 campo a mais

| Campo | Tipo real | No doc? | Nota |
|---|---|---|---|
| `duration_minutes` | `number` | **não** | existe no schema; app calcula localmente mas não envia |
| `place_id` | `text` | parcial | doc diz "FK → places.id" mas **não é relation** — texto livre, sem integridade referencial |

### `reservations` — conforme

Todos os 13 campos do doc existem com tipos compatíveis. `place_id` também é
`text` (não relation).

### `users` — ausente do doc

Auth collection com `email`, `name`, `avatar` + `role` (select, maxSelect 1,
adicionado pela migration `1791518600`):

`operador | gerente | coordenador | pesquisador | agencia_guia | display_tv | turista | admin | gestor`

Regras após a migration: create/update rejeitam `role` no body
(`@request.body.role:isset = false`); update/delete/list/view restritos ao
próprio registro. Ver `docs/security/ACCESS_MATRIX.md` para a matriz.

## Regras de acesso — real × doc

O doc afirma "Todas as collections usam regras abertas (`""`)". O observado:

| Collection | create | list/view | update | delete |
|---|---|---|---|---|
| `places` | `""` | `""` | `""` | `@request.auth.id != ""` (exige auth) |
| `visits` | `""` | `""` | `""` | `""` |
| `place_visits` | `""` | `""` | `""` | `null` (só superuser) |
| `reservations` | `""` | `""` | `""` | `""` |
| `users` | role guard | `id = @request.auth.id` | self + role guard | `id = @request.auth.id` |
| `fluxo_turistico` | `null` | `null` | `null` | `null` |
| `Visitsas` | `null` | `null` | `null` | `null` |

Ou seja: leitura/escrita anônimas funcionam nas 4 collections de dados
(como o app espera), mas "todas abertas" é impreciso — delete de
`place_visits` e de `places` já é restrito, e as duas órfãs são
superuser-only.

## Outras observações

- Collections de dados (`places`, `visits`, `place_visits`, `reservations`)
  **não têm** `created`/`updated` autodate — o app usa `created_at_v2` em
  `places` e ignora timestamps de servidor nas demais. O sync é upload-only
  (exceto `places` status=active, sem filtro por data), então nada quebra;
  apenas não há `updated` de servidor para auditoria incremental.
- `places.deleteRule` exige auth mas `visits`/`reservations` permitem delete
  anônimo — assimetria a considerar na fase 2 de hardening (já prevista no
  doc: "adicionar regras por tablet_id").

## Reconciliação aplicada

| Item | Ação |
|---|---|
| `Visitsas` órfã | Migration `1794933300` remove **se vazia**; se tiver dados, mantém e loga WARN (decisão humana) |
| Campos faltantes no doc | `docs/POCKETBASE_SCHEMA.md` atualizado |
| `users`/`role` | Documentado na seção própria do schema doc |
| Regras reais | Tabela de regras corrigida no schema doc |

## Pendências humanas (#manual)

1. **`fluxo_turistico`**: remover ou arquivar exige confirmar se há dados de
   campo relevantes — decisão do mantenedor, fora do escopo autônomo.
2. **`Visitsas` com dados** (se o WARN disparar ao aplicar): revisar conteúdo
   antes de dropar.
3. **Hardening de regras** (delete anônimo em `visits`/`reservations`,
   `place_id` como relation, autodate): melhoria de fase 2, requer issue.
