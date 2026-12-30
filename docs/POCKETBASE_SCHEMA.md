# Schema PocketBase — Jalapão Monitor

PocketBase v0.23+. URL: configurada via `.env`. Auth via `_superusers`.

O schema é versionado em `ops/pocketbase/pb_migrations/`:
`1791517999_collections_snapshot.js` (snapshot completo),
`1791518600_users_role.js` (`users.role` + guarda de papel),
`1794933300_reconcile_drop_visitsas.js` (remoção segura da órfã `Visitsas`),
`1795200000_aud2_place_types_and_capacity_limits.js` (tipos `praia_fluvial` +
`barreira_controle` e collection versionada `normative_capacities` — AUD-2),
`1795300000_aud3_manual_adjustment_events.js` (collection append-only
`manual_adjustment_events` para trilha imutável de ajustes manuais — AUD-3) e
`1795400000_aud5_clpi_and_community_segregation.js` (endurecimento CLPI
`pending -> active` em `places`, papel `lideranca_comunitaria` em `users` e
collections `community_associations`, `community_approvals` e
`community_vault_manifest` — AUD-5) e
`1795600000_queue01_visits_queue_token.js` (`visits.queue_token` opaco +
índice — QUEUE-01; o token vai na collection `visits` porque a fila do
fervedouro vive nela via `VisitProvider.addToQueue`, não em `place_visits`),
`1795500000_prn1_print_jobs.js` (collection append-only `print_jobs` para a
trilha imutável do ciclo de vida dos jobs de impressão térmica — PRN-01) e
`1795600000_res1_enterprise_ops.js` (loop operacional do empreendimento —
RES-01: `reservations.table_label`/`channel` + collections `receipts`,
`daily_closes` e `close_divergences`) e
`1796500000_sync02_server_autodate_fields.js` (campos autodate de servidor
`created`/`updated` nas collections de campo usadas pela outbox — SYNC-02) e
`1797400000_ofr1_place_offers.js` (`place_offers` para avisos/ofertas
espontâneos do dia — OFR-01) e
`1797300000_mgr1_place_merge_events.js` (trilha append-only de consolidação de
cadastros duplicados pelo gestor — MGR-1) e
`1798000000_fol1_folio_foundation.js` (fundação do folio — FOL-01
Incremento 1: `guest_folio`, `folio_charge`, `meal_order`, spec
`docs/contracts/folio.md`) e
`1798300000_fol5_conta_servico_sec3.js` (escrita mínima da conta de
serviço do Hub em `meal_order` para o `/conta/<token>` — FOL-01
Incremento 5, sem promover o papel `pesquisador`),
`1798500000_gal1_places_gallery.js` (galeria de fotos `places.gallery` —
GAL-1, #323) e
`1798600000_bath1_places_bath_cycle.js` (ciclo de banho configurável
`places.bath_cycle_minutes` 10–120 + log append-only
`place_bath_cycle_events` + escrita escopada do `gerente` — BATH-1, #370,
ADR 0004).
Última auditoria de drift: `docs/operations/POCKETBASE_MIGRATION_AUDIT.md`
(2026-11-17) — este documento reflete o schema **observado** nas migrations.

## Collection: `places`

Cadastro de atrativos. Escrito pelo app (GestorScreen) e lido por todos.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase (15 chars) |
| `created` | autodate | não | Timestamp de criação no servidor (SYNC-02; registros antigos podem estar vazios) |
| `updated` | autodate | não | Timestamp da última escrita no servidor (SYNC-02) |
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
| `image` | file | não | Foto principal (IMG-1, `1796700000`). Miniaturas liberadas (IMG-2, `1797200000`): `120x120`, `160x160`, `480x480`, `600x400`, `800x0`. Qualquer outro `?thumb=` devolve a original inteira. |
| `gallery` | file (até 5) | não | Galeria do cadastro do local (GAL-1, `1798500000`, #323): até 5 arquivos de 5 MiB, `image/jpeg\|png\|webp`, mesmos thumbs do IMG-2. Sobe do tablet pela outbox P1 (multipart `gallery+`, nome `gal_<hash16>` p/ retry idempotente); Hub usa a 1ª foto quando não há `image`. Aplicação em produção é gate humano. |
| `bath_cycle_minutes` | number (inteiro) | não | Ciclo de banho configurado do fervedouro em minutos (BATH-1, `1798600000`, #370, ADR 0004): `onlyInt`, faixa **10–120** validada no servidor; vazio = sem referência configurada. Atenção à semântica do PocketBase: campo number vazio volta como **`0`** (não `null`) — Hub/app tratam `0`/ausente como não configurado e resolvem pela precedência mediana real (≥3 amostras) > este campo > fallback 20. Só faz sentido para `type = fervedouro`; nos demais tipos permanece vazio. Buffer de foto não entra no servidor (emenda 3 da ADR). Escrita: coordenador/admin (território), gestor/liderança (escrita geral existente) ou `gerente` **somente** no próprio place (`users.place_id = id`), somente fervedouro e somente este campo no body (PATCH parcial); toda alteração deve gerar evento em `place_bath_cycle_events`. |
| `created_by_tablet_id` | string | não | Existe no schema; app não envia |
| `created_at_v2` | datetime | sim | Timestamp de criação preenchido pelo app; distinto dos autodates de escrita do servidor |
| `approved_by_user_id` | string | não | ID do gestor que aprovou |
| `approved_at` | datetime | não | Preenchido pelo gestor ao aprovar |
| `requires_community_approval` | boolean | não | Flag CLPI (AUD-5): exige deliberação de associação comunitária. Sem a flag (e sem associação vinculada, `type != praia_fluvial`, sem veto/pendência e sem visibilidade restrita), gestor/coordenador/admin/liderança aprovam `pending → active` direto (APR-1, `1798700000`); com a flag, `active` exige CLPI aprovado completo. Aplicação em produção é gate humano |
| `community_approval_status` | select | não | `not_required \| pending \| approved \| rejected` (AUD-5) |
| `community_association_id` | string | não | Slug da associação comunitária (`ascofagaita`, `povoado_do_prata`, etc.) |
| `community_approval_record_id` | string | não | Referência lógica ao registro imutável em `community_approvals` |
| `community_approved_by` | string | não | Identificação da associação e referência de ata CLPI |
| `community_approved_at` | datetime | não | Timestamp UTC da deliberação comunitária |
| `public_layer_visibility` | select | não | `public_approved \| restricted_community \| blocked_private_residence` (AUD-5) |
| `live_source` | json | não | **Proposto — ADR 0002, sem migration.** Câmera do atrativo: `{kind: youtube \| snapshot \| hls, ref, enabled, interval_min, consent_ref, health: {state, checked_at, last_frame_at, reason}}`. `ref` é identificador público (id do vídeo, prefixo do snapshot ou *path* do relay), **nunca** endereço, usuário ou senha de câmera. `health` é escrito só pelo health check; projeção pública expõe só `kind`, `ref` e `health.state` |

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
| `created` | autodate | não | Timestamp de criação no servidor (SYNC-02; registros antigos podem estar vazios) |
| `updated` | autodate | não | Timestamp da última escrita no servidor (SYNC-02) |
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
| `origins` | json \| null | não | Parcelas de origem do grupo (grupo misto) — ver "Origem do turista" |
| `queue_token` | string \| null | não | Token opaco `/fila/<token>` emitido no check-in (QUEUE-01; regex `^[a-z0-9]{20,40}$`, `Random.secure()`; índice `idx_visits_queue_token`) |
| `place_id` | string \| null | não | Referência opcional a `places.id` nos registros novos de fervedouro (ENT-4, `1797900000`; índice `idx_visits_place_id`). Registros antigos permanecem resolvidos por `atrativo` |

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
| `created` | autodate | não | Timestamp de criação no servidor (SYNC-02; registros antigos podem estar vazios) |
| `updated` | autodate | não | Timestamp da última escrita no servidor (SYNC-02) |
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
| `origin_city` | string \| null | não | Resumo legível da origem (ex.: `Palmas – TO (7) · Japão (3)`); texto livre em registros antigos |
| `origins` | json \| null | não | Parcelas de origem do grupo (grupo misto) — ver "Origem do turista" |

---

## Collection: `reservations`

Reservas e check-ins de pousadas/restaurantes.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | |
| `created` | autodate | não | Timestamp de criação no servidor (SYNC-02; registros antigos podem estar vazios) |
| `updated` | autodate | não | Timestamp da última escrita no servidor (SYNC-02) |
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
| `origins` | json \| null | não | Parcelas de origem do grupo (grupo misto) — ver "Origem do turista" |
| `table_label` | string \| null | não | Mesa/comanda de restaurante (RES-01) — ex.: `Mesa 4` |
| `channel` | select \| null | não | `walk_in \| agency \| online \| courtesy` — canal da transação para o recibo (RES-01) |

---

## Collection: `receipts` (RES-01)

Recibo operacional **não-fiscal** emitido no empreendimento — espelho
server-side da entidade `receipt` de `docs/contracts/receipt.md` (GH-85).
O papel carrega "DOCUMENTO OPERACIONAL — SEM VALOR FISCAL"; a numeração é
série local por `place_id`+`document_kind` enquanto a API v1 não existe.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto/cliente PocketBase (15 chars) |
| `receipt_id` | string | sim | `rcp_*` — referência opaca canônica do documento (única) |
| `place_id` | string | sim | Empreendimento emissor |
| `linked_ref` | string | sim | Transação de origem (`res_*` da reserva) — chave natural: 1 recibo ativo por transação |
| `document_kind` | select | sim | `receipt \| queue_ticket` |
| `receipt_number` | string | sim | `{label}-R-{seq:06d}` — nunca reutilizado (buraco de void = evidência) |
| `ticket_label` | string | não | Designação do grupo (`G-###`) — nunca nome de turista |
| `table_label` | string \| null | não | Mesa/comanda |
| `pax_qty` | number | sim | ≥1 |
| `channel` | select | sim | `walk_in \| agency \| online \| courtesy` |
| `state` | select | sim | `issued \| voided` (terminal) |
| `payment_ref` | string \| null | não | `pay_*` local — presente só com pagamento confirmado |
| `method_ref` | string \| null | não | `pm_*` do catálogo do empreendimento |
| `amount_cents` | number \| null | não | Valor em centavos |
| `payment_state` | select \| null | não | `settled \| refunded` — estorno precede void |
| `verify_code` | string | sim | Opaco alta entropia — QR `JMV2-RCP1:<code>` |
| `reprint_count` | number | não* | ≥0 — vias de reimpressão auditadas. *Mesmo relaxamento de `required` do FIX-PRINT-01 (0 é valor legítimo) |
| `issued_at` | datetime | sim | Emissão — **UTC** (relógio de cliente, modo legado) |
| `issued_at_brt` | string | não | Mesmo instante `YYYY-MM-DD HH:mm` America/Sao_Paulo |
| `voided_at` | datetime \| null | não | |
| `void_reason` | string \| null | não | Motivo da anulação |
| `session_id` | string \| null | não | Sessão/local ativo do tablet |
| `device_id` | string \| null | não | ID do tablet emissor |

---

## Collection: `daily_closes` (RES-01 · GH-88)

Fechamento derivado por `place_id` × dia civil BRT — artefato computado
das collections locais, nunca fonte digitada (`docs/contracts/daily-close.md`).
A cadeia de revisões (`computed → attested → superseded`) permanece
consultável — reabertura nunca apaga o snapshot.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto/cliente PocketBase (15 chars) |
| `close_ref` | string | sim | `cls_*` — referência opaca do fechamento/revisão |
| `place_id` | string | sim | Empreendimento fechado |
| `close_date` | string | sim | Dia civil BRT `YYYY-MM-DD` — chave natural com `place_id` |
| `state` | select | sim | `computed \| attested \| superseded` |
| `revision` | number | sim | ≥1 — incrementa a cada compute pós-reopen |
| `reopen_count` | number | não* | ≥0 — nº de `close.reopened` aplicados. *Mesmo relaxamento de `required` do FIX-PRINT-01 (0 é valor legítimo) |
| `input_mode` | select | sim | `canonical \| legacy \| mixed` — sempre `legacy` nesta fase (§11) |
| `totals` | json | não | Totais derivados por bloco (visits/receipts/payments/print; sessions/queue/corrections `not_computable`) |
| `findings` | json | não | Findings computados `[{kind, severity, message, entity_refs[]}]` |
| `divergences` | json | não | `close_divergence`s declaradas na revisão |
| `event_cursor` | json | não | Corte da série local (janela + contagens por fonte) |
| `computed_at` | datetime | sim | Último compute — **UTC** |
| `attested_at` | datetime \| null | não | |
| `attested_by` | string \| null | não | Gerente/coordenador attestante |
| `superseded_at` | datetime \| null | não | |
| `superseded_by` | string \| null | não | |
| `supersede_reason` | string \| null | não | Motivo do reopen |
| `spec_version` | string | não | SemVer da spec que produziu o relatório |

---

## Collection: `close_divergences` (RES-01 · GH-88)

Declaração humana de diferença registro×realidade (`docs/contracts/daily-close.md`
§3): caixa contado, contagem física, venda/entrada fora do sistema. Não
altera `totals` — registra o gap para a conciliação.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase (15 chars) |
| `dvg_ref` | string | sim | `dvg_*` — ID opaco da divergência |
| `close_ref` | string | sim | Fechamento ao qual se vincula |
| `place_id` | string | sim | Herdado do fechamento |
| `close_date` | string | sim | Herdado do fechamento |
| `kind` | select | sim | `cash_total \| pax_total \| unrecorded_sale \| unrecorded_entry \| offline_gap \| late_arrival_ack \| other` |
| `expected_qty` / `expected_cents` | number \| null | cond. | Valor **derivado** confrontado (do `totals` vigente) |
| `observed_qty` / `observed_cents` | number \| null | cond. | Valor **declarado** — obrigatório em `cash_total`/`pax_total`/`unrecorded_*` |
| `linked_ref` | string \| null | não | Objeto relacionado (`payment_ref`, `res_*`) |
| `note` | string | sim | Explicação operacional curta — sem nome de turista |
| `recorded_at` | datetime | sim | **UTC** |
| `recorded_by` | string \| null | não | Ator declarante |

---

## Collection: `users` (auth)

Contas de gestores/equipe. Schema padrão de auth (`email`, `name`,
`avatar`) + campo próprio:

| Campo | Tipo | Notas |
|---|---|---|
| `role` | select (max 1) | `operador \| gerente \| coordenador \| pesquisador \| agencia_guia \| display_tv \| turista \| admin \| gestor \| lideranca_comunitaria \| agente_arrecadador` — ver `docs/security/ACCESS_MATRIX.md` e `docs/contracts/community-clpi-vault.md` |
| `place_id` | text | Vínculo opcional a `places.id` — usado pelo RBAC do proxy pay-api (PAY-7c): `agente_arrecadador` só vê orders do próprio place |

`role` e `place_id` são protegidos contra autoatribuição: `createRule` e
`updateRule` rejeitam ambos no body (`@request.body.role:isset = false &&
@request.body.place_id:isset = false`); só superuser atribui papéis e
vínculos. `gestor` é nome de tela legado mantido para compat com o
gate do app. Ver `ops/pocketbase/pb_migrations/1791518600_users_role.js` e
`1796200000_pay7a_users_rbac.js`.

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

## Collection: `place_offers` (OFR-01 — avisos do dia)

Ofertas espontâneas e estruturadas publicadas pelo tablet de campo. São
separadas de `place_events`/`place_notice`; não carregam PII nem opt-in de
WhatsApp na v1.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Identificador PocketBase opaco |
| `op_id` | string | sim | Chave de idempotência da outbox; único |
| `place_id` | string | sim | Cadastro do local |
| `category` | select | sim | `meal_today \| activity \| event \| day_use \| transport \| craft \| other` |
| `title` | string | sim | Título padrão do template (máx. 80) |
| `body` | string | não | Texto livre futuro/verificado (v1 do app envia vazio) |
| `price_text` | string | não | Preço informativo sem iniciar pagamento |
| `valid_from` / `valid_to` | datetime | sim | Janela em **UTC**; UI converte BRT |
| `meeting_point` | string | não | Ponto de encontro informado |
| `max_pax` | number | não | Vagas apenas informativas |
| `contact_channel` | select | sim | `on_site \| whatsapp_business \| via_guide` |
| `broadcast_channels` | select múltiplo | sim | `/fila`, telão, Hub territorial e guia |
| `origin` | select | sim | `structured \| free_text` |
| `template_ref` | string | não | Template usado pelo operador |
| `state` | select | sim | `pending_verification \| published \| revoked \| expired` |
| `verification_status` | select | sim | `unverified \| verified` |
| `source_role` | select | sim | Papel emissor |
| `device_id` | string | sim | Tablet emissor |
| `updated_at` | datetime | sim | Instante cliente/UTC usado no read-model |

---

## Collection: `device_status` (DEV-1 · #277 — estado de cada tablet)

Um registro por instalação do app de campo, atualizado no fim do ciclo de
sync (sem timer próprio): no máximo a cada 30 s quando algo relevante muda
(conta, token, ter ou não pendência, tipo de erro, versão) e a cada 5 min sem
mudança. Recorte v0 de [`contracts/device-heartbeat.md`](contracts/device-heartbeat.md),
sem a API `/v1/devices`. Migration `1797700000_dev1_device_status.js`.
Não carrega dado de turista; a conta do posto vai só como rótulo, nunca o
e-mail.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Aleatório, gerado uma vez no tablet e guardado no Hive (`config.deviceStatusRecordId`). **Não** derivado do `tablet_id`: o PocketBase devolve o registro inteiro na resposta de um update permitido |
| `tablet_id` | string | sim | Id configurado no tablet (máx. 64). **Não é único**: reinstalar gera registro novo; o Hub mostra o mais recente de cada tablet |
| `app_version` / `build_sha` | string | não | `--dart-define=APP_VERSION` / `GIT_SHA` do `release-apk.yml`; em build local chegam `dev` / `local` (padrões de `AppConfig`) |
| `flavor` | string | não | `production`, `staging`, `e2e` |
| `account_kind` | select | sim | `nenhuma \| posto \| gestao` |
| `posto_label` | string | não | Só `posto-NN` (pattern no servidor) |
| `token_valid` | bool | não | Token da conta do posto presente e não vencido |
| `pending_count` | number | não | Operações na outbox ainda não confirmadas (≥ 0) |
| `oldest_pending_at` | datetime | não | Entrada na fila da mais antiga pendente, UTC |
| `last_sync_ok_at` | datetime | não | Último ciclo que terminou sem pendência, UTC |
| `last_error_kind` | select | não | `nenhum \| sem_rede \| conta \| recusado \| servidor \| outro` |
| `consecutive_failures` | number | não | Falhas seguidas do sync (≥ 0) |
| `reported_at` | datetime | não | Relógio do tablet (diagnóstico); "visto há" usa o `updated` do servidor |
| `place_id` | string | não | ID do atrativo selecionado no tablet (`activeSessionPlaceId`, máx. 64; ENT-4, `1797900000`) — distingue zero visitas de lacuna de cobertura |

Regras: list/view só para quem entra no `/painel` (gestor, gerente,
coordenador, admin); na transição (`1797700000_dev1_device_status.js`),
create/update aceitam envio sem login com trava de `tablet_id` (create exige
`tablet_id`; update não pode trocar o `tablet_id`); delete `null`. A migration
SEC-3 (`1797800000_sec3_fechar_acesso_anonimo.js`, entrega 3 da #215) fecha
create/update para `OPERACAO_CAMPO` (`operador`, `gestor`, `gerente`,
`coordenador`, `admin`), preservando as travas de `tablet_id`, list/view para
`/painel` e delete `null`.

---

## Collection: `place_merge_events` (MGR-1 — append-only)

Trilha da consolidação de cadastros duplicados feita pelo painel do gestor. A
operação preserva os registros de visita, altera apenas as referências de
`place_visits`/`visits` e arquiva o `places` de origem.

> **Imutabilidade:** cada etapa é um evento novo (`started`,
> `records_moved`, `completed`, `failed`). `updateRule` e `deleteRule` são nulos.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `operation_id` | string | sim | Correlaciona as etapas; único em conjunto com `stage` |
| `stage` | select | sim | `started \| records_moved \| completed \| failed` |
| `source_place_id` | string | sim | ID do cadastro arquivado |
| `source_place_name` | string | sim | Nome observado antes da consolidação |
| `target_place_id` | string | sim | ID do cadastro canônico mantido ativo |
| `target_place_name` | string | sim | Nome observado antes da consolidação |
| `counts` | json | sim | Totais por collection (`place_visits`, `visits`) |
| `reason` | string | sim | Motivo escrito pelo gestor (mín. 10, máx. 500) |
| `actor_id` | string | sim | Conta autenticada responsável |
| `actor_role` | select | sim | `gestor \| coordenador \| admin` |
| `device_id` | string | sim | Tablet do gestor |
| `source` | select | sim | `app_tablet \| hub \| api` |
| `error` | string | não | Erro sanitizado apenas quando `stage=failed` |
| `occurred_at` | datetime | sim | Instante do evento — **UTC** |

---

## Collection: `place_bath_cycle_events` (BATH-1 — append-only)

Log de alteração de `places.bath_cycle_minutes` (ADR 0004, emenda 2;
migration `1798600000_bath1_places_bath_cycle.js`, #370). Quem altera o
campo (Hub #371 / app #372) grava o evento com valor anterior/novo na mesma
operação do cliente, no padrão de `place_merge_events`/`manual_adjustment_events`:
não há `pb_hooks` versionado no repo (diretório é volume nos composes), então
o servidor não gera o evento sozinho — escrita direta via API sem evento
continua possível para quem já tem escrita no campo.

> **Imutabilidade:** `updateRule` e `deleteRule` são nulos.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `place_id` | string | sim | ID do local em `places` |
| `previous_value` | number (inteiro) | não | Ciclo anterior em minutos; `0`/vazio = não configurado |
| `new_value` | number (inteiro) | não | Ciclo novo em minutos; `0`/vazio = limpo (volta ao fallback) |
| `actor_id` | string | sim | E-mail da conta autenticada — amarrado na regra (`= @request.auth.email`) |
| `actor_role` | select | sim | `gerente \| gestor \| coordenador \| admin \| lideranca_comunitaria` — amarrado na regra (`= @request.auth.role`) |
| `source` | select | sim | `app_tablet \| hub \| api` |
| `reason` | string | não | Motivo operacional curto (máx. 500) |
| `occurred_at` | datetime | sim | Instante da alteração — **UTC** |
| `created` / `updated` | autodate | não | Escrita no servidor |

Regras: create para quem pode alterar o campo (gestor/coordenador/admin/
liderança, ou `gerente` com `users.place_id = place_id`), sempre com ator
amarrado à conta; list/view idem (gerente só vê o log do próprio place);
update/delete `null`. Índice `(place_id, occurred_at)`.

---

## Collection: `print_jobs` (PRN-01 — append-only)

Trilha imutável do ciclo de vida dos jobs de impressão térmica do tablet
(contrato `docs/contracts/payment-print-events.md`, spec
`docs/contracts/printer-adapter.md`). Cada linha é um **evento** do job —
a reconciliação deriva o estado corrente por `job_ref`; o shadow ingest
mapeia a entidade `print` → `print_job`/`job_ref`.

> **Imutabilidade estrita:** `updateRule = null` e `deleteRule = null`. A
> trilha não se edita nem se apaga; correções são evento `corrected` novo.
> Campos de endereço do periférico (host/MAC/devicePath) **nunca** existem
> nesta collection — são configuração local do tablet.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto/cliente PocketBase (15 chars) |
| `idempotency_key` | string | sim | Único (`idx_print_jobs_idempotency`); `pev_*` por evento — deduplica replay da outbox |
| `event` | select | sim | `requested \| completed \| failed \| corrected` |
| `job_ref` | string | sim | `prj_*` — identidade lógica do job |
| `document_kind` | select | sim | `receipt \| queue_ticket` |
| `linked_ref` | string | sim | Referência opaca ao documento de origem |
| `printer_ref` | string | não | `prn_*` do vínculo lógico — nunca endereço físico |
| `reprint_count` | number | não* | Inteiro ≥ 0 — vias de reimpressão do documento de origem. *Derivado pelo servidor na API v1 (contrato §3); no modo interim o tablet envia o valor observado e a omissão resolve para 0 — `required` foi relaxado porque o validador rejeita 0 (FIX-PRINT-01) |
| `session_id` | string | não | Sessão de monitoramento de origem |
| `place_id` | string | não | Empreendimento emissor |
| `device_id` | string | não | ID do tablet emissor |
| `error_kind` | select | não | `paper_jam \| paper_out \| printer_offline \| timeout \| adapter_error` — só o observável |
| `detail` | string | não | Detalhe técnico curto (máx. 240), sem PII |
| `occurred_at` | datetime | sim | Timestamp do evento — **UTC** |

---

## Collection: `community_associations` (AUD-5 · CLPI)

Catálogo territorial das associações comunitárias e quilombolas reconhecidas
(ASCOFAGAITA, Povoado do Prata, Mumbuca, Rio Novo, Carrapato, Boa Esperança).
Reflete a isenção expressa de CADASTUR prevista na **IN SECTUR-TO nº 002/2022,
art. 2º, parágrafo único**.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `slug` | string | sim | Único (`idx_community_assoc_slug`): `ascofagaita`, `povoado_do_prata`, etc. |
| `name` | string | sim | Razão institucional da associação |
| `territory` | string | sim | Território / comunidade abrangida |
| `municipality` | string | sim | Município sede (`Mateiros`, `Sao Felix do Tocantins`, etc.) |
| `legal_basis` | string | sim | Base normativa da legitimidade/isenção |
| `cadastur_exempt` | boolean | não | `true` para associações quilombolas/comunitárias isentas |
| `cadastur_number` | string | não | Opcional — **nunca** exigido como campo bloqueante |
| `clpi_protocol_ref` | string | não | Referência do protocolo CLPI vigente |
| `is_active` | boolean | não | `true` enquanto ativa |

---

## Collection: `community_approvals` (AUD-5 — append-only)

Trilha imutável de deliberações CLPI (`approved`, `rejected`, `revoked`) que
fundamentam a transição `pending -> active` em `places` (Convenção nº 169 OIT,
Lei nº 15.180/2025). Contém apenas metadados de governança — **nunca** PII de
entrevistados, áudios ou arquivos TCLE brutos.

> **Imutabilidade estrita:** `updateRule = null` e `deleteRule = null`. Revogação
> comunitária gera um novo registro com `decision = "revoked"`.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `idempotency_key` | string | sim | Único (`idx_community_approvals_idempotency`) |
| `place_id` | string | sim | Referência lógica a `places.id` |
| `place_name` | string | sim | Nome do atrativo deliberado |
| `association_id` | string | sim | Slug da associação comunitária deliberante |
| `association_name` | string | sim | Nome da associação comunitária |
| `decision` | select | sim | `approved \| rejected \| revoked` |
| `minutes_ref` | string | sim | Referência da ata/assembleia comunitária |
| `tcle_vault_ref` | string | não | Ponteiro opaco SHA-256 / URI no cofre WORM (sem PII) |
| `representative_role` | string | sim | Cargo institucional da representação (sem CPF) |
| `cadastur_exempt` | boolean | não | Confirma dispensa de CADASTUR (IN SECTUR-TO 002/2022) |
| `conditions` | string | não | Condicionantes comunitárias (horário, cota, acesso) |
| `public_projection_allowed` | boolean | não | Autorização expressa para projeção na camada pública |
| `decided_at` | datetime | sim | Timestamp da decisão — **UTC** |
| `recorded_by_user_id` | string | sim | Conta autenticada registradora |
| `recorded_by_role` | select | sim | `lideranca_comunitaria \| coordenador \| gestor \| admin` |

---

## Collection: `community_vault_manifest` (AUD-5 — isolada, alinhada ao S3 WORM AWS-2)

Índice segregado de ativos sensíveis da cartografia social (`pontos_mapa_falado.geojson`,
áudios de entrevistas, TCLEs assinados, atas completas e marcos fundiários FCP/INCRA).
**Acesso público 100% bloqueado** (LGPD art. 11).

> **Isolamento e imutabilidade:** `listRule` / `viewRule` / `createRule` restritas a
> `lideranca_comunitaria | coordenador | admin` (com `public_export_allowed = false`);
> `updateRule = null` e `deleteRule = null` (alinhado ao S3 Object Lock `COMPLIANCE`).

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `asset_id` | string | sim | Único (`idx_community_vault_asset_id`) |
| `association_id` | string | sim | Slug da associação proprietária |
| `asset_kind` | select | sim | `pontos_mapa_falado_geojson \| audio_entrevista \| tcle_assinado \| ata_clpi \| marco_territorial_fundiario` |
| `classification` | select | sim | `private_worm \| restricted_community \| fundiario_fcp_incra` |
| `public_export_allowed` | boolean | não | Forçado `false` na `createRule` |
| `contains_private_residence` | boolean | não | Indica presença de coordenadas de residência privada |
| `contains_pii_or_voice` | boolean | não | Indica presença de voz, nome ou TCLE pessoal |
| `file_name` | string | sim | Nome do arquivo segregado (ex.: `pontos_mapa_falado.geojson`) |
| `mime_type` | string | sim | MIME type do artefato |
| `sha256` | string | sim | Hash SHA-256 (64 hex) para integridade probatória |
| `storage_backend` | select | sim | `local_segregated_vault \| aws_s3_object_lock_worm` |
| `storage_uri` | string | sim | URI no cofre local ou `s3://jalapao-clpi-worm-sa-east-1/...` |
| `worm_retention_mode` | select | sim | `COMPLIANCE \| GOVERNANCE` |
| `worm_retain_until` | datetime | sim | Data limite de retenção WORM — **UTC** |
| `kms_key_alias` | string | não | Alias KMS dedicado (`alias/jalapao-clpi-community-vault`) |
| `approval_record_id` | string | não | Vínculo opcional a `community_approvals.id` |
| `recorded_at` | datetime | sim | Timestamp de registro — **UTC** |

---

## Collection: `place_media` (CTB-1 — contribuições públicas)

Migration `1797600000_ctb1_place_media.js`. Fotos enviadas por **visitantes
sem login** pelo app do turista (proposta em
[CONTRIBUICOES-PUBLICAS.md](product/CONTRIBUICOES-PUBLICAS.md)). Escrita só
pelo Hub (conta de serviço) depois do pipeline de filtros; leitura pública
só pela projeção do Hub (`listApproved`), nunca direto. A foto do dia do
posto **não** usa esta coleção: segue `place_daily_media` (ADR 0002).

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `place` | relation `places` | sim | |
| `source` | select | sim | `posto \| colaborador \| visitante` (F1 grava só `visitante`; `colaborador` na F3) |
| `author` | relation `users` | não | vazio para visitante |
| `device_hash` | text (64) | não | SHA-256 de id aleatório do navegador + sal do servidor; só para limites |
| `file` | file | sim | JPEG re-codificado pelo Hub (≤1600 px, sem EXIF, rostos desfocados). Thumbs `160x160`, `480x480`, `800x0` |
| `kind` | select | sim | `photo \| video` |
| `captured_at` | date | não | EXIF (lido como BRT) ou data do arquivo — **UTC** |
| `received_at` / `updated` | autodate | não | **UTC** |
| `distance_m`, `accuracy_m` | number | não | distância até o atrativo; a coordenada do visitante **não** é guardada |
| `caption` | text (140) | não | sem links, telefones ou termos bloqueados |
| `status` | select | sim | `recebida \| aprovada \| recusada \| oculta` |
| `checks` | json | não | resultado dos filtros: `vision` (`ok \| indisponivel`), `safe` (probabilidades SafeSearch), `faces_blurred` (só a contagem; nunca caixas), `text_ratio`, `age_h`, `sem_localizacao`, `coordenada_aproximada` |
| `phash` | text (16) | não | dHash 64 bits para detectar repetida |
| `reject_reason` | select | não | `impropria \| print_texto \| repetida \| antiga \| fora_do_local \| baixa_qualidade \| outra` |
| `reviewed_by` / `reviewed_at` | relation `users` / date | não | |
| `reports` | number | não | denúncias anônimas; 3 → `oculta` |
| `license` | select | sim | `CC-BY-4.0` (D2) |
| `is_daily_shot` | bool | não | reservado |

Regras: list/view/update = conta de serviço (pelo e-mail) ou
coordenador/admin, ou gestor/gerente com `users.place_id = place`;
create = só conta de serviço; delete = `null`.

---

## Collection: `place_daily_media` (proposta — ADR 0002)

> **Proposta, sem migration.** Especificada na
> [ADR 0002](adr/0002-midia-do-dia-e-camera-ao-vivo.md) (`PROPOSTA`) e no
> [contrato v1 do Momento do dia](contracts/moment-of-day.md); não
> existe no schema observado. Bloqueada para imagem real até o protocolo de
> privacidade de mídia (#95) e as decisões D2/D3.

Foto do dia por atrativo (produto C da ADR 0002). Só metadados: os bytes
ficam no Cloud Storage (`daily/` público quando aprovada, `held/` privado em
moderação). Criada só pelo servidor (`media-process`); o tablet nunca escreve
aqui.

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `id` | string | sim | Auto PocketBase |
| `created` | autodate | não | Timestamp de criação no servidor — **UTC** |
| `updated` | autodate | não | Timestamp da última escrita no servidor — **UTC** |
| `place_id` | text (máx 64) | sim | ID do local em `places` |
| `day_brt` | text (`YYYY-MM-DD`) | sim | Dia civil em BRT, calculado no servidor (regra de `hub/src/lib/tz.ts`) |
| `kind` | select | sim | `photo` (reservado para futuro `video`) |
| `status` | select | sim | `processando \| pendente \| aprovada \| rejeitada \| substituida \| expirada \| erro` |
| `variants` | json | não | Nomes de objeto por largura: `{"1920": "...", "960": "...", "480": "..."}`. Nunca URL; vazio após expirar/rejeitar |
| `width` | number | não | Largura da maior variante (px) |
| `height` | number | não | Altura da maior variante (px) |
| `byte_size` | number | não | Tamanho da maior variante (bytes) |
| `content_sha256` | text (64) | não | SHA-256 da maior variante publicada |
| `captured_at` | datetime | não | Momento da captura informado pelo app — **UTC** |
| `received_at` | datetime | sim | Momento em que o objeto chegou ao bucket — **UTC** |
| `expires_at` | datetime | sim | `received_at` + 30 dias — **UTC** |
| `device_id` | text (máx 64) | sim | Dispositivo do inventário que enviou; sem nome de pessoa |
| `client_media_id` | text (máx 64) | sim | ID gerado no tablet para idempotência; único por `device_id` |
| `credit` | text (máx 120) | não | Crédito público (o do atrativo) |
| `license` | text (máx 120) | sim | Licença do termo de adesão (ex.: autorização de uso, CC BY 4.0) |
| `moderation` | json | não | Revisão humana v1: decisão, motivo, `reviewed_by`, `reviewed_at`. Triagem futura, se autorizada, guarda só `feature/version/detected/count/threshold`; nunca caixas, pontos faciais, emoções, identidade ou resposta bruta |

Índices propostos: único parcial `(place_id, day_brt) WHERE status = 'aprovada'`;
único `(device_id, client_media_id)`; `(place_id, status, expires_at)`.

Regras propostas:

- `createRule = null` (só superuser de automação do `media-process`).
- `listRule`/`viewRule` públicos só para `status = "aprovada" && expires_at > @now`;
  gestor/coordenador/admin veem também `pendente` dos seus atrativos.
- `updateRule`: gestor/coordenador/admin, só a transição de moderação
  `pendente -> aprovada | rejeitada`; demais transições pelo superuser.
- `deleteRule = null` (expiração muda o status e apaga a imagem; o registro
  fica para auditoria).

---

## Collections do folio (FOL-01 · Incrementos 1–5 — `1798000000`, `1798200000`, `1798300000`)

Fundação de dados da conta unificada de estadia (`docs/contracts/folio.md`
§2–§4). Incremento 2 adiciona os comandos `folio.open/close/transfer/
correct` e `charge.post/void/correct` no tablet
(`lib/services/folio/folio_commands.dart`), offline-first pela outbox
SYNC-01: o `id` do record é o ref do cliente (`fol_*`/`chg_*`, ≤15
chars) e a elegibilidade/conflitos da §6 são validados localmente antes
do dreno. Sem UI de lançamento ainda; nenhuma collection existente é
alterada e nenhuma migration nova foi necessária.
Saldo **não** é persistido: derivado de charges `posted` atualmente
atribuídos ao folio menos payments settled (§1.3). Zero PII de hóspede:
`room_label`/`subfolios` são rótulos gerados pelo sistema.
Incremento 5 (`/conta/<token>`, §9) roda no Hub com a conta de serviço
(`hub-servico@jalapao-monitor.invalid`, papel `pesquisador`, sem
`users.place_id`): a leitura que ele faz (`guest_folio`, `folio_charge`,
`payments`, `meal_order`, `reservations`, `menu_items`) já passa via
`CONTA_COM_PAPEL` + escopo, e a única escrita — `order.place`/
`order.cancel` em `meal_order` — é liberada à conta exata por e-mail na
migration `1798300000`, restrita a criar `source=tourist_qr`/`placed`
com preço positivo e a cancelar `placed|confirmed -> cancelled` sem
tocar nos demais campos. O papel da conta **não** é promovido a
operação de campo. `places` mantém a trava CLPI/AUD-5: place restrito
não expõe `meal_cutoff_local` ao serviço e o Hub usa o default da spec
(16:00 BRT).

### `guest_folio`

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `folio_ref` | string | sim | Ref opaca do cliente (`fol_*`), índice único |
| `place_id` | string | sim | Empreendimento dono da conta (escopo de acesso) |
| `kind` | select | sim | `stay` (1:1 com `res_*`) \| `agency` (lote por período) |
| `reservation_ref` | string | condicional | Obrigatório em `stay`; índice único parcial: um folio `open` por estadia |
| `agency_ref` / `period` | string | condicional | Obrigatórios em `agency` (`period` = `YYYY-MM`); índice único parcial `(agency_ref, period)` com `state=open` |
| `room_label` | string | condicional | Obrigatório em `stay`; gerado pelo sistema, nunca nome |
| `subfolios` | json | não | Rótulos `H-1…H-n` (§2.1) |
| `credit_limit_cents` | number | não | Teto de lançamentos; vazio = sem teto |
| `account_token_verifier` | string | condicional | **Hash** do `account_token` (nunca o token em claro); obrigatório em `stay`, vazio em `agency` |
| `account_token_expires_at` | datetime | não | TTL/revogação da projeção `/conta/<token>` (§9) |
| `session_id` | string | sim | Sessão que abriu a conta |
| `state` | select | sim | `open \| settled \| closed_unpaid \| transferred` |
| `opened_at` / `settled_at` / `closed_at` | datetime | sim/não | UTC; exibição BRT |
| `created` / `updated` | autodate | não | Escrita no servidor (SYNC-02) |

### `folio_charge`

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `charge_ref` | string | sim | Ref opaca do cliente (`chg_*`), índice único |
| `folio_ref` / `place_id` / `session_id` | string | sim | Folio atualmente atribuído (muda via `charge.transferred`) |
| `kind` | select | sim | `dinner \| lunch \| breakfast \| lodging \| service \| product \| fee` |
| `label` | string | sim | ≤80, item do extrato; proibido nome de hóspede |
| `qty` / `unit_amount_cents` / `amount_cents` | number | sim | `amount_cents` derivado (`qty × unit`), nunca digitado |
| `subfolio_ref` | string | não | Subconta `H-n`; vazio = conta principal |
| `service_date` | string | sim | Dia civil BRT `YYYY-MM-DD` |
| `source` | select | sim | `app_tablet \| kitchen` (`tourist_qr` reservado, fora do enum v1) |
| `order_ref` | string | não | Lastro quando nasce de `order.fulfill` |
| `state` | select | sim | `posted \| voided` (nada se apaga) |
| `voided_at` / `void_reason` / `voided_by` | datetime/string | não | Preenchidos no estorno |
| `posted_at` | datetime | sim | UTC |
| `created` / `updated` | autodate | não | Escrita no servidor |

### `meal_order`

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `order_ref` | string | sim | Ref opaca do cliente (`ord_*`), índice único |
| `folio_ref` / `place_id` | string | sim | Estadia que encomenda |
| `session_id` | string | condicional | Vazio quando `source=tourist_qr` (D4) |
| `service` / `service_date` | select/string | sim | `dinner \| lunch \| breakfast`; dia civil BRT |
| `covers` | number | sim | Pratos a preparar — o dado da cozinha |
| `item_label` / `unit_amount_cents` | string/number | não | Menu do dia e preço do cover |
| `cutoff_at` | datetime | sim | Derivado do cutoff do place (default 16:00 BRT → UTC) |
| `notes` | string | não | ≤200, `pii`-adjacente; vai à cozinha |
| `source` | select | sim | `app_tablet \| tourist_qr` |
| `state` | select | sim | `placed \| confirmed \| cancelled \| fulfilled` |
| `placed_at` / `confirmed_at` / `cancelled_at` / `fulfilled_at` | datetime | sim/não | UTC |
| `created` / `updated` | autodate | não | Escrita no servidor |

### `payments` (FOL-01 inc. 4 — `1798200000`)

| Campo | Tipo | Obrig. | Notas |
|---|---|---|---|
| `payment_ref` | string | sim | Ref opaca do cliente (`pay_*`), índice único |
| `place_id` / `session_id` | string | sim | Empreendimento e sessão que registrou |
| `linked_ref` | string | sim | Transação de origem; no settlement do folio é `fol_*` (§5) |
| `method_ref` | string | sim | `pm_*` do catálogo (`pm_conta_agencia` = `agency_invoice` deferred) |
| `amount_cents` / `refunded_amount_cents` | number | sim/não | Parcela ≥1; estornos acumulados (parcial mantém `settled`) |
| `currency` | string | não | Fixo `BRL` |
| `channel` | select | sim | `walk_in \| agency \| online` (lote de agência: `agency`) |
| `state` | select | sim | `authorized \| settled \| refunded \| voided` |
| `authorized_at` / `settled_at` / `refunded_at` / `voided_at` | datetime | sim/não | UTC; exibição BRT |
| `created` / `updated` | autodate | não | Escrita no servidor |

## Collections da operação por WhatsApp (WA-1 — `1799400000_wa1_whatsapp_operator`)

Ponte Chatwoot → Hub (`POST /api/whatsapp/operador`): o operador escreve no
WhatsApp oficial, a ponte entende a intenção num schema fechado, pede SIM e só
então grava. Código em `hub/src/lib/whatsapp-operator*.ts`. Operação (ligar, pausar, vincular, trocar segredo, reverter):
[`operations/WHATSAPP_OPERADOR.md`](operations/WHATSAPP_OPERADOR.md).

### `whatsapp_operator_links`

Vínculo número de WhatsApp → place. É credencial operacional: só a gestão
cria ou troca; nada se apaga (desativar com `active=false`).

| Campo | Tipo | Notas |
|---|---|---|
| `user_id` | text | Conta do operador/gerente (`users.id`) |
| `place_id` | text | Place que o número opera |
| `whatsapp` | text | Só dígitos com DDI 55 (`^55[0-9]{10,11}$`); um único vínculo **ativo** por número (`idx_wa_links_active_whatsapp`, parcial) |
| `role` | select | `operador \| gerente` |
| `active` | bool | `false` = vínculo encerrado |
| `linked_by` | text | Quem vinculou (gestão) |

### `whatsapp_operator_events` (append-only)

Auditoria de cada passo da ponte. `updateRule = null`, `deleteRule = null`.

| Campo | Tipo | Notas |
|---|---|---|
| `idempotency_key` | text | Único (`idx_wa_events_idempotency`): uma mensagem do Chatwoot gera no máximo um evento; reentrega do webhook não duplica |
| `kind` | select | `proposto \| confirmado \| gravado \| recusado \| erro \| leitura \| nao_habilitado \| esclarecimento \| ajuda \| humano` |
| `intent` | select | Intenções do schema fechado + `desconhecida` |
| `place_id`, `user_id` | text | Do vínculo |
| `phone_masked` | text | Só `5563*****1234` (`^[0-9*]*$`); nunca o número inteiro |
| `chatwoot_conversation_id`, `chatwoot_message_id` | text | Ids externos |
| `payload` | json (≤ 2000 B) | Intenção estruturada (ex.: `{pax, adults, children, origin}`), nunca texto livre executável |
| `ref_key` | text | Proposta a que um SIM/NÃO/gravação se refere |
| `record_collection`, `record_id` | text | Registro gravado (ex.: `visits`) |
| `text_excerpt` | text (≤ 160) | Trecho normalizado da mensagem do próprio operador, para disputa |
| `occurred_at` | date | **UTC** |

### Regra nova em `visits.createRule`

Além de `OPERACAO_CAMPO` (inalterado), a conta de serviço do Hub cria **só**
chegada na fila vinda do WhatsApp: `status = "fila"`, `tablet_id = "WHATSAPP-9"`,
`place_id` preenchido, `pax_qty` 1–60, sem `entry_time`/`exit_time`. O id da
visita é determinístico a partir da proposta (SIM repetido não duplica) e o
código de grupo usa a faixa `G-9001…` (slot 9, sem colidir com tablets 1–8).
O tablet do local recebe o grupo pelo pull de `visits` por `atrativo`.

---

## Regras de autenticação (observadas e alvo SEC-3)

Estado após `1797800000_sec3_fechar_acesso_anonimo.js` (aplicar em produção **somente após** integrar o `#283` e confirmar 100% dos tablets vinculados a contas `posto-NN` com papel `operador` na aba Tablets; até lá, as collections de campo ainda estão na transição anônima):

| Collection | create | list/view | update | delete |
|---|---|---|---|---|
| `places` | `gestor \| coordenador \| admin \| lideranca_comunitaria` + CLPI/AUD-5 (`pending` ou `active` com aprovação comunitária) — `gerente` fora desde BATH-1 (`1798600000`, #370) | `CONTA_COM_PAPEL` (`users` com `role != ""`) + oculta `blocked_private_residence` e `restricted_community` fora de `lideranca_comunitaria \| coordenador \| admin` | escrita geral `gestor \| coordenador \| admin \| lideranca_comunitaria` + CLPI/AUD-5 (`pending -> active` exige registro CLPI sem veto/residência privada); `gerente` somente PATCH parcial de `bath_cycle_minutes` no próprio place fervedouro (`users.place_id = id`, demais campos `:isset = false`, BATH-1) | coordenador/admin (SEC-2, `1797500000`; arquivar por status é o caminho normal) |
| `place_bath_cycle_events` (BATH-1, `1798600000`) | quem altera `bath_cycle_minutes` (gestor/coordenador/admin/liderança; gerente só do próprio `place_id`), ator amarrado (`actor_id`/`actor_role` = conta) (append-only) | idem create (gerente só o próprio place) | `null` (imutável) | `null` (imutável) |
| `normative_capacities` | gestor/coord/admin | `CONTA_COM_PAPEL` (`users` com `role != ""`) | gestor/coord/admin | `null` (só superuser) |
| `manual_adjustment_events` | `OPERACAO_CAMPO` (`operador \| gestor \| gerente \| coordenador \| admin`) (append-only) | `CONTA_COM_PAPEL` | `null` (imutável) | `null` (imutável) |
| `place_offers` | `OPERACAO_CAMPO` (tablet, outbox) | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` (revogar/ajustar) | `null` (não apagar) |
| `place_merge_events` | auth gestor/coord/admin | auth | `null` (imutável) | `null` (imutável) |
| `device_status` | `OPERACAO_CAMPO` + `tablet_id != ""` (SEC-3, `1797800000`; transição anônima em `1797700000`) | gestor/gerente/coord/admin | `OPERACAO_CAMPO` + sem trocar `tablet_id` (SEC-3, `1797800000`) | `null` (só superuser) |
| `print_jobs` | `OPERACAO_CAMPO` (append-only) | `CONTA_COM_PAPEL` | `null` (imutável) | `null` (imutável) |
| `community_associations` | lideranca/coord/admin | `""` | lideranca/coord/admin | `null` (só superuser) |
| `community_approvals` | lideranca/coord/gestor/admin | `""` (sem PII/TCLE) | `null` (imutável) | `null` (imutável) |
| `community_vault_manifest` | lideranca/coord/admin (`public_export_allowed = false`) | lideranca/coord/admin (**ZERO acesso público**) | `null` (WORM) | `null` (WORM) |
| `place_media` (CTB-1, `1797600000`) | só conta de serviço do Hub (e-mail) | serviço; coord/admin; gestor/gerente do próprio `place_id` — público só pela projeção do Hub | igual a list | `null` |
| `place_daily_media` *(proposta — ADR 0002)* | `null` (só superuser de automação) | público só `aprovada` e não expirada; gestor/coord/admin veem `pendente` | gestor/coord/admin: `pendente -> aprovada \| rejeitada` | `null` |
| `visits` | `OPERACAO_CAMPO`; **ou** conta de serviço do Hub só com chegada do WhatsApp (`status=fila`, `tablet_id=WHATSAPP-9`, 1–60 pessoas — WA-1, `1799400000`) | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` (só superuser — SEC-2, `1797500000`; correção = status `removido`) |
| `whatsapp_operator_links` (WA-1, `1799400000`) | gestor/coord/admin | gestor/coord/admin + conta de serviço do Hub | gestor/coord/admin (desativar com `active=false`) | `null` |
| `whatsapp_operator_events` (WA-1, `1799400000`) | só conta de serviço do Hub (append-only) | gestor/coord/admin + conta de serviço do Hub | `null` (imutável) | `null` (imutável) |
| `place_visits` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` (só superuser) |
| `reservations` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` (só superuser — SEC-2, `1797500000`; correção = status `cancelada`) |
| `receipts` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` (void/reprint são update de estado) | `null` (nada se apaga) |
| `daily_closes` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` (transições de estado) | `null` (revisões preservadas) |
| `close_divergences` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` (nada se apaga) |
| `tickets` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` |
| `ticket_uses` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` |
| `menu_orders` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` |
| `guest_folio`, `folio_charge`, `payments` (FOL-01, `1798000000`/`1798200000`) | `OPERACAO_CAMPO` + escopo `users.place_id` quando vinculado | `CONTA_COM_PAPEL` + escopo `users.place_id` quando vinculado (coordenador/admin: território) | `OPERACAO_CAMPO` + escopo `users.place_id` quando vinculado | `null` (nada se apaga) |
| `meal_order` (FOL-01, `1798000000` + `1798300000`) | `OPERACAO_CAMPO` + escopo `users.place_id` quando vinculado; **ou** conta de serviço do Hub (e-mail exato `hub-servico@jalapao-monitor.invalid`) só com `source=tourist_qr`, `state=placed`, `session_id=""` e `unit_amount_cents > 0` (`order.place` do `/conta`) | `CONTA_COM_PAPEL` + escopo `users.place_id` quando vinculado (coordenador/admin: território) | `OPERACAO_CAMPO` + escopo `users.place_id` quando vinculado; **ou** conta de serviço do Hub só na transição `placed\|confirmed -> cancelled`, demais campos imutáveis (`order.cancel` do `/conta`) | `null` (nada se apaga) |
| `place_events` | `OPERACAO_CAMPO` | `CONTA_COM_PAPEL` | `OPERACAO_CAMPO` | `null` |
| `users` | role guard | `id = @request.auth.id` | self + role guard | `id = @request.auth.id` |
| `ticket_products`, `menu_items` | gestor/coord/admin (SEC-1, `1797050000`) | `CONTA_COM_PAPEL` (SEC-3; leitura pública via rotas do Hub) | gestor/coord/admin | `null` (desativar com `active=false`) |

O pay-api também exige o header `X-Device-Key` (= `PAYAPI_DEVICE_KEY`) nas
rotas de pedidos, emissão/verificação de ingresso, chaves e estado OAuth
(`ops/pay-api/app/auth.py`); tablets recebem a chave por `--dart-define=PAY_DEVICE_KEY`
e o Hub por `PAY_API_DEVICE_KEY` (server-side). Vazia = transição, sem checagem.

O fechamento do acesso anônimo foi implementado em camadas: exclusões bloqueadas em SEC-2 (`1797500000_sec2_bloquear_exclusao_anonima.js`), catálogos em SEC-1 (`1797050000_sec1_catalogo_so_gestor.js`), contas `posto-NN` nos tablets (`DeviceSession`), conta de serviço no servidor do Hub e SEC-3 (`1797800000_sec3_fechar_acesso_anonimo.js`) para as 18 collections operacionais. Restrição de escopo por `users.place_id` para `operador` fica para etapa posterior; para `gerente` em `places` ela entrou na BATH-1 (`1798600000`, #370): gerente saiu da escrita geral e só atualiza `bath_cycle_minutes` do próprio fervedouro, com log em `place_bath_cycle_events`.

## Collections legadas/órfãs no snapshot

| Collection | Origem | Situação |
|---|---|---|
| `fluxo_turistico` | legado v1 | Sem consumidor no código; regras `null` (só superuser). Mantida — pode conter dados do campo; remoção é decisão humana |
| `Visitsas` | provável typo na admin UI | Sem consumidor; regras `null`. Migration `1794933300_reconcile_drop_visitsas.js` remove **somente se vazia** |

As collections de dados (`places`, `visits`, `place_visits`, `reservations`)
receberam `created`/`updated` autodate de servidor na migration SYNC-02.
Esses timestamps medem escrita/recebimento no PocketBase; `created_at_v2` em
`places` continua sendo o timestamp de cadastro preenchido pelo app.

## Notas de timezone

Todos os campos `datetime` são armazenados em UTC pelo PocketBase.
O PocketBase normaliza internamente qualquer offset recebido.
Filtros de "hoje" no Hub usam `dateBRTRange()` — ver `docs/TIMEZONE_POLICY.md`.

## Origem do turista (`origins`, migration `1796900000_org1_origins_json`)

Presente em `visits`, `place_visits` e `reservations`. Lista de parcelas, porque
um grupo pode dividir pacote entre pessoas de lugares diferentes:

```json
[
  {"kind": "municipio", "code": "1721000", "label": "Palmas – TO", "pax": 7},
  {"kind": "pais", "code": "JP", "label": "Japão", "pax": 3}
]
```

- `kind`: `municipio` (código IBGE de 7 dígitos), `uf` (sigla), `pais`
  (ISO 3166-1 alfa-2) ou `nao_informado` (`code` vazio).
- A soma de `pax` é sempre igual a `pax_qty` do registro: o app redistribui
  proporcionalmente ao dividir grupo ou corrigir quantidade, e a diferença vira
  `nao_informado` (nunca origem inventada).
- Catálogo no app: `assets/geo/` (IBGE localidades + países), gerado por
  `ops/geo/build_gazetteer.py`.
- Registros anteriores à migration têm `origins = null` e só `origin_city` em texto livre.

## Collection: `ticket_products` (PAY-8 · categorias PAY-9)

Catálogo de ingressos que um atrativo **pode** vender pelo checkout do app
(`payments_mode` = `external` ou `mp_link`). Lido online pela tela de venda e
editado pela tela CATÁLOGO do Painel do Gestor; sem cópia Hive.
Migrations: `1796300000_pay8_ticket_products`, `1796400000_pay8b_repair_pay5_ticket_products`,
`1797050000_sec1_catalogo_so_gestor` (escrita só gestor/coordenador/admin), `1797100000_pay9_ticket_categories`.

| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `place_id` | text (máx 64) | sim | ID do local |
| `name` | text (máx 120) | sim | Ex.: "Entrada adulto", "Meia estudante" |
| `price_cents` | number (min 0) | sim | Preço por pessoa em centavos |
| `valid_hours` | number (1..720) | não | Validade do ticket TLP1 |
| `active` | bool | não | Desativar em vez de apagar (`deleteRule = null`) |
| `sort_order` | number | não | Ordem de exibição |
| `category` | select | não | `inteira` \| `meia` \| `isento` \| `pacote`. Vazio = `inteira` (backfill da PAY-9) |
| `exemption_reason` | text (máx 120) | não | Motivo curto da isenção, definido pelo local ("criança até 6 anos", "morador", "condutor credenciado") |

Regras:

- `isento` exige `price_cents = 0` (validado no app). Isentos entram na contagem
  da venda, mas não geram valor nem pedido no pay-api.
- A venda é **por pessoa**: o operador escolhe quantas pessoas de cada
  categoria compram pelo app; a soma é limitada ao pax do grupo e pode ser
  menor (quem paga na maquininha própria ou não compra fica de fora).
- Ingresso ≠ visitante: o pax já foi registrado antes da venda e não muda.
- Venda nunca condiciona entrada (Dec. 099/2026 art. 11 §2). Locais de gestão
  `pej_naturatins` (tabela normativa) não recebem oferta de venda mesmo com
  `payments_mode` ligado.

## Collections do push da fila (PUSH-01 · #324 — `1798400000_push01_queue_push`)

Inscrições de Web Push do turista e claims de envio idempotente. Escrita e
leitura **somente** pela conta de serviço do Hub (`hub-servico@…`, papel
`pesquisador`); o turista fala com as rotas `/api/fila/push` do Hub, nunca
direto com o PocketBase. Operação das chaves VAPID:
`docs/operations/PUSH_FILA_VAPID.md` (sem valores).

### `queue_push_subscriptions`

| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `endpoint` | text (máx 2048) | sim | Endpoint do serviço de push do navegador |
| `endpoint_hash` | text (64, hex) | sim | SHA-256 do endpoint; índice único (upsert/desativação) |
| `p256dh` | text (máx 256) | sim | Chave pública do navegador (base64url) |
| `auth` | text (máx 128) | sim | Segredo de autenticação da inscrição (base64url) |
| `queue_token_hash` | text (64, hex) | sim | SHA-256 do `queue_token` — o token em claro nunca é gravado aqui |
| `lang` | select | sim | `pt` \| `en` \| `es` (idioma do texto do push) |

Sem nome, código do grupo ou atrativo. Inscrição expirada/revogada
(404/410 no envio) e resíduo de dias anteriores são apagados pelo Hub.

### `queue_push_deliveries`

| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `event_key` | text (64, hex) | sim | SHA-256 de inscrição + token hasheado + tipo + dia BRT; índice único = idempotência |
| `subscription_id` | text (máx 64) | sim | Id da inscrição em `queue_push_subscriptions` |
| `kind` | select | sim | `approaching` \| `next` \| `called` |

Retenção curta: o Hub poda registros com mais de 2 dias a cada varredura.
