# Spec — ocorrências e manutenção do empreendimento

- **Status:** `PROPOSED` — recorte do epic
  [#8](https://github.com/rafaloct/jalapao-monitor-v2/issues/8) (tarefa 8.3 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#118](https://github.com/rafaloct/jalapao-monitor-v2/issues/118).
- **Escopo:** especificação de **ocorrências operacionais e manutenção** do
  empreendimento — taxonomia de tipos de ocorrência mapeados a `incident_event`,
  ciclo de **manutenção preventiva e corretiva** (`maintenance_plan` e
  `maintenance_task`), cadastro operacional de **fornecedores e prestadores
  locais** (`local_supplier`), máquina de estados, comandos `POST /v1/commands`
  e **eventos canônicos derivados** da taxonomia. Monitoramento turístico
  apenas — cartografia/DRP é domínio separado; este contrato **não** transforma
  o sistema em ERP generalista (epic #8).
- **Depende de:** taxonomia canônica de eventos
  [`events/README.md`](./events/README.md) (#97 — `DEPENDS_ON` declarado na
  #118), envelope aprovado em [`monitoring-session.md`](./monitoring-session.md)
  (#23, concluída), schema executável
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json),
  matriz de acesso aprovada
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13) e
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md). Referencia ainda
  [`environmental-indicators.md`](./environmental-indicators.md) (#94),
  [`enterprise-indicators.md`](./enterprise-indicators.md) (#117),
  [`device-lifecycle.md`](./device-lifecycle.md) (#106),
  [`device-heartbeat.md`](./device-heartbeat.md) (#109),
  [`data-quality.md`](./data-quality.md) (#99) e
  [`data-dictionary.md`](./data-dictionary.md) (#100). Nenhuma API implementada
  — este documento é especificação.
- **Exemplos:** payloads e envelopes inline — identificadores **sintéticos**
  (o escopo permitido da #118 restringe esta entrega a este arquivo).
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

---

## 1. Princípios e fronteiras de domínio

1. **Série imutável e eventos derivados da taxonomia.** Todo comando usa o
   envelope único de [`monitoring-session.md`](./monitoring-session.md) §1–§3 e
   [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
   (`schema_version`, `command`, `idempotency_key`, `actor_id`, `device_id`,
   `occurred_at`, `payload`). Nenhum registro é apagado (`DELETE`);
   cancelamentos são transições auditadas e retificações usam eventos
   `*.corrected` com `supersedes_event_id` e `reason` (regra 1 de
   [`events/README.md`](./events/README.md) §1).
2. **Ocorrência nasce em `incident_event`; manutenção executa a tratativa.**
   A taxonomia canônica (`events/README.md` §2.6) atribui `incident_event` ao
   epic #9 (detalhamento em `incident-decision-events.md`, previsto na #119).
   Este contrato **não duplica** `incident_event`: define como ocorrências de
   operação, infraestrutura, segurança e conservação do empreendimento se
   classificam sobre `incident_event` e derivam ordens de manutenção
   (`maintenance_task`) via `linked_incident_ref`.
3. **Tempo civil em `America/Sao_Paulo`, verdade temporal em UTC.**
   Agendamentos civis (`scheduled_for`, `next_due_date` em `YYYY-MM-DD`) e
   janelas diárias seguem `America/Sao_Paulo` (BRT = UTC-3 o ano todo —
   [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)); instantes autoritativos de
   abertura, início, conclusão, verificação e cálculo de prazos/MTTR usam
   exclusivamente `server_timestamp` em UTC.
4. **Manutenção não fecha atrativo nem altera limite operacional
   automaticamente.** Uma tarefa crítica (ex.: passarela danificada) pode marcar
   `requires_closure_review = true` para alertar humanos, mas **nunca** altera
   `places.status` nem `operational_limit`
   ([`environmental-indicators.md`](./environmental-indicators.md) §10-S3).
   Qualquer interdição ou reabertura depende de decisão humana registrada via
   `decision_log` (taxonomia §2.10; futuro workflow em #120).
5. **Gestão do atrativo, não ERP generalista (epic #8).** O sistema registra
   plano preventivo, ordem corretiva/preventiva, vínculo a fornecedor local e
   valor operacional declarado opcional (`declared_cost_cents`, `BRL`), mas
   **não** modela almoxarifado/estoque, cotação/licitação, folha de pagamento,
   contas a pagar nem emissão fiscal. Despesas de manutenção não entram no
   [`daily-close.md`](./daily-close.md) de bilheteria nem criam `payment_event`.
6. **Minimização de PII em ocorrências e fornecedores (LGPD).** Textos livres
   (`title`, `description`, `completion_notes`, `cancel_reason`,
   `display_label` de autônomo) são **`pii`-adjacentes**
   ([`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2). Dados
   bancários/chave PIX, CPF/RG, endereço residencial e telefone pessoal de
   fornecedores ou prestadores são **proibidos** nos eventos canônicos.

---

## 2. Tipos de ocorrência e classificação da manutenção

### 2.1 Tipos de ocorrência do empreendimento (`occurrence_type`)

Em campo, o operador ou gerente registra fatos anômalos ou demandas estruturais
como `incident_event` (`events/README.md` §2.6). A tabela abaixo define os
tipos padronizados de ocorrência do empreendimento, mapeando cada um para o
campo `category` já fixado na taxonomia (`safety | environment | operation |
security`), a severidade mínima recomendada e se costuma originar uma
`maintenance_task` corretiva:

| `occurrence_type` | Descrição operacional | `incident_event.category` | Severidade típica | `asset_area` associada | Gera manutenção corretiva? |
|---|---|---|---|---|---|
| `trail_damage` | Erosão, degrau quebrado, árvore caída ou bloqueio em trilha | `operation` \| `safety` | `medium`–`high` | `trail_and_access` | Sim |
| `boardwalk_deck_wear` | Dano estrutural em passarela, deck, ponte ou corrimão | `safety` | `high`–`critical` | `trail_and_access` / `visitor_facility` | Sim (prioridade `high`/`critical`) |
| `signage_damage` | Placa de orientação, aviso ou limite de visitação danificada/ausente | `operation` | `low`–`medium` | `trail_and_access` | Sim |
| `sanitation_water_system` | Falha em abastecimento de água, banheiro ou fossa ecológica | `operation` \| `environment` | `medium`–`high` | `water_and_sanitation` | Sim |
| `waste_facility_issue` | Transbordo, dano em lixeira/ponto de coleta ou abrigo de resíduos | `environment` | `low`–`medium` | `waste_infrastructure` | Sim |
| `accessibility_barrier` | Rampa obstruída, dano em piso tátil ou banheiro adaptado inoperante | `operation` | `medium`–`high` | `accessibility` | Sim |
| `energy_comms_outage` | Queda de energia solar/gerador, iluminação ou link de conectividade | `operation` | `medium`–`high` | `energy_and_comms` | Sim |
| `field_equipment_fault` | Defeito em equipamento de apoio operacional ou hardware de estação | `operation` | `medium` | `field_equipment` | Opcional (`linked_device_ref`) |
| `conservation_damage` | Rompimento de cerca de proteção, aceiro ou área em recuperação | `environment` | `medium`–`high` | `conservation_structure` | Sim |
| `visitor_safety_incident` | Queda, mal-estar, incidente em água/trilha sem falha de estrutura | `safety` | `medium`–`critical` | — | Não (somente se revelar falha física) |
| `access_security_event` | Invasão fora de horário, vandalismo ou conflito de acesso | `security` | `medium`–`high` | `visitor_facility` / `trail_and_access` | Condicional (se houver dano físico) |

Regra de vínculo:
- Quando uma ocorrência exigir reparo físico, o operador ou gerente abre uma
  `maintenance_task` (`kind="corrective"`, `origin="incident"`,
  `linked_incident_ref="<inc_ref>"`).
- Fechar o `incident_event` (`incident.closed`) e concluir a `maintenance_task`
  (`maintenance.completed`) são atos independentes, mas recomenda-se que a
  resolução final do incidente por falha física referencie a `task_ref`
  concluída (e vice-versa).

### 2.2 Tipos e eixos de classificação da manutenção

Toda ordem `maintenance_task` declara obrigatoriamente **natureza (`kind`)**,
**origem (`origin`)**, **área física (`asset_area`)** e **prioridade
(`priority`)**:

| Eixo | Enum | Valores | Significado |
|---|---|---|---|
| `kind` | ciclo de manutenção | `preventive` \| `corrective` | `preventive`: programada/cíclica para evitar degradação ou falha; `corrective`: reativa a ocorrência, inspeção ou defeito observado |
| `origin` | origem da demanda | `preventive_schedule` \| `incident` \| `inspection` \| `sustainability_action` | `preventive_schedule` exige `plan_ref`; `incident` exige `linked_incident_ref`; `inspection` (vistoria avulsa); `sustainability_action` (melhoria ambiental, conservação ou acessibilidade prevista no epic #8) |
| `asset_area` | infraestrutura alvo | `trail_and_access` \| `water_and_sanitation` \| `energy_and_comms` \| `waste_infrastructure` \| `accessibility` \| `conservation_structure` \| `visitor_facility` \| `field_equipment` | Cobre os alvos explícitos do epic #8: trilhas/estrutura, água, energia, resíduos, acessibilidade, conservação, recepção e equipamentos |
| `priority` | urgência operacional | `low` \| `medium` \| `high` \| `critical` | `critical` exige `requires_closure_review` explícito e verificação posterior (`awaiting_verification → completed`) |
| `execution_mode` | quem executa | `internal_staff` \| `local_supplier` \| `mixed` | `local_supplier` e `mixed` exigem `supplier_ref` apontando um `local_supplier` `active` |

Combinações válidas entre `kind` e `origin`:
- `kind = "preventive"` aceita `origin ∈ {preventive_schedule, sustainability_action, inspection}`. Não aceita `origin = "incident"`.
- `kind = "corrective"` aceita `origin ∈ {incident, inspection, sustainability_action}`. Não aceita `origin = "preventive_schedule"`.
- Violação dessa regra na criação rejeita **`MAINTENANCE_KIND_ORIGIN_MISMATCH` (422)**.

### 2.3 Tipos de fornecedores e prestadores locais (`local_supplier`)

Para medir a participação de fornecedores e trabalhadores locais sem virar ERP
de compras (epic #8), `local_supplier` classifica duas dimensões ortogonais:

| Eixo | Valores | Regra |
|---|---|---|
| `supplier_kind` | `local_business` \| `cooperative_association` \| `individual_provider` \| `external_specialist` | Tipo organizacional do prestador ou fornecedor de insumo |
| `locality_scope` | `community_immediate` \| `municipality_jalapao` \| `state_tocantins` \| `outside_state` | Grau de enraizamento territorial: comunidade/entorno do atrativo, município do território Jalapão, restante do Tocantins ou fora do estado |

---

## 3. Entidades canônicas

### 3.1 `maintenance_plan` — plano preventivo recorrente (`entity_id` = `plan_ref`)

Recurso criado por `maintenance_plan.define`; `entity` do envelope de resposta =
`"maintenance_plan"`. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `plan_ref` | string (`mpl_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global (reconciliação F4); nunca reutilizada |
| `place_id` | string | sim | Atrativo coberto pelo plano |
| `asset_area` | enum (§2.2) | sim | Área de infraestrutura coberta |
| `title` | string | sim | Título operacional curto (ex.: `"Inspeção de passarela e corrimãos"`) — `pii`-adjacente |
| `cadence_days` | integer ≥ 1 | sim | Intervalo alvo em dias civis BRT entre execuções preventivas (ex.: `7`, `30`, `90`, `180`) |
| `checklist_items` | array\<string\> | não | Lista curta de passos de inspeção (máx. 20 itens; sem nomes pessoais) |
| `default_supplier_ref` | string \| null | não | `supplier_ref` preferencial quando executado por terceiro (`local_supplier` válido) |
| `requires_verification` | boolean | sim | Quando `true`, tarefas geradas passam por `awaiting_verification` antes de `completed` |
| `anchor_date` | string `YYYY-MM-DD` | sim | Data civil BRT inicial de referência do cronograma |
| `next_due_date` | string `YYYY-MM-DD` \| null | sim (servidor) | Próximo vencimento BRT computado (`anchor_date` na criação; recalculado somente quando a tarefa preventiva vinculada entra no estado terminal `completed` — após `maintenance.complete` sem verificação ou após `maintenance.verify` aprovado; `null` quando `retired`) |
| `state` | enum | sim (servidor) | `active` \| `paused` \| `retired` — §4.2 |
| `spec_version` | string SemVer | sim (servidor) | Versão desta spec vigente no `maintenance_plan.defined` |

Imutáveis após criação: `plan_ref`, `place_id`, `asset_area` (mudança de área
ou atrativo exige `retire` + novo `define`).

### 3.2 `maintenance_task` — ordem/registro de manutenção (`entity_id` = `task_ref`)

Recurso criado por `maintenance.create`; `entity` do envelope de resposta =
`"maintenance_task"`. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `task_ref` | string (`mnt_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global para reconciliação F4 offline-first |
| `place_id` | string | sim | Atrativo onde ocorre a manutenção |
| `session_id` | string \| null | não | Sessão `monitoring_session` aberta quando aberta em tablet de campo (vínculo de completude); `null` quando criada pelo `gerente`/`coordenador` fora de turno de bilheteria |
| `kind` | enum | sim | `preventive` \| `corrective` (§2.2) |
| `origin` | enum | sim | `preventive_schedule` \| `incident` \| `inspection` \| `sustainability_action` |
| `plan_ref` | string \| null | condicional | Obrigatório quando `origin="preventive_schedule"`; aponta `maintenance_plan` do mesmo `place_id` |
| `linked_incident_ref` | string \| null | condicional | Obrigatório quando `origin="incident"`; referência opaca `inc_*` a `incident_event` do mesmo `place_id` |
| `linked_device_ref` | string \| null | não | `device_id` opaco (`device-lifecycle.md`) quando a tarefa envolver reparo físico de hardware da estação (`asset_area="field_equipment"`) |
| `asset_area` | enum (§2.2) | sim | Área alvo |
| `priority` | enum | sim | `low` \| `medium` \| `high` \| `critical` |
| `title` | string | sim | Resumo curto do serviço (`≤ 140` chars) — `pii`-adjacente |
| `description` | string \| null | não | Detalhamento operacional — `pii`-adjacente; proibido CPF, telefone ou nome de turista |
| `execution_mode` | enum | sim | `internal_staff` \| `local_supplier` \| `mixed` |
| `supplier_ref` | string \| null | condicional | Obrigatório se `execution_mode ∈ {local_supplier, mixed}`; aponta `local_supplier` |
| `requires_verification` | boolean | sim | `true` obrigatório quando `priority="critical"` ou herdado de `plan_ref.requires_verification` |
| `requires_closure_review` | boolean | sim | Sinaliza ao gerente/coordenador avaliar `decision_log` de fechamento temporário (#120); **nunca** fecha o atrativo automaticamente |
| `state` | enum | sim (servidor) | `planned` \| `scheduled` \| `in_progress` \| `awaiting_verification` \| `completed` \| `cancelled` — §4.1 |
| `scheduled_for` | string `YYYY-MM-DD` \| null | condicional | Data civil BRT prevista (`America/Sao_Paulo`); obrigatória quando `state ∈ {scheduled, ...}` por `maintenance.schedule` |
| `outcome` | enum \| null | quando `completed` | `repaired` \| `mitigated` \| `preventive_ok` \| `replaced` \| `deferred_to_followup` \| `no_fault_found` |
| `completion_notes` | string \| null | não | Observação técnica de conclusão — `pii`-adjacente |
| `declared_cost_cents` | integer ≥ 0 \| null | não | Custo operacional declarado opcional em centavos (`BRL`) — apenas gerencial, não fiscal/ERP (§1.5) |
| `currency` | string \| null | condicional | Fixo `"BRL"` quando `declared_cost_cents != null` |
| `evidence_refs` | array\<string\> | não | Referências opacas a evidências externas/anexos do empreendimento (sem mídia inline nem biometria) |
| `created_at` / `scheduled_at` / `started_at` / `completed_at` / `verified_at` / `cancelled_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` das respectivas transições |
| `verified_by` | string \| null | (servidor) | `actor_id` do verificador no `maintenance.verified` (não pode ser o mesmo `actor_id` que concluiu quando `priority="critical"` e houver papel distinto disponível — §5.2) |
| `cancel_reason` | string \| null | quando `cancelled` | Motivo obrigatório do cancelamento — `pii`-adjacente |

Imutáveis após criação: `task_ref`, `place_id`, `kind`, `origin`, `plan_ref`,
`linked_incident_ref` (retificação de erro de lançamento usa `maintenance.correct`,
§5.2).

### 3.3 `local_supplier` — fornecedor/prestador local (`entity_id` = `supplier_ref`)

Recurso criado por `supplier.register`; `entity` do envelope de resposta =
`"local_supplier"`. Classe de dados: **`operacional`** (com `display_label`
tratado como **`pii`-adjacente** para `individual_provider`).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `supplier_ref` | string (`sup_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global, nunca reutilizada |
| `scope` | enum | sim | `place` (vínculo específico a `place_id`) \| `territory` (compartilhável por vários atrativos do território/empreendimento) |
| `place_id` | string \| null | condicional | Obrigatório quando `scope="place"`; `null` quando `scope="territory"` |
| `display_label` | string | sim | Nome fantasia / identificação operacional curta (ex.: `"Marcenaria Veredas - Mateiros"`). Para `individual_provider`, evitar nome civil completo em favor de identificação comercial ou pseudônimo operacional |
| `supplier_kind` | enum (§2.3) | sim | `local_business` \| `cooperative_association` \| `individual_provider` \| `external_specialist` |
| `locality_scope` | enum (§2.3) | sim | `community_immediate` \| `municipality_jalapao` \| `state_tocantins` \| `outside_state` |
| `municipality_ibge` | string (`7` dígitos) \| null | condicional | Código IBGE do município (obrigatório para `community_immediate` e `municipality_jalapao`; resolve lacuna de normalização geográfica) |
| `municipality_name` | string | sim | Nome do município/UF para exibição operacional |
| `service_areas` | array\<enum\> | sim | Lista não vazia de `asset_area` (§2.2) e/ou `"supplies"` / `"conservation_services"` |
| `state` | enum | sim (servidor) | `active` \| `inactive` \| `retired` — §4.3 |
| `notes` | string \| null | não | Nota operacional curta — `pii`-adjacente; **proibido** telefone, CPF/CNPJ pessoal, PIX, conta bancária ou endereço residencial |

---

## 4. Máquinas de estado e ciclo preventiva/corretiva

### 4.1 Máquina de estados de `maintenance_task`

```text
  maintenance.create
         │
         ├──[preventiva sem data imediata]──▶ planned ── maintenance.schedule ──┐
         │                                       │                               │
         ├──[com scheduled_for]──────────────────┼───────────────────────────────┤
         │                                       │                               ▼
         │                                       │                           scheduled
         │                                       │                               │
         └──[corretiva imediata: initial_state="in_progress"]                    │ maintenance.start
                                                 │                               ▼
                                                 └─────────────────────────▶ in_progress
                                                                                 │
                              ┌──[requires_verification=true]────────────────────┤
                              ▼                                                  │ [requires_verification=false]
                   awaiting_verification ─── maintenance.verify ─────────────────┤
                              │                                                  ▼
                              └──[verify_result="rework"]──▶ in_progress     completed (terminal)

  Qualquer estado não terminal (planned | scheduled | in_progress | awaiting_verification)
         └── maintenance.cancel (cancel_reason obrigatório) ──▶ cancelled (terminal)
```

Regras da transição preventiva × corretiva:
1. **Ciclo preventivo (`kind="preventive"`):**
   - Pode nascer em `planned` (previsão futura vinda do plano `plan_ref`) ou já em
     `scheduled` (com `scheduled_for` definido).
   - Não pode pular direto para `in_progress` na criação (`initial_state="in_progress"`
     rejeita `PREVENTIVE_CANNOT_START_IMMEDIATELY` (422), preservando
     rastreabilidade de agendamento).
   - O servidor só avança `next_due_date` do `maintenance_plan` vinculado quando
     a execução entra no estado terminal `completed`: imediatamente em
     `maintenance.complete` quando `requires_verification=false`, ou somente em
     `maintenance.verify` com `verify_result="approved"` quando houver verificação.
     O cálculo usa `civil_date_brt(completed_at) + cadence_days`; `rework` não
     avança o plano e uma nova conclusão recalcula a partir do novo `completed_at`.
2. **Ciclo corretivo (`kind="corrective"`):**
   - Pode nascer em `planned` (triagem de ocorrência não imediata), `scheduled`
     (com data marcada) ou diretamente em `in_progress` (emergência em campo —
     `started_at = created_at = server_timestamp`), permitindo resposta rápida
     sem burocracia quando há dano ativo em trilha/estrutura.
   - `priority="critical"` força `requires_verification = true`, garantindo que
     o serviço não encerre sem dupla conferência (`maintenance.verify`).
3. **Retrabalho na verificação:**
   - Se o verificador (`gerente`/`coordenador`) reprovar o serviço em
     `awaiting_verification` (`maintenance.verify` com `verify_result="rework"`),
     a tarefa retorna a `in_progress` preservando histórico completo de eventos.
4. **Terminais (`completed`, `cancelled`):**
   - Não aceitam novas transições operacionais (`TASK_IN_TERMINAL_STATE` 409).
   - Erro de lançamento (ex.: `declared_cost_cents`, `asset_area` ou `supplier_ref`
     incorreto) é corrigido exclusivamente via `maintenance.correct` (evento
     `maintenance.corrected` com `supersedes_event_id`).

### 4.2 Máquina de estados de `maintenance_plan`

```text
  maintenance_plan.define ──▶ active ◀── maintenance_plan.resume ── paused
                                 │                                    │
                                 └─────── maintenance_plan.retire ────┴──▶ retired (terminal)
```

- `paused` suspende contagem de alertas de vencimento (ex.: atrativo em
  recessão sazonal ou fechamento temporário) sem apagar o histórico.
- `retired` é terminal e não aceita novas tarefas com `origin="preventive_schedule"`.

### 4.3 Máquina de estados de `local_supplier`

```text
  supplier.register ──▶ active ◀── supplier.update(state="active") ── inactive
                           │                                              │
                           └────────────── supplier.retire ───────────────┴──▶ retired (terminal)
```

- Somente fornecedores `active` podem ser vinculados em novas tarefas
  (`maintenance.create`/`maintenance.schedule`).
- Tarefas históricas ligadas a fornecedor `inactive` ou `retired` preservam o
  vínculo `supplier_ref` intacto (regra 1 da taxonomia §1).

---

## 5. Eventos canônicos derivados da taxonomia e comandos

Todos os comandos abaixo trafegam em `POST /v1/commands` com o envelope de
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).
Observe a regra sintática do schema: `command` obedece exatamente ao padrão
`^[a-z_]+\.[a-z_]+$` (um único ponto).

### 5.1 Mapa completo comando → evento aplicado → entidade

| Comando (`command`) | Evento aplicado | Entidade (`entity`) | Origem / Derivação na taxonomia (`events/README.md`) |
|---|---|---|---|
| `incident.report` / `.acknowledge` / `.close` / `.correct` | `incident.reported` / `.acknowledged` / `.closed` / `.corrected` | `incident` | **Direto** da taxonomia §2.6 (detalhamento em #119) |
| `maintenance_plan.define` | `maintenance_plan.defined` | `maintenance_plan` | **Adendo derivado** (epic #8 — ciclo preventivo) |
| `maintenance_plan.pause` | `maintenance_plan.paused` | `maintenance_plan` | **Adendo derivado** |
| `maintenance_plan.resume` | `maintenance_plan.resumed` | `maintenance_plan` | **Adendo derivado** |
| `maintenance_plan.retire` | `maintenance_plan.retired` | `maintenance_plan` | **Adendo derivado** |
| `maintenance_plan.correct` | `maintenance_plan.corrected` | `maintenance_plan` | **Derivado** da regra 1 (§1 da taxonomia) |
| `maintenance.create` | `maintenance.created` | `maintenance_task` | **Adendo derivado** (epic #8; referencia `incident` §2.6 quando corretiva) |
| `maintenance.schedule` | `maintenance.scheduled` | `maintenance_task` | **Adendo derivado** |
| `maintenance.start` | `maintenance.started` | `maintenance_task` | **Adendo derivado** |
| `maintenance.complete` | `maintenance.completed` | `maintenance_task` | **Adendo derivado** |
| `maintenance.verify` | `maintenance.verified` | `maintenance_task` | **Derivado** do fluxo de conferência (`verified_by` de `incident_event` §2.6) |
| `maintenance.cancel` | `maintenance.cancelled` | `maintenance_task` | **Adendo derivado** |
| `maintenance.correct` | `maintenance.corrected` | `maintenance_task` | **Derivado** da regra 1 (§1 da taxonomia) |
| `supplier.register` | `supplier.registered` | `local_supplier` | **Adendo derivado** (epic #8 — fornecedores locais) |
| `supplier.update` | `supplier.updated` | `local_supplier` | **Adendo derivado** |
| `supplier.retire` | `supplier.retired` | `local_supplier` | **Adendo derivado** |
| `supplier.correct` | `supplier.corrected` | `local_supplier` | **Derivado** da regra 1 (§1 da taxonomia) |

### 5.2 Regras dos comandos principais (`maintenance.*`)

#### `maintenance.create` — abrir ordem de manutenção (preventiva ou corretiva)

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` existe e está ativo ou em manutenção; se `session_id != null`, sessão `open` no mesmo `place_id` e `device_id`; se `origin="incident"`, `linked_incident_ref` existe no mesmo `place_id`; se `origin="preventive_schedule"`, `plan_ref` existe e está `active` no mesmo `place_id` **e `plan.asset_area == task.asset_area`**; se `supplier_ref != null`, `local_supplier` está `active` e compatível com `place_id` (`scope="territory"` ou `supplier.place_id == place_id`) |
| Chave natural | `task_ref` (proposto pelo cliente) — colisão rejeita `TASK_REF_ALREADY_EXISTS` (409) com `entity_id` |
| Transição | Cria `maintenance_task` em `planned` (padrão), `scheduled` (se `scheduled_for` informado) ou `in_progress` (somente `kind="corrective"` com `initial_state="in_progress"`); emite `maintenance.created` |
| Idempotência | Mesma `idempotency_key` por `actor_id + device_id` → `duplicate` com a confirmação original |
| Conflitos | `TASK_REF_ALREADY_EXISTS` (409); `MAINTENANCE_KIND_ORIGIN_MISMATCH` (422); `PREVENTIVE_CANNOT_START_IMMEDIATELY` (422); `LINKED_INCIDENT_NOT_FOUND` (404); `PLAN_NOT_ACTIVE` (409); `SUPPLIER_NOT_ACTIVE` (409); `FORBIDDEN_PLACE` (403) |

#### `maintenance.schedule` — agendar ou reagendar data/fornecedor

| Aspecto | Regra |
|---|---|
| Pré-condição | `task_ref` em `planned` ou `scheduled`; `scheduled_for` válido (`YYYY-MM-DD`); se atribuir `supplier_ref`, fornecedor `active` e compatível com `task.place_id` (`scope="territory"` ou `supplier.place_id == task.place_id`) |
| Transição | `planned → scheduled` (ou atualiza `scheduled_for`/`supplier_ref` em `scheduled`); emite `maintenance.scheduled` |
| Conflitos | `TASK_NOT_FOUND` (404); `TASK_INVALID_STATE` (409); `SUPPLIER_NOT_ACTIVE` (409); `SUPPLIER_PLACE_MISMATCH` (422) |

#### `maintenance.start` — iniciar execução em campo

| Aspecto | Regra |
|---|---|
| Pré-condição | `task_ref` em `planned` ou `scheduled`; se `execution_mode ∈ {local_supplier, mixed}`, `supplier_ref` já definido no registro ou no payload |
| Transição | → `in_progress`, `started_at = server_timestamp`; emite `maintenance.started` |
| Conflitos | `TASK_NOT_FOUND` (404); `TASK_INVALID_STATE` (409); `MISSING_SUPPLIER_REF` (422) |

#### `maintenance.complete` — registrar conclusão da execução

| Aspecto | Regra |
|---|---|
| Pré-condição | `task_ref` em `in_progress` (ou `scheduled` quando execução rápida em turno único se `kind="corrective"` e não `critical`); `outcome` obrigatório |
| Validação LGPD/anti-ERP | `declared_cost_cents >= 0` opcional (`currency="BRL"` obrigatório se informado); proibido anexar PII ou dados fiscais em `completion_notes` |
| Transição | Se `requires_verification = true` → `awaiting_verification`; caso contrário → `completed` (`completed_at = server_timestamp`); emite `maintenance.completed` como relato de conclusão da execução — o evento não implica avanço de plano enquanto o estado não for terminal |
| Conflitos | `TASK_NOT_FOUND` (404); `TASK_INVALID_STATE` (409); `CURRENCY_MISMATCH` (422) |

#### `maintenance.verify` — verificação técnica/gerencial pós-serviço

| Aspecto | Regra |
|---|---|
| Pré-condição | `task_ref` em `awaiting_verification`; ator autorizado (`gerente` do `emp`, `coordenador` ou `admin`); se `priority="critical"`, `actor_id` deve diferir do autor de `maintenance.completed` salvo quando houver único responsável cadastrado (sinalizado com `self_verified_critical=true` na auditoria) |
| Transição | `verify_result="approved"` → `completed` (`verified_by = actor_id`, `verified_at = server_timestamp`) e, se houver `plan_ref`, avança `next_due_date` na mesma aplicação; `verify_result="rework"` → `in_progress` sem avançar o plano; emite `maintenance.verified` |
| Conflitos | `TASK_NOT_FOUND` (404); `TASK_INVALID_STATE` (409); `FORBIDDEN_ROLE` (403) |

#### `maintenance.cancel` e `maintenance.correct`

- **`maintenance.cancel`**: aceito em qualquer estado não terminal; exige
  `cancel_reason` não vazio (`cancel_reason` é `pii`-adjacente); move para
  `cancelled` (`cancelled_at = server_timestamp`).
- **`maintenance.correct`**: cria evento compensatório `maintenance.corrected`
  com `supersedes_event_id` e `reason` obrigatório (padrão `session.correct` —
  [`monitoring-session.md`](./monitoring-session.md) §6); permitido apenas a
  `gerente` (no próprio `emp` para campos não-estruturais como
  `declared_cost_cents`/`supplier_ref`), `coordenador` e `admin`.

### 5.3 Regras de `maintenance_plan.*` e `supplier.*`

- **`maintenance_plan.define`**: exige `plan_ref` inédito, `place_id`,
  `asset_area`, `title`, `cadence_days >= 1`, `anchor_date` BRT (`YYYY-MM-DD`).
  Colisão de `plan_ref` retorna `PLAN_REF_ALREADY_EXISTS` (409).
- **`maintenance_plan.pause` / `maintenance_plan.resume` /
  `maintenance_plan.retire`**: exigem `plan_ref` existente não `retired`
  (`pause` requer `active`, `resume` requer `paused`); `retire` é terminal.
- **`supplier.register` / `supplier.update` / `supplier.retire` /
  `supplier.correct`**: exigem `supplier_ref` inédito na criação (`409`
  `SUPPLIER_REF_ALREADY_EXISTS`), `municipality_ibge` válido quando
  `locality_scope ∈ {community_immediate, municipality_jalapao}` (`422`
  `SUPPLIER_MISSING_IBGE`), e rejeitam padrões explícitos de PII proibida no
  payload quando detectáveis na borda (ex.: formato explícito de CPF/telefone
  em `notes`).

### 5.4 Exemplos sintéticos no envelope canônico

Todos os exemplos abaixo seguem estritamente
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

#### Exemplo 1 — Request `maintenance.create` (manutenção corretiva derivada de ocorrência)

```json
{
  "schema_version": "1.0.0",
  "command": "maintenance.create",
  "idempotency_key": "1a2b3c4d-0101-4aaa-8bbb-cccccccccccc",
  "actor_id": "usr_synth_gerente_01",
  "device_id": "dev_synth_tablet_01",
  "occurred_at": "2026-11-25T14:15:00Z",
  "payload": {
    "task_ref": "mnt_synth_0042",
    "place_id": "plc_synth01",
    "session_id": "ses_synth01",
    "kind": "corrective",
    "origin": "incident",
    "linked_incident_ref": "inc_synth_0019",
    "asset_area": "trail_and_access",
    "priority": "high",
    "title": "Substituir duas pranchas soltas na passarela do acesso principal",
    "description": "Ocorrencia registrada no deck de entrada; isolado trecho lateral ate reparo.",
    "execution_mode": "local_supplier",
    "supplier_ref": "sup_synth_mateiros_01",
    "scheduled_for": "2026-11-26",
    "requires_verification": true,
    "requires_closure_review": false,
    "source": "app_tablet"
  }
}
```

#### Exemplo 2 — Response `applied` para `maintenance.create`

```json
{
  "event_id": "1a2b3c4d-0102-4aaa-8bbb-cccccccccccc",
  "status": "applied",
  "server_timestamp": "2026-11-25T14:15:02Z",
  "entity": "maintenance_task",
  "entity_id": "mnt_synth_0042",
  "version": 1,
  "error": null
}
```

#### Exemplo 3 — Request `maintenance_plan.define` (plano preventivo)

```json
{
  "schema_version": "1.0.0",
  "command": "maintenance_plan.define",
  "idempotency_key": "1a2b3c4d-0103-4aaa-8bbb-cccccccccccc",
  "actor_id": "usr_synth_gerente_01",
  "device_id": "dev_synth_hub_01",
  "occurred_at": "2026-11-25T15:00:00Z",
  "payload": {
    "plan_ref": "mpl_synth_0007",
    "place_id": "plc_synth01",
    "asset_area": "water_and_sanitation",
    "title": "Limpeza e inspecao preventiva de fossa ecologica e caixa de gordura",
    "cadence_days": 30,
    "checklist_items": [
      "Verificar nivel e vedacao da tampa",
      "Limpar caixa retentora e registrar destino de residuo"
    ],
    "default_supplier_ref": "sup_synth_mateiros_02",
    "requires_verification": true,
    "anchor_date": "2026-12-01",
    "source": "hub"
  }
}
```

#### Exemplo 4 — Request `supplier.register` (fornecedor local sem PII pessoal)

```json
{
  "schema_version": "1.0.0",
  "command": "supplier.register",
  "idempotency_key": "1a2b3c4d-0104-4aaa-8bbb-cccccccccccc",
  "actor_id": "usr_synth_gerente_01",
  "device_id": "dev_synth_hub_01",
  "occurred_at": "2026-11-25T15:05:00Z",
  "payload": {
    "supplier_ref": "sup_synth_mateiros_01",
    "scope": "place",
    "place_id": "plc_synth01",
    "display_label": "Carpintaria e Manutencao Cerrado Vivo",
    "supplier_kind": "local_business",
    "locality_scope": "municipality_jalapao",
    "municipality_ibge": "1712702",
    "municipality_name": "Mateiros/TO",
    "service_areas": ["trail_and_access", "visitor_facility", "accessibility"],
    "source": "hub"
  }
}
```

#### Exemplo 5 — Response `rejected` por violação preventiva (`PREVENTIVE_CANNOT_START_IMMEDIATELY`)

```json
{
  "event_id": "00000000-0000-4000-8000-000000000000",
  "status": "rejected",
  "server_timestamp": "2026-11-25T15:10:00Z",
  "entity": "maintenance_task",
  "entity_id": "mnt_synth_0043",
  "version": 1,
  "error": {
    "code": "PREVENTIVE_CANNOT_START_IMMEDIATELY",
    "message": "Manutencao preventiva deve nascer em planned ou scheduled.",
    "details": {
      "kind": "preventive",
      "requested_initial_state": "in_progress"
    }
  }
}
```

---

## 6. Consultas de resultado e reconciliação offline (F3/F4)

Conformes à regra 2 de [`events/README.md`](./events/README.md) §1 e
[`monitoring-session.md`](./monitoring-session.md) §7:

| Consulta prevista | Uso | Escopo mínimo |
|---|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry em memória (F3) — retorna confirmação original | `actor_id + device_id` |
| `GET /v1/maintenance_tasks?task_ref={ref}` | Reconciliação pós-restart (F4) pela chave natural proposta pelo cliente | `operador` (`atr`), `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/maintenance_tasks?place_id={p}&state={s}&kind={k}` | Fila operacional de manutenções pendentes/vencidas do atrativo | Idem |
| `GET /v1/maintenance_plans?place_id={p}&state=active` | Cronograma preventivo vigente e `next_due_date` | Idem |
| `GET /v1/maintenance_plans?plan_ref={ref}` | Reconciliação F4 pela chave natural proposta pelo cliente, **sem filtro de `state`** (inclui `paused`/`retired`) | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/local_suppliers?place_id={p}&state=active` | Seletor de fornecedores locais válidos para `place_id` (inclui `scope="territory"`) | `operador` (`atr`, somente `display_label`/`supplier_ref`/`service_areas`), `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/local_suppliers?supplier_ref={ref}` | Reconciliação F4 pela chave natural proposta pelo cliente, **sem filtro de `state`** (inclui `inactive`/`retired`) | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |

---

## 7. Relação com indicadores do empreendimento e qualidade

As entidades deste contrato alimentam visões gerenciais (epic #8) **sem criar
score verde opaco**: toda métrica aponta diretamente eventos `applied` na janela
BRT (`server_timestamp`), respeitando `min_n` e `not_computable` no legado
([`enterprise-indicators.md`](./enterprise-indicators.md) §1,
[`data-quality.md`](./data-quality.md) §1.2):

| Indicador derivado sugerido | Fórmula sobre eventos canônicos | Unidade | Nota de governança |
|---|---|---|---|
| `mnt.preventive_share_pct` | $\frac{\text{count}(\text{maintenance.completed com } \text{kind}=\text{"preventive"})}{\text{count}(\text{maintenance.completed})} \times 100$ | `%` | Razão preventiva vs corretiva (saúde da manutenção do empreendimento) |
| `mnt.preventive_on_time_pct` | $\frac{\text{count}(\text{preventivas } \text{completed\_date\_brt} \le \text{scheduled\_for})}{\text{count}(\text{preventivas agendadas na janela})} \times 100$ | `%` | Mede aderência ao cronograma preventivo |
| `mnt.corrective_mttr_hours` | Média de $\frac{\text{completed\_at} - \text{created\_at}}{3600}$ sobre `corrective` concluídas (`server_timestamp`) | `horas` | Tempo médio de resolução de corretivas |
| `mnt.open_overdue_count` | Contagem de `maintenance_task` não terminal com `scheduled_for < hoje_brt` | `tarefas` | Alerta operacional de pendências vencidas |
| `mnt.local_supplier_share_pct` | $\frac{\text{count}(\text{tarefas concluídas com } \text{locality\_scope} \in \{\text{community\_immediate}, \text{municipality\_jalapao}\})}{\text{count}(\text{tarefas concluídas com } \text{execution\_mode} \neq \text{"internal\_staff"})} \times 100$ | `%` | Mede participação local (epic #8) sem PII do prestador |
| `mnt.incident_to_task_coverage_pct` | Parcela de `incident_event` (`category="operation"` ou dano estrutural) com `task_ref` vinculada | `%` | Cruza ocorrências (#119) com execução corretiva |

**Conexão com outros fluxos:**
- **`device-lifecycle.md` / `device-heartbeat.md`:** quando falha de tablet ou
  impressora gera ordem de reparo (`linked_device_ref`), o estado físico do
  dispositivo continua governado por `device.suspend`/`device.activate` (§7.3/§7.4
  de `device-lifecycle.md`), nunca por `maintenance.*`.
- **`closure-workflow` (#120) e `decision_log` (#119):** `requires_closure_review
  = true` gera item de atenção na fila humana do `gerente`/`coordenador`, mas
  a decisão de fechar/reabrir o atrativo pertence exclusivamente ao `decision_log`.

---

## 8. Autorização, classes de dados e projeções (`ACCESS_MATRIX.md`)

### 8.1 Autorização por papel (`ACCESS_MATRIX.md` §1, §3)

| Papel | `maintenance.create/schedule/start/complete` | `maintenance.verify/cancel/correct` | `maintenance_plan.*` | `supplier.*` | Leitura operacional |
|---|---|---|---|---|---|
| `operador` | `atr` — abre corretiva/ocorrência e executa tarefa de turno atribuída ao `atr` | — | `R(atr)` apenas | `R(atr)` lista reduzida | `atr` (sem `declared_cost_cents` gerencial consolidado) |
| `gerente` | `emp` (seus `place_id`s) | `emp` (não auto-verifica `critical` se houver outro verificador) | `C,U(emp)` | `C,U(emp)` quando `scope="place"` | `emp` completo |
| `coordenador` | `ter` | `ter` | `ter` | `ter` (inclui `scope="territory"`) | `ter` completo |
| `pesquisador` | — | — | — | — | Apenas visão `pesquisa` minimizada (§8.2) |
| `admin` | `ter` | `ter` | `ter` | `ter` | `ter` + auditoria |
| `agencia_guia`, `display_tv`, `turista` | — | — | — | — | **Nenhum acesso** a ocorrências/manutenção/fornecedores (**N3, N6, N7**) |

> **Dependência de governança — não é autorização vigente:** as células de
> escrita territorial do `coordenador` acima são uma **proposta de extensão**
> da matriz para o novo domínio de manutenção, registrada para decisão na
> [#170](https://github.com/rafaloct/jalapao-monitor-v2/issues/170). Enquanto a
> matriz aprovada não for emendada — ou esta tabela não for restringida — a
> autoridade efetiva permanece a de `ACCESS_MATRIX.md` §3 (`coordenador` com
> `R(ter)` na API de comandos). Nenhuma implementação pode tratar esta linha
> PROPOSED como concessão operacional antes dessa decisão versionada.

Nota sobre projeção pública (`display_tv`, `turista`):
- O turista e a TV pública **nunca** recebem ordens de manutenção, custos ou
  nomes de fornecedores (`ACCESS_MATRIX.md` N3/N6).
- Quando uma ocorrência ou manutenção gerar restrição de uso de trilha/atrativo,
  a exposição pública ocorre apenas via aviso verificado em
  [`public-place-content.md`](./public-place-content.md) (`place_notice` com
  `verification_status="verified"`) ou via estado do futuro `closure-workflow`
  (#120) respaldado por `decision_log`.

### 8.2 Minimização para `pesquisa` (`data-dictionary.md`)

| Campo / Entidade | Classe na matriz | Regra em `pesquisa` |
|---|---|---|
| `kind`, `origin`, `asset_area`, `priority`, `state`, `outcome`, timestamps agregados/duração | `operacional` → `pesquisa` | `manter` / `agregar` por `place_id` × período |
| `supplier_kind`, `locality_scope`, `municipality_ibge` | `operacional` → `pesquisa` | `manter` / `agregar` (estudo de encadeamento produtivo local sem identificar prestador) |
| `supplier_ref`, `task_ref`, `plan_ref`, `linked_incident_ref` | `operacional` | `pseudonimizar` ou `suprimir` |
| `title`, `description`, `completion_notes`, `cancel_reason`, `display_label`, `notes` | `pii`-adjacente | `suprimir` (regra M3 de `data-dictionary.md` §7.1) |
| `actor_id`, `device_id`, `verified_by`, `declared_cost_cents` | `operacional` | `suprimir` (custo individual de empreendimento não é público em `pesquisa` sem agregação/consentimento) |

---

## 9. Relação com o baseline legado, adendo à taxonomia e fora de escopo

### 9.1 Baseline legado (`PocketBase` + `Hive`)

- O PocketBase atual (`visits`, `place_visits`, `reservations`,
  `normative_capacities`, `manual_adjustment_events`) **não possui**
  coleções de ocorrências, manutenção ou fornecedores locais.
- Em `input_mode=legacy`, todas as métricas derivadas deste contrato retornam
  `status = "not_computable"` (nunca zero silencioso).
- Nenhuma collection PocketBase nem código Dart/Next.js é alterado por esta
  especificação.

### 9.2 Adendo à taxonomia (`events/README.md`)

`events/README.md` (#97) registrou `incident_event` (§2.6, epic #9) para
ocorrências/incidentes, sem entidades próprias para o ciclo de manutenção e
fornecedores locais do epic #8. Seguindo o mesmo expediente de adendo adotado em
[`receipt.md`](./receipt.md) §10, [`daily-close.md`](./daily-close.md) D5 e
[`environmental-indicators.md`](./environmental-indicators.md) §11, este
contrato registra as entidades derivadas `maintenance_plan`
(`maintenance_plan.defined/paused/resumed/retired/corrected`),
`maintenance_task`
(`maintenance.created/scheduled/started/completed/verified/cancelled/corrected`)
e `local_supplier` (`supplier.registered/updated/retired/corrected`) sob o
envelope aprovado em `command-envelope.schema.json`, ficando a consolidação na
tabela principal de `events/README.md` para a revisão das #118/#119.

### 9.3 Fora de escopo

- Implementação de API v1 (`/v1/commands`, views ou tabelas PostgreSQL —
  depende do scaffold #116), UI no app Flutter ou telas no `hub/`.
- Contrato completo de `incident_event` e `decision_log` (tarefa 9.2 — #119) e
  workflow de fechamento/recuperação de atrativo (tarefa 9.3 — #120).
- ERP generalista: controle de estoque/peças, folha de pagamento, compras/NF-e,
  integração bancária ou contábil.
- Alteração de collections PocketBase legadas, dados reais de campo ou hardware.
- Cartografia/DRP — domínio separado (`AGENTS.md`).

### 9.4 Plano de validação (aceite #118)

1. **Cobertura do aceite:**
   - Tipos de ocorrência (`occurrence_type` mapeado a `incident_event.category`)
     e tipos de manutenção (`preventive` × `corrective`, `origin`, `asset_area`,
     `priority`) definidos no §2.
   - Ciclo completo preventiva/corretiva (máquinas de estado §4, diferença de
     início/reagendamento/verificação/recorrência) e fornecedores locais
     (`local_supplier` §2.3/§3.3 com minimização LGPD) definidos.
   - Eventos canônicos derivados da taxonomia mapeados campo a campo com
     envelope e comandos no §5 e adendo no §9.2.
2. **Validação sintática dos exemplos:** todos os JSONs do §5.4 validam contra
   `docs/contracts/schema/command-envelope.schema.json` (Draft 2020-12).
3. **Revisão documental:** links locais verificados no checkout; zero alteração
   funcional; alteração estritamente dentro de
   `docs/contracts/maintenance-events.md`.
