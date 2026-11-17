# Schema PocketBase — Jalapão Monitor

PocketBase v0.23+. URL: configurada via `.env`. Auth via `_superusers`.

O schema é versionado em `ops/pocketbase/pb_migrations/`:
`1791517999_collections_snapshot.js` (snapshot completo) e
`1791518600_users_role.js` (`users.role` + guarda de papel).
Última auditoria de drift: `docs/operations/POCKETBASE_MIGRATION_AUDIT.md`
(2026-11-17) — este documento reflete o schema **observado** nas migrations.

## Collection: `places`

Cadastro de atrativos. Escrito pelo app (GestorScreen) e lido por todos.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase (15 chars) |
| `name` | string | sim | Nome do local |
| `type` | select | sim | `fervedouro \| cachoeira \| restaurante \| pousada \| fazenda \| chacaras \| loja \| atrativo_cultural` |
| `latitude` | number | sim | Validação: -30 ≤ lat ≤ 10 (hemisfério sul) |
| `longitude` | number | sim | Validação: -60 ≤ long ≤ -40 |
| `capacity_total` | number | sim | min 1 — capacidade máxima simultânea |
| `owner_name` | string | sim | |
| `contact_phone` | string | não | |
| `status` | select | sim | `pending \| approved \| rejected \| active \| archived` |
| `description` | string | não | |
| `operating_hours` | string | não | Ex: "08:00-18:00" |
| `photo_ids` | json | não | IDs de fotos no PocketBase |
| `created_by_tablet_id` | string | não | Existe no schema; app não envia |
| `created_at_v2` | datetime | sim | Timestamp de criação (o app preenche; não há autodate) |
| `approved_by_user_id` | string | não | ID do gestor que aprovou |
| `approved_at` | datetime | não | Preenchido pelo gestor ao aprovar |

**Índice de locais de campo (2026):**

| Nome | Tipo | Capacidade |
|---|---|---|
| Fervedouro da Ceiça | fervedouro | — |
| Fervedouro do Encanto | fervedouro | — |
| Cachoeira da Formiga | cachoeira | 20 |
| Museu do Capim Dourado | atrativo_cultural | 30 |
| Loja Artesanato Jalapão | loja | 15 |
| Chácara Rio Sono | chacaras | 30 |
| Fazenda Bela Vista | fazenda | 40 |
| Pousada Jalapão Dreams | pousada | 20 |
| Pousada Serra do Espírito | pousada | 16 |
| Restaurante Mirela | restaurante | 25 |
| Restaurante Sabor do Sertão | restaurante | 30 |

---

## Collection: `visits` (legado — fervedouros)

Registros do DashboardScreen. Status segue fluxo próprio de fervedouro.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | |
| `group_id` | string | não | ID único do grupo (gerado no tablet) |
| `atrativo` | string | não | Nome do fervedouro (ex: "Fervedouro da Ceiça") |
| `tablet_id` | string | não | ID do tablet (ex: "TAB-01") |
| `pax_qty` | number | sim | Quantidade de pessoas |
| `status` | string | não | `fila \| agua \| concluido` (texto livre) |
| `arrival_time` | datetime | não | Chegada na área — **UTC** |
| `entry_time` | datetime \| null | não | Entrada na água — **UTC** |
| `exit_time` | datetime \| null | não | Saída da água — **UTC** |
| `capacity_limit` | number | não | Capacidade configurada no momento |
| `group_name` | string \| null | não | Nome do grupo (opcional) |
| `origin_city` | string \| null | não | Cidade de origem |

**Mapeamento de status para Hub:**
- `fila` → `queued`
- `agua` → `visiting`
- `concluido` → `exited`

---

## Collection: `place_visits`

Registros do CounterScreen e PlaceReservationScreen (sistema v2).

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | |
| `place_id` | string | sim | Referência lógica a `places.id` — campo `text`, **não** é relation (sem integridade referencial) |
| `pax_qty` | number | sim | |
| `arrival_time` | datetime | não | Chegada — **UTC** |
| `entry_time` | datetime \| null | não | Entrada efetiva (fervedouro) ou = arrival_time |
| `exit_time` | datetime \| null | não | Saída — **UTC** |
| `duration_minutes` | number | não | Existe no schema; o app calcula localmente e não envia |
| `status` | string | não | `visiting \| exited \| queued` |
| `tablet_id` | string | não | |
| `notes` | string \| null | não | |
| `group_name` | string \| null | não | |
| `origin_city` | string \| null | não | Cidade de origem — dado primário da pesquisa |

---

## Collection: `reservations`

Reservas e check-ins de pousadas/restaurantes.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | |
| `place_id` | string | sim | Referência lógica a `places.id` — campo `text`, **não** é relation |
| `pax_qty` | number | sim | |
| `guest_name` | string | não | Nome do responsável |
| `contact_phone` | string \| null | não | |
| `scheduled_time` | datetime | não | Horário agendado — **UTC** |
| `arrival_time` | datetime \| null | não | Check-in real — **UTC** |
| `exit_time` | datetime \| null | não | Check-out real — **UTC** |
| `status` | string | não | `reserva \| no_local \| concluida \| cancelada` |
| `notes` | string \| null | não | |
| `tablet_id` | string \| null | não | |
| `is_estimated` | boolean | não | true = horário aproximado |
| `origin_city` | string \| null | não | |

---

## Collection: `users` (auth)

Contas de gestores/equipe. Schema padrão de auth (`email`, `name`,
`avatar`) + campo próprio:

| Campo | Tipo | Notas |
|---|---|---|
| `role` | select (max 1) | `operador \| gerente \| coordenador \| pesquisador \| agencia_guia \| display_tv \| turista \| admin \| gestor` — ver `docs/security/ACCESS_MATRIX.md` |

`role` é protegido contra autoatribuição: `createRule` e `updateRule`
rejeitam `role` no body (`@request.body.role:isset = false`); só superuser
atribui papéis. `gestor` é nome de tela legado mantido para compat com o
gate do app. Ver `ops/pocketbase/pb_migrations/1791518600_users_role.js`.

---

## Regras de autenticação (observadas)

| Collection | create | list/view | update | delete |
|---|---|---|---|---|
| `places` | `""` | `""` | `""` | `@request.auth.id != ""` |
| `visits` | `""` | `""` | `""` | `""` |
| `place_visits` | `""` | `""` | `""` | `null` (só superuser) |
| `reservations` | `""` | `""` | `""` | `""` |
| `users` | role guard | `id = @request.auth.id` | self + role guard | `id = @request.auth.id` |

Leitura/escrita anônimas seguem abertas nas 4 collections de dados para
simplificar a operação de campo. Em produção/fase 2, adicionar regras de
acesso por tablet_id e revisar a assimetria dos deleteRules.

## Collections legadas/órfãs no snapshot

| Collection | Origem | Situação |
|---|---|---|
| `fluxo_turistico` | legado v1 | Sem consumidor no código; regras `null` (só superuser). Mantida — pode conter dados do campo; remoção é decisão humana |
| `Visitsas` | provável typo na admin UI | Sem consumidor; regras `null`. Migration `1794933300_reconcile_drop_visitsas.js` remove **somente se vazia** |

As collections de dados (`places`, `visits`, `place_visits`, `reservations`)
não têm `created`/`updated` autodate; o app usa `created_at_v2` em `places`.

## Notas de timezone

Todos os campos `datetime` são armazenados em UTC pelo PocketBase.
O PocketBase normaliza internamente qualquer offset recebido.
Filtros de "hoje" no Hub usam `dateBRTRange()` — ver `docs/TIMEZONE_POLICY.md`.
