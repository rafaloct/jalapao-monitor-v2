# Schema PocketBase — Jalapão Monitor

PocketBase v0.23+. URL: configurada via `.env`. Auth via `_superusers`.

O schema é versionado em `ops/pocketbase/pb_migrations/`:
`1791517999_collections_snapshot.js` (snapshot completo),
`1791518600_users_role.js` (`users.role` + guarda de papel),
`1794933300_reconcile_drop_visitsas.js` (remoção segura da órfã `Visitsas`),
`1795200000_aud2_place_types_and_capacity_limits.js` (tipos `praia_fluvial` +
`barreira_controle` e collection versionada `normative_capacities` — AUD-2) e
`1795300000_aud3_manual_adjustment_events.js` (collection append-only
`manual_adjustment_events` para trilha imutável de ajustes manuais — AUD-3).
Última auditoria de drift: `docs/operations/POCKETBASE_MIGRATION_AUDIT.md`
(2026-11-17) — este documento reflete o schema **observado** nas migrations.

## Collection: `places`

Cadastro de atrativos. Escrito pelo app (GestorScreen) e lido por todos.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase (15 chars) |
| `name` | string | sim | Nome do local |
| `type` | select | sim | `fervedouro \| cachoeira \| praia_fluvial \| barreira_controle \| restaurante \| pousada \| fazenda \| chacaras \| loja \| atrativo_cultural` |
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
| Fervedouro da Ceiça | fervedouro | 10 *(estimativa operacional)* |
| Fervedouro do Encanto | fervedouro | 10 *(estimativa operacional)* |
| Cachoeira da Formiga | cachoeira | 25 *(estimativa operacional unificada — AUD-2; pendente licença Naturatins)* |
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
| `group_name` | string \| null | não | Código efêmero de grupo (`G-###`, LGPD art. 6º, III — AUD-3; rótulos legados mascarados na projeção) |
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
| `group_name` | string \| null | não | Código efêmero de grupo (`G-###`, LGPD art. 6º, III — AUD-3) |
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

## Collection: `normative_capacities` (AUD-2)

Tabela versionada única de limites operacionais/normativos por atrativo
(limite simultâneo + cota diária + turnos + fonte normativa), espelhada em
`data/capacity/normative_capacities_v1.json` e consumida pelo app Flutter e
pelo Hub Next.js. Base normativa verificada em
`docs/research/NORMAS-VERIFICADAS-JALAPAO.md`.

> Limite operacional/normativo **não equivale** a capacidade de suporte
> ambiental (`docs/contracts/environmental-indicators.md`).

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase (15 chars) |
| `place_id` | string | não | Vínculo opcional a `places.id` (precedência máxima na resolução) |
| `place_slug` | string | sim | Slug canônico normalizado (ex.: `cachoeira-da-formiga`, `dunas-do-jalapao`) |
| `aliases` | json | não | Lista de slugs alternativos aceitos na resolução (ex.: `cachoeira-do-formiga`) |
| `place_name` | string | sim | Nome canônico do atrativo |
| `place_type` | select | sim | Um dos 10 tipos válidos de `places.type` (inclui `praia_fluvial` e `barreira_controle`) |
| `capacity_instantaneous` | number | não | Limite simultâneo (banhistas/pessoas no atrativo; `0`/vazio quando só há cota diária) |
| `capacity_daily` | number | não | Cota diária oficial (ex.: Dunas `600`, Serra do Espírito Santo `250` pela IN Naturatins nº 02/2024) |
| `capacity_shifts` | json | não | Turnos/janelas (ex.: Dunas `200` manhã `06:00-10:00` + `400` tarde `14:00-17:30`) |
| `max_pax_per_guide` | number | não | Máximo de visitantes por condutor (`10` Mateiros Lei 174/2019; `12` PEJ IN 02/2024) |
| `source_norm` | string | sim | Diploma legal exato ou status de licença ambiental |
| `capacity_status` | select | sim | `normativa_vigente \| licenca_ambiental \| estimativa_operacional \| revogada` |
| `managing_authority` | select | não | `pej_naturatins \| apa_jalapao \| municipio_mateiros \| municipio_sao_felix \| comunidade_ascofagaita \| privado` |
| `version` | number | sim | Inteiro ≥ 1; único em `(place_slug, version)` |
| `effective_from` | datetime | sim | Início da vigência — **UTC** |
| `effective_until` | datetime | não | Fim da vigência — **UTC** (vazio enquanto ativa) |
| `is_active` | boolean | não | `true` na versão vigente |
| `notes` | string | não | Notas operacionais/jurídicas |

---

## Collection: `manual_adjustment_events` (AUD-3 — append-only)

Trilha imutável de ajustes manuais de contagem ou limite operacional com motivo
obrigatório, atendendo à rastreabilidade do poder de polícia administrativo
(Decreto Municipal de Mateiros nº 099/2026, art. 4º, P.Ú.) e à limpeza do
baseline para modelos preditivos futuros (Edital FAPT/SEPLAN nº 02/2024).

> **Imutabilidade estrita:** `updateRule = null` e `deleteRule = null`. Nenhum
> evento pode ser alterado ou excluído via API.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto/cliente PocketBase (15 chars) |
| `idempotency_key` | string | sim | Único (`idx_manual_adj_idempotency`); deduplicação de reenvio offline |
| `adjustment_type` | select | sim | `capacity_override \| occupancy_recount \| queue_removal` |
| `place_id` | string | não | Vínculo opcional a `places.id` |
| `place_name` | string | sim | Nome do atrativo auditado |
| `target_visit_id` | string | não | ID da visita afetada (quando aplicável) |
| `target_group_code` | string | não | Código efêmero `G-###` do grupo afetado (quando aplicável) |
| `previous_value` | number | não* | Inteiro ≥ 0 (*`required: false` no PB para aceitar `0`) |
| `new_value` | number | não* | Inteiro ≥ 0 (*`required: false` no PB para aceitar `0`) |
| `delta` | number | não | Inteiro (`new_value - previous_value`) |
| `reason_category` | select | sim | `recontagem_fisica \| saida_nao_registrada \| entrada_duplicada \| condicao_ambiental \| determinacao_fiscal \| outro` |
| `reason` | string | sim | Motivo obrigatório (mín. 5, máx. 500 chars) |
| `actor_id` | string | sim | Conta autenticada do gestor/fiscal ou `operador:<tablet_id>` |
| `actor_role` | select | sim | `operador \| gestor \| coordenador \| admin \| fiscal` |
| `device_id` | string | sim | ID do tablet emissor (ex.: `TAB-01`) |
| `source` | select | sim | `app_tablet \| hub \| api` |
| `occurred_at` | datetime | sim | Timestamp do ajuste — **UTC** |

---

## Regras de autenticação (observadas)

| Collection | create | list/view | update | delete |
|---|---|---|---|---|
| `places` | `""` | `""` | `""` | `@request.auth.id != ""` |
| `normative_capacities` | gestor/coord/admin | `""` | gestor/coord/admin | `null` (só superuser) |
| `manual_adjustment_events` | `""` (append-only) | `""` | `null` (imutável) | `null` (imutável) |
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
