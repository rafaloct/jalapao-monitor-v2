# Contrato canônico — `incident_event` e `decision_log`

- **Status:** `PROPOSED` — recorte do epic
  [#9](https://github.com/rafaloct/jalapao-monitor-v2/issues/9) (tarefa 9.2 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#119](https://github.com/rafaloct/jalapao-monitor-v2/issues/119).
- **Escopo:** as entidades **`incident`** (ocorrência/incidente operacional,
  ambiental ou de segurança — família `incident_event` da taxonomia) e
  **`decision_log`** (decisão humana registrada e auditável), os comandos
  `incident.report`, `incident.acknowledge`, `incident.close`,
  `incident.correct` e `decision.record`, `decision.supersede`,
  `decision.correct`, a cadeia completa de governança **quem informa → quem
  verifica → quem decide → quem visualiza**, justificativa, vigência,
  consultas F3/F4, projeções por audiência e a **salvaguarda anti-automação**.
  Cobre **monitoramento turístico** apenas — cartografia/DRP é domínio
  separado (`AGENTS.md`).
- **Depende de:** taxonomia canônica de eventos
  [`events/README.md`](./events/README.md) (#97 — `DEPENDS_ON` declarado na
  #119), envelope aprovado em [`monitoring-session.md`](./monitoring-session.md)
  (#23, concluída), schema executável
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json),
  matriz de acesso aprovada
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13) e
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md). Integra-se ainda a
  [`environmental-indicators.md`](./environmental-indicators.md) (#94),
  [`maintenance-events.md`](./maintenance-events.md) (#118),
  [`public-place-content.md`](./public-place-content.md) (#90),
  [`data-quality.md`](./data-quality.md) (#99) e
  [`data-dictionary.md`](./data-dictionary.md) (#100). Nenhuma API implementada
  — este documento é especificação.
- **Exemplos:** [`examples/`](./examples/) `incident-decision-*.json` —
  identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

---

## 1. Governança e rastreabilidade completa ator → decisão

O epic #9 exige que toda ocorrência e decisão de governança territorial deixe
explícito **quem informa**, **quem verifica**, **quem decide** e **quem pode
visualizar**, além da **justificativa** e da **data/vigência** — sem jamais
transformar o sistema em autoridade ecológica ou operacional automática.

### 1.1 Os quatro eixos de responsabilidade

| Eixo | Em `incident` (`incident_event`) | Em `decision_log` | Garantia estrutural |
|---|---|---|---|
| **Quem informa** | `reported_by` (servidor = `actor_id` do `incident.report`) + `informer_role` + `informed_by` opcional quando o relato nasce de terceiro (ex.: guia, comunidade) | `informed_by` (`string[]` obrigatório: atores ou papéis informantes) + `supporting_refs` (`inc_*`, `obs_*`, `mnt_*`, `lim_*`) | Nenhuma decisão nasce sem origem declarada; fatos antecedentes ficam encadeados por refs opacas |
| **Quem verifica** | `acknowledged_by` + `verified_by` + `verification_status` (`unverified \| verified`) | `verified_by` (obrigatório em `temporary_closure`, `reopening`, `limit_change` e `incident_resolution` de severidade `high\|critical`) | Separa relato bruto de fato conferido; incidentes `high\|critical` não encerram sem verificação |
| **Quem decide** | `closed_by` (quem encerra a tratativa do incidente, distinto de decisão territorial) | `decided_by` (servidor = `actor_id` do `decision.record`) + `decided_by_role` + `rationale` obrigatório | `decided_by` vem da credencial autenticada do envelope (não forjável no payload); `source="sensor"` é rejeitado |
| **Quem visualiza** | `visibility` (`operacional \| coordenacao \| pesquisa \| publico`) com supressão estrita de texto livre na projeção pública | `visibility` (`operacional \| coordenacao \| pesquisa \| publico`) — projeção pública recebe apenas `kind`, vigência e `public_summary` verificado (§7.2) | Nenhum texto livre bruto (`description`, `rationale`) nem `actor_id` vaza para TV/turista/pesquisa |

### 1.2 Cadeia verificável fato → verificação → decisão → efeito

```text
  [Campo / Indicador / Ocorrência]
    environmental_observation (obs_*)     incident (inc_*)
    (9.1: instrument + value_kind)        (incident.report: reported_by + informer_role)
                 │                                      │
                 ▼                                      ▼
    observation.correct(verified)         incident.acknowledge / incident.correct(verified)
    (verified_by)                         (acknowledged_by / verified_by)
                 │                                      │
                 └──────────────────┬───────────────────┘
                                    │ subsidia (NUNCA automatiza)
                                    ▼
                         decision.record (dec_*)
                    informed_by + verified_by + supporting_refs
                    decided_by (= actor_id) + rationale + vigência
                                    │
             ┌──────────────────────┼──────────────────────┐
             ▼                      ▼                      ▼
     operational_limit        closure-workflow       public-place-content
     (limit.define com        (#120: estado do       (status=closed /
      decision_ref, §5)        atrativo, futuro)      notices verificados)
```

### 1.3 Princípios inegociáveis e fronteiras

1. **Salvaguarda anti-automação (epic #9, `AGENTS.md`, `environmental-indicators.md` §10):**
   - Nenhum `incident_event`, `environmental_observation` ou `maintenance_task`
     cria `decision_log` automaticamente, altera `operational_limit` ou muda
     `places.status`.
   - `incident.requires_decision = true` e `maintenance_task.requires_closure_review = true`
     são **sinalizadores na fila de atenção humana** — nunca gatilhos de
     fechamento ou alteração de limite.
   - `decision.record` e `decision.supersede` com `payload.source = "sensor"` ou
     papel não humano (`display_tv`, `turista`) são rejeitados com
     **`AUTO_DECISION_FORBIDDEN` (422)** / **`FORBIDDEN_ROLE` (403)**.
   - **"Capacidade ambiental" / "capacidade de carga"** nunca aparecem como
     campo ou decisão automática; mudança de teto administrativo usa
     exclusivamente `decision_log(kind="limit_change")` vinculada por
     `operational_limit.decision_ref`.
2. **Série imutável e eventos compensatórios:** nenhum incidente ou decisão é
   apagado (`DELETE`) nem editado no lugar. Retificações usam `incident.correct`
   (`incident.corrected`) e `decision.correct` (`decision.corrected`) com
   `supersedes_event_id` e `reason` obrigatório (regra 1 de `events/README.md` §1).
   Substituição ou revogação de mérito de uma decisão usa `decision.record`
   (com `supersedes_decision_ref`) ou `decision.supersede` (`decision.superseded`).
3. **Tempo civil em `America/Sao_Paulo`, verdade temporal em UTC:** todos os
   timestamps de evento e vigência (`occurred_at`, `server_timestamp`,
   `effective_from`, `effective_until`) trafegam em RFC 3339 UTC; agregações por
   dia civil, métricas de SLA/MTTR e janelas operacionais convertem para
   `America/Sao_Paulo` (BRT = UTC-3 o ano todo — [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)).
4. **Minimização LGPD (`pii`-adjacente):** `description`, `resolution_notes`,
   `rationale`, `supersede_reason` e `reason` de correção são campos livres
   classificados como **`pii`-adjacentes** (`ACCESS_MATRIX.md` §2,
   `data-dictionary.md` §7.1). É proibido registrar CPF, telefone pessoal,
   e-mail, placa de veículo ou nome de turista nesses campos; leituras de
   `pesquisa` e `publico` nunca recebem esses textos brutos.

---

## 2. Entidade `incident` (`incident_event`, `entity_id` = `incident_ref`)

Recurso criado por `incident.report`; `entity` do envelope de resposta =
`"incident"` (consistente com `maintenance-events.md` §5.1); família na
taxonomia = `incident_event` (`events/README.md` §2.6). Classe de dados:
**`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `incident_ref` | string (`inc_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global para reconciliação F4 offline-first (`maintenance-events.md` §3.2 usa `inc_*`); nunca reutilizada |
| `place_id` | string | sim | Atrativo onde ocorreu o incidente (`places.id` ou escopo de acesso do atrativo) |
| `session_id` | string \| null | não | Sessão `monitoring_session` aberta quando registrado no tablet em turno (vínculo de completude, taxonomia §4); `null` quando registrado pelo Hub/coordenação fora de sessão |
| `category` | enum | sim | `safety` \| `environment` \| `operation` \| `security` (enum fixado na taxonomia §2.6) |
| `occurrence_type` | enum \| null | não | Classificação padronizada de ocorrência do empreendimento (`maintenance-events.md` §2.1: `trail_damage`, `boardwalk_deck_wear`, `signage_damage`, `sanitation_water_system`, `waste_facility_issue`, `accessibility_barrier`, `energy_comms_outage`, `field_equipment_fault`, `conservation_damage`, `visitor_safety_incident`, `access_security_event`). Quando informado, deve ser compatível com `category` |
| `severity` | enum | sim | `low` \| `medium` \| `high` \| `critical` (taxonomia §2.6) |
| `description` | string | sim | Relato objetivo do ocorrido (1–1000 chars) — **`pii`-adjacente** (proibido nome de turista, CPF, telefone) |
| `state` | enum | sim (servidor) | `reported` \| `acknowledged` \| `closed` — §4.1 |
| `reported_by` | string | sim (servidor) | `actor_id` autenticado do `incident.report` (quem registrou no sistema) |
| `informer_role` | enum | sim | Papel funcional de quem informou o fato: `operador` \| `gerente` \| `coordenador` \| `pesquisador` \| `agencia_guia` \| `comunidade` \| `externo` |
| `informed_by` | string \| null | não | Referência opaca do informante originário quando distinto de `reported_by` (ex.: `"ass_ascofagaita"`, `"guia_ref_04"`, `"naturatins_oficio_12"`). Nunca PII de turista |
| `acknowledged_by` | string \| null | (servidor) | `actor_id` que acusou ciência em `incident.acknowledge` |
| `verification_status` | enum | sim (servidor) | `unverified` \| `verified` — nasce `unverified` (exceto quando o próprio `coordenador` registra e marca `verified` na origem apenas para ocorrências não-`critical` sem outro verificador — ver §5.2) |
| `verified_by` | string \| null | condicional (servidor) | `actor_id` que verificou o incidente (`incident.acknowledge` com `verify=true` ou `incident.correct`). Obrigatório antes de `closed` quando `severity ∈ {high, critical}` |
| `closed_by` | string \| null | (servidor) | `actor_id` que encerrou em `incident.close` |
| `resolution_kind` | enum \| null | quando `closed` | `resolved_in_field` \| `maintenance_completed` \| `decision_recorded` \| `mitigated` \| `false_alarm` \| `duplicate_report` |
| `resolution_notes` | string \| null | não | Síntese técnica do encerramento — **`pii`-adjacente** |
| `linked_task_ref` | string \| null | não | Referência opaca `mnt_*` a `maintenance_task` corretiva aberta a partir do incidente (`maintenance-events.md`) |
| `linked_decision_ref` | string \| null | não | Referência opaca `dec_*` ao `decision_log` quando o incidente gerou ou foi encerrado por decisão formal |
| `evidence_refs` | array\<string\> | não | Referências opacas a laudos, atas ou registros externos (máx. 10 itens). **Proibida mídia inline/foto/biometria** (protocolo 10.1 pendente) |
| `requires_decision` | boolean | sim | Sinaliza que o incidente demanda avaliação humana de `decision_log` (ex.: fechamento temporário ou ajuste de limite); **nunca** gera decisão automática |
| `visibility` | set de enum | sim | Subconjunto não vazio de `operacional`, `coordenacao`, `pesquisa`, `publico`. Default `["operacional", "coordenacao"]`. Presença de `publico` **não** expõe `description` bruta (§7.2) |
| `reported_at` / `acknowledged_at` / `verified_at` / `closed_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` das respectivas transições |
| `source` | enum | sim | `payload.source` do envelope (`app_tablet` \| `hub` \| `api` \| `import`) — `sensor` e `public_token` não emitem `incident_event` |

**Imutáveis após criação:** `incident_ref`, `place_id`, `session_id`,
`reported_by`, `reported_at`. Alteração de categoria, severidade, descrição,
vínculos ou verificação usa `incident.correct` (§5.4).

---

## 3. Entidade `decision_log` (`entity_id` = `decision_ref`)

Recurso criado por `decision.record`; `entity` do envelope de resposta =
`"decision_log"` (taxonomia §2.10). Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `decision_ref` | string (`dec_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural global para reconciliação F4 (`environmental-indicators.md` §6.5 já referencia `dec_*`) |
| `scope` | enum | sim | `place` (decisão restrita a um atrativo) \| `territory` (decisão territorial transversal) |
| `place_id` | string \| null | condicional | Obrigatório quando `scope="place"`; `null` quando `scope="territory"` — divergência rejeita `DECISION_SCOPE_MISMATCH` (422) |
| `kind` | enum | sim | `temporary_closure` \| `reopening` \| `limit_change` \| `policy` \| `incident_resolution` (enum da taxonomia §2.10) |
| `rationale` | string | sim | Justificativa explícita da decisão humana (10–2000 chars) — **`pii`-adjacente** (nunca exposta bruta ao público/pesquisa) |
| `public_summary` | string \| null | condicional | Resumo curto e já revisado para exibição pública (`≤ 240` chars, ex.: `"Fechamento preventivo por risco de alagamento na trilha"`). Obrigatório se `"publico" ∈ visibility` para `temporary_closure`/`reopening`/`policy`; alimenta `public-place-content.md` `reason_text` somente após verificação (§7.2) |
| `decided_by` | string | sim (servidor) | `actor_id` autenticado do `decision.record` — **quem decide** |
| `decided_by_role` | enum | sim (servidor) | Papel autenticado do decisor na matriz (`gerente` \| `coordenador` \| `admin`) |
| `informed_by` | array\<string\> | sim | Lista não vazia de refs opacas de atores/instâncias **que informaram** (`act_*`, `usr_*`, `"ass_ascofagaita"`, `"naturatins"`). Quando o próprio decisor constatou em campo, registra `[actor_id]` explicitamente |
| `verified_by` | string \| null | condicional | `actor_id` ou instância verificadora (**quem verifica**). Obrigatório em `temporary_closure`, `reopening`, `limit_change` e `incident_resolution` ligada a incidente `high\|critical` (quando `coordenador` for a instância máxima e único agente disponível, pode coincidir com `decided_by`, exceto se houver regra de dupla conferência configurada) |
| `supporting_refs` | array\<string\> | não | Referências opacas que subsidiaram a decisão: `inc_*` (`incident`), `obs_*` (`environmental_observation`), `mnt_*` (`maintenance_task`), `lim_*` (`operational_limit`) |
| `basis_ref` | string \| null | condicional | Referência a instrumento formal/comunitário (nº de portaria, ata de reunião, TCLE/registro CLPI, laudo externo). Obrigatório quando `kind="policy"` com efeito normativo ou `limit_change` baseado em instrumento legal |
| `effective_from` | RFC 3339 UTC | sim | Início da vigência da decisão |
| `effective_until` | RFC 3339 UTC \| null | não | Fim previsto da vigência; `null` = vigente até `decision.supersede` ou novo `decision.record` substitutivo. Deve ser `> effective_from` |
| `supersedes_decision_ref` | string \| null | não | `decision_ref` anterior que esta decisão substitui atomicamente (ex.: `reopening` substituindo `temporary_closure`, ou novo `limit_change`) |
| `superseded_by_decision_ref` | string \| null | (servidor) | Preenchido no registro substituído quando sofre `decision.supersede` ou substituição por `decision.record` |
| `supersede_reason` | string \| null | (servidor) | Justificativa do encerramento/substituição quando `state="superseded"` — **`pii`-adjacente** |
| `visibility` | set de enum | sim | **Quem visualiza** — subconjunto não vazio de `operacional`, `coordenacao`, `pesquisa`, `publico`. Default `["operacional", "coordenacao"]` |
| `state` | enum | sim (servidor) | `active` \| `superseded` \| `expired` — §4.2 |
| `recorded_at` / `superseded_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` da gravação e da eventual substituição |
| `source` | enum | sim | `hub` \| `api` \| `app_tablet` \| `import` — `sensor` e `public_token` são proibidos (`AUTO_DECISION_FORBIDDEN` 422) |

**Imutáveis após criação:** `decision_ref`, `scope`, `place_id`, `kind`,
`decided_by`, `decided_by_role`, `recorded_at`. O mérito da decisão
(`rationale`, `effective_from`) **não** é editável via `decision.correct` —
mudança de decisão exige novo `decision.record` com `supersedes_decision_ref`
(§5.7).

---

## 4. Máquinas de estado

### 4.1 `incident`

```text
  incident.report
         │
         ▼
     reported ── incident.acknowledge ──▶ acknowledged
         │                                     │
         │   (somente severity ∈ {low, medium} │ incident.close
         │    e resolution_kind ∈              │ (high/critical exige
         │    {false_alarm, duplicate_report}) │  verification_status=verified)
         └──────────────────┬──────────────────┘
                            ▼
                         closed (terminal)
```

Regras de transição:
1. **`reported → acknowledged`:** registra `acknowledged_by = actor_id` e
   `acknowledged_at = server_timestamp`. O comando `incident.acknowledge` aceita
   `verify = true` para também promover `verification_status = "verified"`
   (`verified_by = actor_id`, `verified_at = server_timestamp`) quando o ator
   tiver papel verificador (§7.1).
2. **Dupla conferência em `severity = "critical"`:** se o incidente for
   `critical`, a verificação (`verified_by`) deve preferencialmente partir de
   `actor_id ≠ reported_by` (`gerente` ou `coordenador` distinto do operador que
   reportou). Se `coordenador` for o próprio autor do `incident.report`, exige-se
   confirmação explícita `self_verified_critical = true` no log de auditoria ou
   verificação por `admin`/`coordenador` segundo; tentativa por `operador` de
   auto-verificar incidente `critical` rejeita **`FORBIDDEN_VERIFICATION` (403)**.
3. **`acknowledged → closed`:** exige `resolution_kind`. Quando
   `severity ∈ {high, critical}`, exige `verification_status == "verified"`
   (rejeita **`INCIDENT_VERIFICATION_REQUIRED` (409)** caso contrário). Quando
   `resolution_kind == "decision_recorded"`, exige `linked_decision_ref` válido;
   quando `resolution_kind == "maintenance_completed"`, recomenda-se (ou exige-se
   se havia tarefa vinculada) `linked_task_ref`.
4. **`reported → closed` (atalho restrito):** permitido **apenas** para
   `gerente` (no `emp`) ou `coordenador`/`admin` quando `severity ∈ {low, medium}`
   e `resolution_kind ∈ {false_alarm, duplicate_report}`. Qualquer outro caso
   rejeita **`INCIDENT_ACK_REQUIRED` (409)**.
5. **`closed` é terminal:** não aceita `acknowledge` nem novo `close`
   (`INCIDENT_ALREADY_CLOSED`, 409). Retificações usam `incident.correct`.

### 4.2 `decision_log`

```text
  decision.record (sem supersedes)      decision.supersede ou novo decision.record
         │                              com supersedes_decision_ref
         ▼                              ┌──────────────────────────────────┐
       active ──────────────────────────┴──────────────────────────────────┴──▶ superseded (terminal)
         │
         │ effective_until atingido (detectado na projeção vigente)
         ▼
       expired (terminal — emite decision.expired)
```

Regras de transição:
1. **`decision.record` com `supersedes_decision_ref`:** o alvo deve estar
   `active` e pertencer a escopo compatível (`place_id` igual, ou `scope="territory"`
   substituindo decisão territorial). Na aplicação atômica, o registro antigo
   passa a `superseded` (`superseded_by_decision_ref = novo.decision_ref`,
   `superseded_at = server_timestamp`, evento `decision.superseded` emitido para
   o alvo) e o novo nasce `active` (evento `decision.recorded`). Se o alvo já
   estiver `superseded` ou `expired`, rejeita **`SUPERSEDE_TARGET_NOT_ACTIVE` (409)**.
2. **`decision.supersede` sem substituição imediata:** encerra a vigência de uma
   decisão `active` (ex.: revogação de regra temporária antes de `effective_until`)
   mediante `reason` obrigatório (`supersede_reason`), movendo para `superseded`.
3. **`expired` (transição temporal):** quando `effective_until != null` e
   `now_utc >= effective_until`, a decisão deixa de figurar nas projeções
   vigentes e o servidor registra `decision.expired` na detecção — mantendo o
   histórico completo (mesmo mecanismo de `operational_limit.expired` em
   [`environmental-indicators.md`](./environmental-indicators.md) §5.1).

---

## 5. Comandos e eventos (`POST /v1/commands`)

Todos os comandos obedecem ao envelope único de
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
(`schema_version`, `command` no padrão `^[a-z_]+\.[a-z_]+$`, `idempotency_key`,
`actor_id`, `device_id`, `occurred_at`, `payload`).

### 5.1 Mapa comando → evento aplicado → entidade

| Comando | Evento aplicado | Entidade (`entity`) | Efeito principal |
|---|---|---|---|
| `incident.report` | `incident.reported` | `incident` | Registra novo incidente em `reported` |
| `incident.acknowledge` | `incident.acknowledged` | `incident` | Registra ciência (`acknowledged`) e verificação opcional |
| `incident.close` | `incident.closed` | `incident` | Encerra incidente (`closed`) com `resolution_kind` e vínculos |
| `incident.correct` | `incident.corrected` | `incident` | Evento compensatório (`supersedes_event_id` + `reason`) ou verificação |
| `decision.record` | `decision.recorded` (+ `decision.superseded` no alvo se houver substituição) | `decision_log` | Grava decisão humana (`active`) com trilha completa |
| `decision.supersede` | `decision.superseded` | `decision_log` | Encerra vigência de decisão `active` com justificativa |
| `decision.correct` | `decision.corrected` | `decision_log` | Retifica metadados não-substantivos (`basis_ref`, `visibility`, etc.) |
| _(temporal no servidor)_ | `decision.expired` | `decision_log` | Registra expiração ao atingir `effective_until` |

### 5.2 `incident.report` — registrar ocorrência/incidente

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` ativo (ou em manutenção/fechado — incidentes também ocorrem durante interdição) e autorizado ao ator (`ACCESS_MATRIX.md`); se `session_id != null`, sessão `open` compatível com `device_id` e `place_id`; `incident_ref` inédito; `source ∈ {app_tablet, hub, api, import}` |
| Chave natural | `incident_ref` (`inc_*`) — colisão com `idempotency_key` distinta rejeita `INCIDENT_REF_ALREADY_EXISTS` (409) com `entity_id` |
| Transição | Cria `incident(state="reported", verification_status="unverified", reported_by=actor_id, reported_at=server_timestamp)`; emite `incident.reported`. Se `occurrence_type` informado, valida compatibilidade com `category` |
| Idempotência | Mesma `idempotency_key` por `actor_id + device_id` → `duplicate` com a confirmação original |
| Conflitos | `INCIDENT_REF_ALREADY_EXISTS` (409); `FORBIDDEN_PLACE` (403); `SESSION_NOT_OPEN` (409); `OCCURRENCE_CATEGORY_MISMATCH` (422); `INVALID_SOURCE` (422) |

### 5.3 `incident.acknowledge` — acusar ciência e (opcionalmente) verificar

| Aspecto | Regra |
|---|---|
| Payload mínimo | `incident_ref`, `verify` (boolean, default `false`), `acknowledgement_notes` (opcional, `pii`-adjacente), `source` |
| Pré-condição | `incident_ref` existe em `state="reported"` no escopo do ator (`atr` para `operador` apenas se leitura/ciência operacional permitida, `emp` para `gerente`, `ter` para `coordenador`/`admin`); se `verify=true`, ator deve ter papel verificador (§7.1) e respeitar regra `critical` (§4.1) |
| Transição | `reported → acknowledged`, `acknowledged_by=actor_id`, `acknowledged_at=server_timestamp`; se `verify=true`, também `verification_status="verified"`, `verified_by=actor_id`, `verified_at=server_timestamp`; emite `incident.acknowledged` |
| Conflitos | `INCIDENT_NOT_FOUND` (404); `INCIDENT_INVALID_STATE` (409); `FORBIDDEN_VERIFICATION` (403); `FORBIDDEN_PLACE` (403) |

### 5.4 `incident.close` — encerrar incidente

| Aspecto | Regra |
|---|---|
| Payload mínimo | `incident_ref`, `resolution_kind`, `resolution_notes` (opcional), `linked_task_ref` (opcional), `linked_decision_ref` (opcional), `source` |
| Pré-condição | `incident_ref` em `acknowledged` (ou `reported` apenas no atalho restrito do §4.1); ator autorizado (`gerente` no `emp`, `coordenador`/`admin` no `ter`); se `severity ∈ {high, critical}`, `verification_status == "verified"` (ou ator verificador inclui `verify_on_close=true` quando não houver conflito de auto-verificação `critical`); se `linked_task_ref` informado, `maintenance_task` existe no mesmo `place_id`; se `resolution_kind="maintenance_completed"`, `linked_task_ref` é obrigatório e a tarefa vinculada está `completed` (verificada quando `requires_verification=true`); se `linked_decision_ref` informado, `decision_log` existe em escopo compatível |
| Transição | `→ closed`, `closed_by=actor_id`, `closed_at=server_timestamp`; emite `incident.closed` |
| Conflitos | `INCIDENT_NOT_FOUND` (404); `INCIDENT_ALREADY_CLOSED` (409); `INCIDENT_ACK_REQUIRED` (409); `INCIDENT_VERIFICATION_REQUIRED` (409); `LINKED_TASK_NOT_FOUND` (404); `LINKED_TASK_NOT_COMPLETED` (409); `LINKED_DECISION_NOT_FOUND` (404); `FORBIDDEN_ROLE` (403) |

### 5.5 `incident.correct` — correção auditável e verificação posterior

Segue o padrão `session.correct` (`monitoring-session.md` §6) e
`observation.correct` (`environmental-indicators.md` §6.4):

| Aspecto | Regra |
|---|---|
| Payload mínimo | `supersedes_event_id`, `field`, `value`, `reason` (obrigatório), `verify` (boolean opcional, default `false`) |
| Corrigíveis | `category`, `occurrence_type`, `severity`, `description`, `informed_by`, `informer_role`, `linked_task_ref`, `linked_decision_ref`, `evidence_refs`, `requires_decision`, `visibility`, `resolution_notes`, `verification_status` (para `"verified"` — anexa `verified_by=actor_id`, `verified_at=server_timestamp`) |
| Não corrigíveis | `incident_ref`, `place_id`, `session_id`, `reported_by`, `reported_at`, `closed_by`, `closed_at` — erro de local exige encerrar como `false_alarm`/`duplicate_report` e abrir novo `incident.report` |
| Papel | `coordenador`, `admin` ou `gerente` no próprio `emp` (apenas `coordenador`/`admin` podem alterar `visibility` para incluir `publico` ou corrigir após `closed`) |
| Verificação em correção | Qualquer correção que resulte em `verification_status="verified"` exige `verify=true` e ator verificador autorizado. Em particular, correção de `severity` para `high`/`critical` em incidente já `closed` rejeita `INCIDENT_VERIFICATION_REQUIRED` (409) quando não cumpre essa verificação atômica; o evento compensatório válido grava `verification_status="verified"`, `verified_by` e `verified_at` na mesma aplicação. O atalho não dispensa a regra de conflito de auto-verificação de `critical` (§4.1) |

### 5.6 `decision.record` — registrar decisão humana

| Aspecto | Regra |
|---|---|
| Pré-condição | Ator com papel decisor compatível com `scope` e `kind` (§7.1); `source ≠ "sensor"` e `source ≠ "public_token"`; `decision_ref` inédito; `rationale` não vazio (`≥ 10` chars); `informed_by` não vazio; se `kind ∈ {temporary_closure, reopening, limit_change}` ou incidente vinculado `high\|critical`, `verified_by` preenchido; se `supersedes_decision_ref != null`, alvo está `active` em escopo compatível **e o novo `effective_from` já está vigente (`<= server_timestamp`)** — substituição atômica futura rejeita `SUPERSEDE_FUTURE_EFFECTIVE_FORBIDDEN` (422); para vigência futura, o substituto nasce sem `supersedes_decision_ref` e a substituição é executada por `decision.supersede` quando a data chegar; se `"publico" ∈ visibility` em `temporary_closure`/`reopening`/`policy`, `public_summary` preenchido |
| Chave natural | `decision_ref` (`dec_*`) — colisão com `idempotency_key` distinta rejeita `DECISION_REF_ALREADY_EXISTS` (409) |
| Transição | Cria `decision_log(state="active", decided_by=actor_id, decided_by_role=<role>, recorded_at=server_timestamp)`; emite `decision.recorded` (e `decision.superseded` no alvo quando `supersedes_decision_ref != null`). **Não** altera automaticamente `places.status` nem `operational_limit`: os domínios consumidores (`limit.define`, futuro `#120`) referenciam `decision_ref` explicitamente |
| Idempotência | Mesma `idempotency_key` por `actor_id + device_id` → `duplicate` com a confirmação original |
| Conflitos | `DECISION_REF_ALREADY_EXISTS` (409); `AUTO_DECISION_FORBIDDEN` (422); `FORBIDDEN_ROLE` (403); `FORBIDDEN_PLACE` (403); `DECISION_SCOPE_MISMATCH` (422); `DECISION_MISSING_RATIONALE` (422); `DECISION_MISSING_INFORMER` (422); `DECISION_MISSING_VERIFICATION` (422); `DECISION_INVALID_VALIDITY` (422 quando `effective_until <= effective_from`); `SUPERSEDE_TARGET_NOT_ACTIVE` (409); `SUPERSEDE_FUTURE_EFFECTIVE_FORBIDDEN` (422) |

### 5.7 `decision.supersede` e `decision.correct`

- **`decision.supersede`:** encerra decisão `active` antes de `effective_until`
  (ou sem prazo) mediante `decision_ref`, `reason` obrigatório (`pii`-adjacente)
  e `superseded_by_decision_ref` opcional. Exige papel decisor no escopo da
  decisão (§7.1). Transiciona `active → superseded`, grava `superseded_at =
  server_timestamp` e emite `decision.superseded`.
- **`decision.correct`:** evento compensatório `decision.corrected` com
  `supersedes_event_id` e `reason` obrigatório.
  - **Corrigíveis:** `basis_ref`, `supporting_refs`, `effective_until` (apenas
    ajuste clerical se ainda `active` e `> effective_from`), `public_summary`,
    `visibility`.
  - **Não corrigíveis:** `decision_ref`, `scope`, `place_id`, `kind`,
    `rationale`, `informed_by`, `verified_by`, `decided_by`, `effective_from` —
    qualquer alteração de mérito, motivação ou autoridade exige **nova decisão**
    (`decision.record` com `supersedes_decision_ref`), preservando a decisão
    original intacta na trilha.
  - **Invariante pública reaplicada:** ao corrigir `public_summary` ou
    `visibility`, o resultado final continua obrigatoriamente com
    `public_summary` não vazio quando `kind ∈ {temporary_closure, reopening, policy}`
    e `"publico" ∈ visibility`; resultado vazio rejeita
    `DECISION_MISSING_PUBLIC_SUMMARY` (422).

---

## 6. Consultas de resultado e reconciliação offline (F3/F4)

Conformes à regra 2 de [`events/README.md`](./events/README.md) §1 e
[`monitoring-session.md`](./monitoring-session.md) §7:

| Consulta prevista | Uso | Escopo mínimo |
|---|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry em memória (F3) — retorna confirmação original | `actor_id + device_id` |
| `GET /v1/incidents?incident_ref={ref}` | Reconciliação pós-restart (F4) pela chave natural proposta pelo cliente | `operador` (`atr`), `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/incidents?place_id={p}&state={s}&severity={sev}` | Fila de ocorrências abertas/pendentes de verificação por atrativo | Idem |
| `GET /v1/decision_logs?decision_ref={ref}` | Reconciliação pós-restart (F4) e validação cruzada de `decision_ref` (ex.: em `limit.define` e `incident.close`) | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/decision_logs?place_id={p}&kind={k}&state=active` | Decisões vigentes por atrativo ou território (`scope=territory`) | Idem (`pesquisador` recebe projeção `pesquisa` §7.2; público apenas via `public-place-content.md`) |

---

## 7. Autorização, classes de dados e projeções (`ACCESS_MATRIX.md`)

### 7.1 Matriz papel × comando × visualização (`ACCESS_MATRIX.md` §1, §3)

| Papel | `incident.report` | `incident.acknowledge` / verify | `incident.close` / `.correct` | `decision.record` / `.supersede` | `decision.correct` | Leitura |
|---|---|---|---|---|---|---|
| `operador` | `atr` (em turno/sessão própria) | `acknowledge` (`atr`, sem auto-verificar `critical`) | — | — (`FORBIDDEN_ROLE` 403) | — | `atr` (projeção operacional do próprio atrativo) |
| `gerente` | `emp` | `acknowledge` + `verify` (`emp`, respeita regra `critical` §4.1) | `emp` (não altera `visibility` para `publico` em incidente não verificado) | `emp` (`scope=place`) **apenas** `kind ∈ {limit_change (manager_policy/safety_rule/operational_practice), incident_resolution}` — **não** `temporary_closure`/`reopening`/`policy` territorial | `emp` (apenas metadados de decisão própria `emp`) | `emp` operacional |
| `coordenador` | `ter` | `ter` | `ter` | `ter` — **qualquer** `scope` e `kind` (`temporary_closure`, `reopening`, `limit_change`, `policy`, `incident_resolution`) | `ter` | `ter` completo (quem informa/verifica/decide) |
| `pesquisador` | — | — | — | — | — | Apenas projeção `pesquisa` minimizada (§7.2) |
| `admin` | `ter` | `ter` | `ter` | `ter` | `ter` | `ter` + auditoria completa |
| `agencia_guia`, `display_tv`, `turista` | — | — | — | — | — | **Nenhum acesso** ao stream de incidentes nem a `decision_log` bruto (**N3, N6, N7**); veem apenas projeção `publico` derivada em `public-place-content.md` |

> **Governança resolvida (#170, 2026-12-18):** escrita territorial de
> `coordenador`/`admin` neste contrato está incorporada a
> `ACCESS_MATRIX.md` §3 (emenda #170, base `main @ 6aab905`; negativos
> N11/N12, testes T11/T12). Autoriza o desenho da implementação; a
> imposição em `POST /v1/commands` é tarefa própria verificável.

Nota alinhada a `ACCESS_MATRIX.md` §3 (`places alterar status/approved_at`):
`gerente` **não** pode emitir `decision_log(kind="temporary_closure")` nem
`reopening` — alteração de status de atrativo é prerrogativa de `coordenador` e
`admin`. Em urgência de campo, o `gerente` registra o incidente (`high`/`critical`,
`requires_decision=true`) e pode publicar suspensão operacional curta conforme o
workflow de fechamento (#120) / `place_notice`, acionando a coordenação para a
decisão formal de fechamento.

### 7.2 Projeções por audiência e minimização LGPD (`data-dictionary.md`)

O envelope completo (`actor_id`, `device_id`, `idempotency_key`, `description`,
`rationale`, `resolution_notes`, `supersede_reason`, `informed_by`,
`verified_by`, `decided_by`) circula **exclusivamente** nos streams
`operacional` e `coordenacao`:

| Audiência | Recebe de `incident` | Recebe de `decision_log` | Exclui obrigatoriamente (LGPD + N3/N4/N6) |
|---|---|---|---|
| **Operacional / Coordenação** | Entidade e eventos completos (`reported_by`, `acknowledged_by`, `verified_by`, `closed_by`, `description`, `resolution_notes`, vínculos) | Entidade e eventos completos (`informed_by`, `verified_by`, `decided_by`, `rationale`, `supporting_refs`, `basis_ref`, vigência) | — |
| **Pesquisa** (`data-dictionary.md` §6, §7.1) | Agregados/séries sem identificadores pessoais: `place_id`, `category`, `occurrence_type`, `severity`, `state`, `verification_status`, `resolution_kind`, `requires_decision`, timestamps truncados/durações (`acknowledged_at - reported_at`, `closed_at - reported_at`) | Agregados/séries: `scope`, `place_id`, `kind`, `state`, `effective_from`, `effective_until`, `recorded_at`, `superseded_at`, contagem de `supporting_refs` por tipo | `description`, `resolution_notes`, `rationale`, `public_summary`, `supersede_reason`, `reason`, `actor_id`, `device_id`, `idempotency_key`, `reported_by`, `informed_by`, `acknowledged_by`, `verified_by`, `closed_by`, `decided_by`, `evidence_refs` |
| **Pública (`display_tv`, `turista`, `agencia_guia`)** | **Nada direto** de `incident` — incidentes internos nunca aparecem em TV/QR; restrições ao visitante passam exclusivamente por `place_notice` verificado ou `decision_log` com `publico ∈ visibility` | Apenas quando `"publico" ∈ visibility` e via [`public-place-content.md`](./public-place-content.md): `kind`, `scope`, `place_id`, `effective_from`, `effective_until`, e `public_summary` (já verificado, mapeado a `reason_text`) | `rationale` bruto, `decision_ref`, `informed_by`, `verified_by`, `decided_by`, `supporting_refs`, `basis_ref`, `actor_id`, `device_id`, qualquer detalhe de incidente ou segurança |

---

## 8. Conexões com os demais contratos e baseline legado

1. **[`environmental-indicators.md`](./environmental-indicators.md) (#94, tarefa 9.1):**
   `events/README.md` §2 atribui `environmental_observation` a 9.1 + 9.2. A ponte
   documentada é explícita: observações ambientais (`obs_*`, medidas ou
   declaradas) entram em `decision_log.supporting_refs` e subsidiam humanos;
   `operational_limit.decision_ref` referencia exclusivamente um
   `decision_log(kind="limit_change")` válido (§5 / §10-S3 de `environmental-indicators.md`).
2. **[`maintenance-events.md`](./maintenance-events.md) (#118, tarefa 8.3):**
   `incident.occurrence_type` reutiliza o vocabulário do §2.1 daquele contrato;
   ordens corretivas referenciam `linked_incident_ref = "inc_*"` e incidentes
   encerrados por reparo referenciam `incident.linked_task_ref = "mnt_*"`.
3. **[`public-place-content.md`](./public-place-content.md) (#90, tarefa 7.1):**
   `decision_log(kind="temporary_closure")` vigente alimenta `status.operating_state = "closed"`
   (`reason_kind = "temporary_closure"`) e `reason_text` somente a partir de
   `public_summary` verificado, nunca expondo `rationale` bruto nem `decision_ref`.
4. **`closure-workflow` (#120, tarefa 9.3):** especificará a máquina de estados
   do atrativo (`open` / `paused` / `closed` / `recovering`) e visibilidade
   configurável consumindo `decision_log(kind="temporary_closure" | "reopening")`
   deste contrato.
5. **[`data-quality.md`](./data-quality.md) (#99) e [`data-dictionary.md`](./data-dictionary.md) (#100):**
   `incident.description` e `decision_log.rationale` permanecem na lista de
   campos auditados por `min.texto_livre_pii` (`data-quality.md` §3.6) e
   suprimidos em `pesquisa` (`data-dictionary.md` §6, §7.1).
6. **Adendo à taxonomia (`events/README.md` §2.6 e §2.10):**
   `events/README.md` listou `incident.reported/acknowledged/closed/corrected`
   (§2.6) e `decision.recorded/superseded` (§2.10). Este contrato detalha os
   respectivos comandos e adiciona `decision.corrected` (derivado da regra 1 de
   `events/README.md` §1) e `decision.expired` (transição temporal na projeção,
   mesmo padrão de `limit.expired` em `environmental-indicators.md`).
7. **Baseline legado (`PocketBase` + `Hive`):** o schema atual de PocketBase não
   possui coleções para `incident_event` nem `decision_log` (apenas
   `manual_adjustment_events` e `places.status` na camada legada). Nenhuma
   collection PocketBase nem código Dart/Next.js é alterado por esta entrega.

---

## 9. Exemplos no envelope e plano de validação

Todos os exemplos em [`examples/`](./examples/) validam contra
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
(Draft 2020-12) e utilizam identificadores **sintéticos**:

| Arquivo | Cenário demonstrado |
|---|---|
| [`examples/incident-decision-incident-report.request.json`](./examples/incident-decision-incident-report.request.json) | `incident.report` (`operador` via `app_tablet`, `safety`/`high`, `boardwalk_deck_wear`) |
| [`examples/incident-decision-incident-report.applied.json`](./examples/incident-decision-incident-report.applied.json) | Resposta `applied` (`entity="incident"`, `inc_synth01`, `version=1`) |
| [`examples/incident-decision-incident-acknowledge.request.json`](./examples/incident-decision-incident-acknowledge.request.json) | `incident.acknowledge` (`gerente` via `hub` acusando ciência e verificando `verify=true`) |
| [`examples/incident-decision-incident-acknowledge.applied.json`](./examples/incident-decision-incident-acknowledge.applied.json) | Resposta `applied` (`inc_synth01`, `version=2`) |
| [`examples/incident-decision-incident-close.request.json`](./examples/incident-decision-incident-close.request.json) | `incident.close` encerrando `inc_synth01` com `linked_task_ref` e `linked_decision_ref` |
| [`examples/incident-decision-incident-close.applied.json`](./examples/incident-decision-incident-close.applied.json) | Resposta `applied` (`inc_synth01`, `version=3`) |
| [`examples/incident-decision-incident-correct.request.json`](./examples/incident-decision-incident-correct.request.json) | `incident.correct` compensatório com `supersedes_event_id` e `reason` |
| [`examples/incident-decision-decision-record.request.json`](./examples/incident-decision-decision-record.request.json) | `decision.record` (`coordenador` via `hub`, `temporary_closure` com `informed_by`, `verified_by`, `supporting_refs`, `rationale`, `public_summary`) |
| [`examples/incident-decision-decision-record.applied.json`](./examples/incident-decision-decision-record.applied.json) | Resposta `applied` (`entity="decision_log"`, `dec_synth01`, `version=1`) |
| [`examples/incident-decision-decision-record.duplicate.json`](./examples/incident-decision-decision-record.duplicate.json) | Resposta `duplicate` (retry F3 com mesma `idempotency_key`) |
| [`examples/incident-decision-decision-record.rejected-auto-forbidden.json`](./examples/incident-decision-decision-record.rejected-auto-forbidden.json) | Resposta `rejected` (`AUTO_DECISION_FORBIDDEN` contra tentativa automatizada `source="sensor"`) |
| [`examples/incident-decision-decision-supersede.request.json`](./examples/incident-decision-decision-supersede.request.json) | `decision.supersede` encerrando vigência de `dec_synth01` com `reason` |
| [`examples/incident-decision-decision-supersede.applied.json`](./examples/incident-decision-decision-supersede.applied.json) | Resposta `applied` (`entity="decision_log"`, `dec_synth01`, `version=2`) |

### Plano de validação (aceite #119)

1. **Validação executável de schema:** validar todos os 13 arquivos
   `docs/contracts/examples/incident-decision-*.json` contra
   `docs/contracts/schema/command-envelope.schema.json` (JSON Schema Draft 2020-12
   com verificação de formatos UUID e RFC 3339).
2. **Conferência de aceite:**
   - Rastreabilidade completa ator → decisão: os quatro eixos (`informed_by`,
     `verified_by`, `decided_by`, `visibility`) + `rationale` + `effective_from`/
     `effective_until` cobertos no §1–§3 e §7.
   - Salvaguarda anti-automação preservada (§1.3, §5.6 e exemplo de rejeição).
3. **Revisão documental:** links locais resolvidos, zero erro de whitespace
   (`git diff --check`), nenhum segredo ou PII real, zero alteração funcional
   fora do escopo (`docs/contracts/incident-decision-events.md` e
   `docs/contracts/examples/incident-decision-*.json`).

### Fora de escopo

- Implementação da API v1 (`/v1/commands`, `/v1/incidents`, `/v1/decision_logs`),
  tabelas PostgreSQL ou views (depende do scaffold #116).
- Workflow completo de fechamento temporário e recuperação de atrativo (tarefa
  9.3 — #120).
- Alteração de collections PocketBase, app Flutter, Hub Next.js, dados reais de
  campo ou hardware físico.
- Cartografia/DRP — domínio separado (`AGENTS.md`).
