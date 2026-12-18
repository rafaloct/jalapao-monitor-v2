# Contrato canônico — workflow de fechamento temporário e recuperação de atrativo

- **Status:** `PROPOSED` — recorte do epic
  [#9](https://github.com/rafaloct/jalapao-monitor-v2/issues/9) (tarefa 9.3 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#120](https://github.com/rafaloct/jalapao-monitor-v2/issues/120).
- **Escopo:** especificação do **workflow de fechamento temporário e recuperação
  de atrativo** (`place_closure_workflow`) — máquina de estados
  (`open` / `paused` / `closed` / `recovering`), papéis autorizados e
  rastreabilidade ator → decisão, **visibilidade pública configurável por
  estado** (com salvaguarda comunitária CLPI), **registro do interesse do local
  em receber visitação** (`visitation_interest`), comandos `POST /v1/commands`
  no envelope canônico, consultas de reconciliação F3/F4 e projeções por
  audiência. Cobre **monitoramento turístico** apenas — cartografia/DRP é
  domínio separado (`AGENTS.md`).
- **Depende de:** [`environmental-indicators.md`](./environmental-indicators.md)
  (#94 — `DEPENDS_ON` declarado na #120),
  [`incident-decision-events.md`](./incident-decision-events.md) (#119 —
  `DEPENDS_ON` declarado na #120), taxonomia canônica de eventos
  [`events/README.md`](./events/README.md) (#97), envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída), schema
  executável
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json),
  matriz de acesso aprovada
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13) e
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md). Integra-se ainda a
  [`public-place-content.md`](./public-place-content.md) (#90),
  [`maintenance-events.md`](./maintenance-events.md) (#118),
  [`community-clpi-vault.md`](./community-clpi-vault.md) (AUD-5),
  [`data-quality.md`](./data-quality.md) (#99) e
  [`data-dictionary.md`](./data-dictionary.md) (#100). Nenhuma API implementada
  — este documento é especificação.
- **Exemplos:** payloads e envelopes inline — identificadores **sintéticos** (o
  escopo permitido da #120 restringe esta entrega a
  `docs/contracts/closure-workflow.md`).
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

---

## 1. Princípios de governança e salvaguarda anti-automação

1. **Toda transição exige papel autorizado e registro auditável.** Nenhuma
   mudança de estado do atrativo (`open`, `paused`, `closed`, `recovering`)
   acontece por edição silenciosa de atributo ou gatilho automático:
   - **`paused` (suspensão operacional curta):** admite ação de `gerente` (no
     próprio `emp`), `coordenador` ou `admin` com `reason` e prazo máximo
     (`pause_expires_at`), conforme previsto em
     [`incident-decision-events.md`](./incident-decision-events.md) §7.1.
   - **`closed`, `recovering` e `reopen` (`closed | recovering → open`):**
     exigem obrigatoriamente `decision_ref` válido em `decision_log`
     (`kind ∈ {temporary_closure, reopening, policy}`, `state = "active"`, com
     `informed_by`, `verified_by` e `rationale`) emitido exclusivamente por
     `coordenador` ou `admin` (`ACCESS_MATRIX.md` §3 — alteração de status de
     atrativo).
2. **Salvaguarda anti-automação (epic #9, `AGENTS.md`, #94, #118, #119):**
   - `observation.recorded` (`environmental_observation`), `incident.reported`
     (`requires_decision = true`), `maintenance.created`
     (`requires_closure_review = true`) e atingimento de teto de fila/ocupação
     **nunca** movem `place_closure_workflow` para `closed` ou `recovering`
     automaticamente. Eles apenas geram sinalização na fila humana de atenção.
   - Comandos `workflow.*` com `payload.source ∈ {"sensor", "public_token"}` são
     rejeitados com **`AUTO_TRANSITION_FORBIDDEN` (422)** / **`FORBIDDEN_ROLE`
     (403)**.
   - `"capacidade ambiental"` / `"capacidade de carga"` nunca aparecem como
     critério automático, campo ou rótulo. Durante fechamento ou recuperação, o
     `operational_limit` vigente permanece `active` em sua entidade própria
     ([`environmental-indicators.md`](./environmental-indicators.md) §5.1) — o
     atrativo é que fecha ou restringe acesso; se houver redução temporária de
     teto na recuperação, ela ocorre por `limit.define` explícito vinculado a
     `decision_log`.
3. **Respeito à CLPI e à vontade comunitária (`community-clpi-vault.md` / AUD-5):**
   - Para atrativos sujeitos à Consulta Livre, Prévia e Informada
     (`requires_community_approval = true`, ex.: ASCOFAGAITA, Povoado do Prata,
     Mumbuca, Rio Novo, Carrapato, Boa Esperança), a permanência ou retorno ao
     estado `open` (ou `recovering` com visitação) exige aprovação CLPI vigente
     **e** interesse do local compatível (`visitation_interest ≠ "unwilling"`).
   - Se `public_layer_visibility` estiver em `restricted_community` ou
     `blocked_private_residence`, a visibilidade pública não pode ser elevada
     para exposição aberta sem nova deliberação comunitária — tentativa rejeita
     **`COMMUNITY_VISIBILITY_LOCKED` (409)**.
4. **Série imutável, F3/F4 e tempo UTC/BRT:**
   - Nenhuma transição ou declaração de interesse é apagada (`DELETE`); retificações
     usam `workflow.correct` (`workflow.corrected`, `supersedes_event_id`,
     `reason`).
   - Timestamps autoritativos trafegam em RFC 3339 UTC (`server_timestamp`,
     `effective_from`, `pause_expires_at`, `next_review_at`); janelas civis de
     diárias e horários de funcionamento convertem para `America/Sao_Paulo`
     (BRT = UTC-3 o ano todo — [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)).
5. **Minimização LGPD (`pii`-adjacente):** `reason`, `recovery_notes` e
   `interest_notes` são campos livres classificados como **`pii`-adjacentes**
   (`ACCESS_MATRIX.md` §2). O público recebe apenas enums (`operating_state`,
   `reason_kind`, `public_visibility.mode`) e texto curto previamente verificado
   (`public_summary` / `public_notice_text`), nunca relatos brutos, `actor_id`
   ou PII.

---

## 2. Entidade `place_closure_workflow`

Recurso-estado único por atrativo (`place_id` é a chave natural), mantido por
eventos `workflow.*` no envelope de `POST /v1/commands` (`entity` =
`"place_closure_workflow"`, `entity_id` = `workflow_id`). Classe na matriz:
**`operacional`** (com projeção derivada `publico` regida pelo §4).

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `workflow_id` | string (`wf_*`) | sim (servidor) | `operacional` | Identificador opaco do workflow do atrativo (`entity_id` do envelope) |
| `place_id` | string | sim | `operacional` | Chave natural — **no máximo um workflow ativo por atrativo** |
| `version` | integer | sim (servidor) | `operacional` | Versão otimista; comandos com `base_version` divergente rejeitam `WORKFLOW_VERSION_CONFLICT` (409) |
| `state` | enum | sim (servidor) | `operacional` | `open` \| `paused` \| `closed` \| `recovering` — §3 |
| `closure_reason_kind` | enum \| null | condicional | `operacional` | `operational_pause` \| `safety_incident` \| `environmental_recovery` \| `maintenance` \| `access_interrupted` \| `community_decision` \| `seasonal_rest` \| `other`. Obrigatório quando `state ≠ "open"`; `null` quando `open` |
| `active_decision_ref` | string (`dec_*`) \| null | condicional | `operacional` | Referência ao `decision_log` vigente (`#119`). **Obrigatório** quando `state ∈ {closed, recovering}` e na transição de saída para `open` após fechamento/recuperação; opcional em `paused` operacional |
| `supporting_refs` | array\<string\> | não | `operacional` | Referências opacas que subsidiaram a transição (`inc_*`, `obs_*`, `mnt_*`, `comm_app_*`) |
| `informed_by` | array\<string\> | sim | `operacional` | Quem informou a necessidade de transição/retomada (`act_*`, `"ass_ascofagaita"`, etc.) — eixo **quem informa** |
| `verified_by` | string \| null | condicional | `operacional` | Quem conferiu a condição em campo (`act_*`) — obrigatório em `closed`, `recovering` e `reopen` (herdado/conferido com `decision_log.verified_by`) |
| `decided_by` | string | sim (servidor) | `operacional` | `actor_id` autenticado que aplicou a transição corrente — eixo **quem decide** |
| `decided_by_role` | enum | sim (servidor) | `operacional` | `gerente` \| `coordenador` \| `admin` |
| `effective_from` | RFC 3339 UTC | sim (servidor) | `operacional` | Início efetivo do estado corrente (`server_timestamp` ou janela declarada) |
| `pause_expires_at` | RFC 3339 UTC \| null | condicional | `operacional` | Obrigatório quando `state = "paused"` (máximo `effective_from + PT72H`); `null` nos demais estados |
| `expected_review_at` | RFC 3339 UTC \| null | não | `operacional` | Próxima data/hora prevista para reavaliação humana (`closed` / `recovering`) |
| `expected_reopen_at` | RFC 3339 UTC \| null | não | `operacional` | Previsão estimada de reabertura (nunca promessa automática; só exibida ao público se `expose_expected_reopen = true`) |
| `recovery_plan` | object \| null | condicional | `operacional` | Obrigatório quando `state = "recovering"`; `null` nos demais estados — §2.1 |
| `public_visibility` | object | sim | `operacional` → `publico` (campos permitidos) | Configuração explícita de exposição pública por estado — §4 |
| `visitation_interest` | object | sim | `coordenacao` / `operacional` | Estado corrente do interesse do local em receber visitação (`willing` \| `conditional` \| `unwilling`) — §5 |
| `updated_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `server_timestamp` da última transição ou atualização |
| `source` | enum | sim | `operacional` | `hub` \| `app_tablet` \| `api` \| `import` |

### 2.1 Subestrutura `recovery_plan` (quando `state = "recovering"`)

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `recovery_mode` | enum | sim | `technical_monitoring_only` (sem visitação; apenas inspeção/manejo) \| `controlled_partial` (visitação restrita com regras específicas) \| `maintenance_finishing` (finalização estrutural antes da reabertura) |
| `allowed_visitors` | enum | sim | `none` \| `guided_only` \| `reduced_limit`. Quando `recovery_mode = "technical_monitoring_only"`, deve ser `"none"` |
| `temporary_limit_ref` | string (`lim_*`) \| null | condicional | Obrigatório quando `allowed_visitors = "reduced_limit"` — deve apontar `operational_limit(state="active")` instituído por `limit.define` + `decision_ref` (nunca calculado no workflow) |
| `reopen_criteria` | array\<string\> | sim | Lista não vazia de critérios humanos verificáveis para retornar a `open` (ex.: `["Laudo de balneabilidade adequado", "Vistoria de passarela verificada"]`) — **`pii`-adjacente** |
| `reopen_checklist_refs` | array\<string\> | não | Referências opacas de evidências já vinculadas (`obs_*`, `mnt_*`, `inc_*`) que comprovam o cumprimento parcial/total dos critérios |
| `next_review_at` | RFC 3339 UTC | sim | Data/hora de revisão obrigatória da recuperação (`> effective_from`) |

---

## 3. Máquina de estados e regras de transição

### 3.1 Diagrama de estados

```text
                        workflow.pause (gerente/coord/admin; prazo <= PT72H)
                 ┌─────────────────────────────────────────────────────────────┐
                 ▼                                                             │
              [paused] ─── workflow.resume (gerente/coord/admin) ──────────▶ [open]
                 │                                                             ▲  │
                 │ workflow.close (coord/admin + decision_log)                 │  │
                 ▼                                                             │  │
              [closed] ◀── workflow.close (coord/admin + decision_log) ────────┘  │
                 │  │                                                             │
                 │  └───── workflow.reopen (coord/admin + decision_log) ──────────┤
                 │                                                                │
                 │ workflow.start_recovery (coord/admin + decision_log)           │
                 ▼                                                                │
            [recovering] ── workflow.reopen (coord/admin + decision_log) ─────────┘
                 │  ▲
                 │  └────── workflow.pause / workflow.resume (se visitação parcial)
                 └───────── workflow.close (regressão: coord/admin + novo decision_log)
```

> **Invariante temporal de `paused`:** ao atingir `pause_expires_at` sem ação
> humana, o servidor **não** reabre o atrativo automaticamente nem fecha o
> cadastro em `closed`. Emite apenas alerta operacional `workflow.pause_expired`
> (sinalizador de fila pendente) e mantém o bloqueio preventivo de novas admissões
> até que um papel autorizado execute `workflow.resume` ou `workflow.close`.

### 3.2 Inicialização explícita do agregado

Não existe workflow implícito nem seeding dependente de implementação. O primeiro
registro de `place_closure_workflow` é criado pelo comando **`workflow.initialize`**
quando um atrativo `active` ainda não possui agregado — inclusive na retroativa
migração de atrativos legados. A inicialização é criação de baseline, não uma
transição operacional de fechamento/reabertura:

- **Pré-condições:** `place_id` existe, está `active` e **não** possui workflow;
  ator `coordenador` (`ter`) ou `admin` (`ter`); `initial_interest` e
  `public_visibility` explícitos; `source ∈ {"hub", "api", "import"}`.
- **Payload `initial_interest`:** usa os mesmos campos e validações de
  `workflow.declare_interest` (`status`, `conditions`, `observation_ref`,
  `community_minutes_ref`, `valid_until`, `notes`), acrescidos de
  `verified: boolean`. O servidor grava `declared_by=actor_id`,
  `declared_at=server_timestamp`; quando `verified=true`, grava
  `verification_status="verified"` e `verified_by=actor_id`. Quando
  `verified=false`, a declaração nasce `unverified`, `interest_gate=false` e
  `public_visibility.allow_hub_redirect` deve ser `false` até verificação
  posterior (`VERIFIED_INTEREST_REQUIRED` 422 se divergir).
- **Transição inicial:** cria `state="open"`, `version=1`,
  `closure_reason_kind=null`, `active_decision_ref=null`,
  `effective_from=server_timestamp` e emite `workflow.initialized`. Não exige
  `base_version` porque ainda não há versão anterior; a chave natural é o
  singleton `place_id`.
- **Idempotência e conflito:** mesma `idempotency_key` por `actor_id + device_id`
  retorna `duplicate`; se qualquer workflow já existir para o `place_id`, rejeita
  **`WORKFLOW_ALREADY_INITIALIZED` (409)**. A transição seguinte passa a usar
  `base_version=1` normalmente.
- **Retroativo legado:** se o estado operacional real não for `open`, a
  inicialização não corrige a realidade por fiat — o responsável executa em
  sequência a transição humana adequada (`workflow.pause`/`workflow.close`) com
  suas decisões e evidências. Enquanto isso não ocorrer, o estado publicado é o
  baseline explicitamente inicializado.

### 3.3 Tabela de transições, papéis e decisões exigidas

| De → Para | Comando | Evento aplicado | Papel autorizado | Decisão / Pré-condição obrigatória | Rejeições típicas |
|---|---|---|---|---|---|
| `(inexistente) → open` | `workflow.initialize` | `workflow.initialized` | **`coordenador` (`ter`) ou `admin` (`ter`)** | `place_id` ativo sem workflow; `initial_interest` explícito e `public_visibility` válida; declaração não verificada não pode habilitar redirecionamento | `WORKFLOW_ALREADY_INITIALIZED` (409); `VERIFIED_INTEREST_REQUIRED` (422); `CLPI_MINUTES_REQUIRED` (422); `COMMUNITY_VISIBILITY_LOCKED` (409) |
| `open → paused` | `workflow.pause` | `workflow.paused` | `gerente` (`emp`), `coordenador` (`ter`), `admin` (`ter`) | `reason` (`>= 10` chars), `informed_by` não vazio, `pause_expires_at` (`<= +72h`), `public_visibility` válida. Se houver `decision_ref`, valida escopo | `FORBIDDEN_ROLE` (403); `PAUSE_WINDOW_EXCEEDED` (422); `WORKFLOW_INVALID_TRANSITION` (409) |
| `paused → open` | `workflow.resume` | `workflow.resumed` | `gerente` (`emp` — apenas se não houver `decision_log(temporary_closure)` vigente nem incidente `critical` pendente), `coordenador` (`ter`), `admin` (`ter`) | `reason` obrigatório, `visitation_interest ≠ "unwilling"` **e `valid_until > now_utc`**, CLPI ativo se aplicável (`AUD-5`) | `FORBIDDEN_ROLE` (403); `COMMUNITY_INTEREST_UNWILLING` (409); `COMMUNITY_INTEREST_EXPIRED` (409); `CLPI_APPROVAL_REQUIRED` (409); `INCIDENT_BLOCKING_RESUME` (409) |
| `open \| paused \| recovering → closed` | `workflow.close` | `workflow.closed` | **`coordenador` (`ter`) ou `admin` (`ter`)** | `decision_ref` apontando `decision_log(kind="temporary_closure", state="active")` no `place_id` (ou `territory`) com `verified_by` preenchido; `public_visibility` configurada | `FORBIDDEN_ROLE` (403 — inclusive para `gerente`); `WORKFLOW_MISSING_DECISION` (409); `DECISION_KIND_MISMATCH` (422); `DECISION_MISSING_VERIFICATION` (409) |
| `closed → recovering` | `workflow.start_recovery` | `workflow.recovery_started` | **`coordenador` (`ter`) ou `admin` (`ter`)** | `decision_ref` apontando `decision_log(kind ∈ {"reopening", "policy"}, state="active")` com `verified_by`; `recovery_plan` válido; se `allowed_visitors ≠ "none"`, exige `visitation_interest ≠ "unwilling"` **vigente (`valid_until > now_utc`)** e CLPI ativo; `public_visibility` configurada | `WORKFLOW_MISSING_DECISION` (409); `INVALID_RECOVERY_PLAN` (422); `COMMUNITY_INTEREST_UNWILLING` (409); `COMMUNITY_INTEREST_EXPIRED` (409); `COMMUNITY_VISIBILITY_LOCKED` (409) |
| `closed \| recovering → open` | `workflow.reopen` | `workflow.reopened` | **`coordenador` (`ter`) ou `admin` (`ter`)** | `decision_ref` apontando `decision_log(kind="reopening", state="active")` com `verified_by`; `visitation_interest ∈ {"willing", "conditional"}` **com `valid_until > now_utc`**; CLPI ativo se `requires_community_approval = true`; `public_visibility` compatível com `open` | `WORKFLOW_MISSING_DECISION` (409); `COMMUNITY_INTEREST_UNWILLING` (409); `COMMUNITY_INTEREST_EXPIRED` (409); `CLPI_APPROVAL_REQUIRED` (409); `RECOVERY_CRITERIA_UNACKNOWLEDGED` (422) |
| `recovering → paused` / `paused → recovering` | `workflow.pause` / `workflow.resume` | `workflow.paused` / `workflow.resumed` | `gerente` (`emp` quando `allowed_visitors ≠ "none"`), `coordenador` (`ter`), `admin` (`ter`) | Pausa operacional curta durante recuperação parcial controlada (sem alterar `active_decision_ref` de recuperação) | `WORKFLOW_INVALID_TRANSITION` (409 — quando `allowed_visitors = "none"`) |
| _(mesmo estado)_ | `workflow.set_visibility` | `workflow.visibility_updated` | `coordenador` (`ter`), `admin` (`ter`); `gerente` (`emp` somente em `paused` próprio e sem reduzir proteção comunitária) | `public_visibility` válida e respeitando trava `AUD-5` | `COMMUNITY_VISIBILITY_LOCKED` (409); `VISIBILITY_MODE_FORBIDDEN_FOR_STATE` (422) |
| _(mesmo estado)_ | `workflow.declare_interest` | `workflow.interest_declared` | `gerente` (`emp`), `coordenador` (`ter`), `admin` (`ter`) — ver §5 | Atualiza `visitation_interest` (ancorado em `obs_*` e/ou ata CLPI); se `unwilling`, bloqueia reabertura e sinaliza revisão de fechamento | `FORBIDDEN_ROLE` (403); `INTEREST_CONDITIONS_REQUIRED` (422); `CLPI_MINUTES_REQUIRED` (422) |
| _(qualquer estado)_ | `workflow.correct` | `workflow.corrected` | `coordenador` (`ter`), `admin` (`ter`) | Evento compensatório (`supersedes_event_id` + `reason`); não reescreve `state` nem `active_decision_ref` (mudança de estado usa o comando de transição) | `FORBIDDEN_ROLE` (403); `CORRECTION_FIELD_FORBIDDEN` (422) |

### 3.4 Efeito operacional nas sessões e no fluxo (`monitoring-session.md`, `queue-visit.md`)

- Enquanto `state = "closed"` ou `state = "paused"`, ou `state = "recovering"` com
  `allowed_visitors = "none"`:
  - `session.open` é rejeitado com `PLACE_INACTIVE` / `PLACE_NOT_ACCEPTING_VISITS` (409).
  - Novos registros `queue.enter` e `visit.arrive` são rejeitados (`409`).
  - Visitantes que já estavam dentro antes de uma pausa ou fechamento de
    emergência **mantêm** o direito de registrar `visit.exit` / `queue.leave` e
    fechar a `monitoring_session` (`session.close`), garantindo que ninguém fique
    preso como "dentro" por conta do bloqueio de novas entradas.
- Quando `state = "recovering"` com `allowed_visitors ∈ {"guided_only", "reduced_limit"}`:
  - `session.open` é permitido, e a sessão herda a flag `recovery_mode` e o
    eventual `temporary_limit_ref` vigente no snapshot de admissão.

---

## 4. Visibilidade pública configurável por estado

Cada estado do `place_closure_workflow` carrega obrigatoriamente uma política
explícita de exposição pública (`public_visibility`), governada pelo princípio de
que **decisão territorial/comunitária controla o que TV, QR, PWA e Hub público
podem exibir** ([`public-place-content.md`](./public-place-content.md) §4, §11 e
[`community-clpi-vault.md`](./community-clpi-vault.md) §2).

### 4.1 Estrutura `public_visibility`

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `mode` | enum | sim | `operacional` (efeito em `publico`) | `visible_full` \| `visible_status_only` \| `hidden_from_directory` \| `suppressed_community_protection` |
| `public_notice_text` | string \| null | condicional | `publico` (após verificação) | Texto curto (`<= 240` chars) exibido como `reason_text` / aviso público. Obrigatório quando `mode ∈ {visible_full, visible_status_only}` em `paused`/`closed`/`recovering`. **Proibido** ser texto bruto não verificado — deve vir de `decision_log.public_summary` ou `place_notice` com `verification_status = "verified"` |
| `expose_expected_reopen` | boolean | sim | `operacional` | Se `true`, `expected_reopen_at` / `next_review_at` é exibido na projeção pública (apenas quando `mode ∈ {visible_full, visible_status_only}` e `state ∈ {closed, recovering}`); se `false`, a projeção exibe `"sem previsão confirmada"` |
| `allow_hub_redirect` | boolean | sim | `operacional` | **Só pode ser `true` quando `state = "open"` e `mode = "visible_full"`** (alinhado à trava ecológica `AUD-4` do Hub — proibido redirecionar turistas para atrativo fechado, pausado, em recuperação ou protegido) |
| `configured_by` | string | sim (servidor) | `operacional` | `actor_id` que definiu ou ajustou a visibilidade |
| `configured_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `server_timestamp` da configuração |

### 4.2 Definição dos modos de visibilidade

| Modo (`mode`) | O que o turista / TV / agência (`public_place_profile`) vê | Listagem / busca territorial | Redirecionamento Hub (`AUD-4`) |
|---|---|---|---|
| `visible_full` | Documento público completo permitido em `public-place-content.md`: estado, `reason_kind`, `public_notice_text` verificado, previsão (se `expose_expected_reopen=true`), horário, regras e fluxo (quando `open` ou `recovering` com visitação) | Visível na listagem territorial com badge claro do estado | Permitido **apenas** se `state = "open"` e cota `<= 80%` |
| `visible_status_only` | **Somente** `identity.name`, `status.operating_state`, `reason_kind`, `public_notice_text` verificado e `meta` de proveniência. **Oculta** `flow` (ocupação/fila), `services`, horários comerciais detalhados e previsão se `expose_expected_reopen=false` | Visível apenas com status resumido (sem métricas de fluxo) | Bloqueado (`allow_hub_redirect = false`) |
| `hidden_from_directory` | Omitido de índices, buscas e mapas públicos; acesso direto por QR/URL conhecido retorna apenas estado neutro (`operating_state` + `public_notice_text` ou aviso genérico de indisponibilidade temporária) | Oculto | Bloqueado (`allow_hub_redirect = false`) |
| `suppressed_community_protection` | **Supressão total:** consulta pública retorna resposta opaca `404` / `"atrativo não disponível na camada pública"`, sem vazar nome, coordenadas, status ou motivo (alinhado à `AUD-5` e anti-enumeração N9) | Oculto | Bloqueado (`allow_hub_redirect = false`) |

### 4.3 Matriz Estado × Modos permitidos × Mapeamento para `public-place-content.md` (#90)

| `workflow.state` | Modos permitidos | `public_place_profile.status.operating_state` (#90 §4) | `reason_kind` (#90 §4) | Regra de proteção e default |
|---|---|---|---|---|
| `open` | `visible_full` (padrão), `hidden_from_directory`, `suppressed_community_protection` (somente quando exigido pela trava CLPI) | `open` \| `full` \| `closed` (fora do horário) — ou `404` opaco no modo suprimido | `operating_hours` \| `at_limit` \| `no_session` | `visible_status_only` é inválido em `open` (`VISIBILITY_MODE_FORBIDDEN_FOR_STATE` 422); atrativo aberto usa informações mínimas de visitação, ocultação de diretório por acordo local ou supressão quando `AUD-5` bloquear exposição pública |
| `paused` | `visible_full`, `visible_status_only` (padrão), `hidden_from_directory` | `paused` | `pause` | Se `AUD-5` tiver `restricted_community`/`blocked_private_residence`, força `suppressed_community_protection` |
| `closed` | `visible_full`, `visible_status_only` (padrão), `hidden_from_directory`, `suppressed_community_protection` | `closed` (ou `404` opaco se `suppressed_community_protection`) | `temporary_closure` (ou `place_inactive` quando arquivado) | `visible_full` / `visible_status_only` exigem `decision_log.public_summary` verificado |
| `recovering` (`allowed_visitors = "none"`) | `visible_status_only` (padrão), `visible_full`, `hidden_from_directory`, `suppressed_community_protection` | `closed` (ou `404` opaco se `suppressed_community_protection`) | `temporary_closure` (com aviso verificado de recuperação) | Mantém compatibilidade estrita com o enum `operating_state` de #90 §4 sem expor fluxo falso |
| `recovering` (`allowed_visitors ∈ {guided_only, reduced_limit}`) | `visible_full`, `visible_status_only` (padrão), `hidden_from_directory` | `open` (ou `full` ao atingir `temporary_limit_ref`) + `place_notice(kind="warning")` obrigatório | `at_limit` (quando cheio) ou aviso ativo de visitação controlada em recuperação | Garante que o público veja a restrição de recuperação antes de se deslocar |

> **Precedência absoluta CLPI (`AUD-5`):** sempre que
> `places.public_layer_visibility ∈ {"restricted_community", "blocked_private_residence"}`
> ou `places.community_approval_status = "rejected"`, o servidor bloqueia
> qualquer tentativa de configurar `visible_full`, `visible_status_only` ou
> `hidden_from_directory`, exigindo `suppressed_community_protection`
> (**`COMMUNITY_VISIBILITY_LOCKED` 409**).

---

## 5. Registro do interesse do local em receber visitação (`visitation_interest`)

O epic #9 e a issue #120 exigem o **registro explícito do interesse do local em
receber visitação**, prevenindo que um empreendimento familiar ou território
comunitário seja tratado como vitrine permanente ou reaberto contra a sua
vontade. Este mecanismo articula três peças já especificadas no repositório:

1. **Indicador no catálogo (`environmental-indicators.md` §3):**
   `visitation_interest` (`domain = "social"`, `scale = "willing | conditional | unwilling"`,
   `value_kind = "declared"`, `instrument = "manager_declaration"`,
   `responsible_role = "gerente"`, `verification = "coordinator"`,
   `validity = "P90D"`, `visibility = ["coordenacao"]`).
2. **Portão de serviços locais (`public-place-content.md` §10):** `interest_gate`
   impede listagem pública de quem não declarou interesse vigente; o valor
   interno do interesse **nunca** é publicado.
3. **Governança CLPI (`community-clpi-vault.md` §1):** comunidades tradicionais
   com `requires_community_approval = true` vinculam a manifestação à ata/registro
   comunitário (`minutes_ref`).

### 5.1 Estrutura `visitation_interest` no workflow

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `status` | enum | sim | `coordenacao` | `willing` (interessado) \| `conditional` (interessado sob condições) \| `unwilling` (não deseja visitação) |
| `conditions` | string \| null | condicional | `coordenacao` (`pii`-adjacente) | Obrigatório quando `status = "conditional"` (ex.: `"Somente com condutor cadastrado e grupos até 6 pax aos fins de semana"`). Máx. 500 chars |
| `observation_ref` | string (`obs_*`) \| null | não | `operacional` | Referência à `environmental_observation` do indicador `visitation_interest` (`#94`) quando registrada no mesmo ciclo |
| `community_minutes_ref` | string \| null | condicional | `operacional` | Referência à ata/registro CLPI (`minutes_ref` / `comm_app_*`) — **obrigatório** quando `places.requires_community_approval = true` e o registro altera de `unwilling` para `willing`/`conditional` ou vice-versa |
| `declared_by` | string | sim (servidor) | `operacional` | `actor_id` do declarante (`gerente` do empreendimento ou `coordenador` registrando deliberação comunitária/local) |
| `declared_by_role` | enum | sim | `operacional` | `gerente` \| `lideranca_comunitaria` \| `coordenador` \| `admin` |
| `verified_by` | string \| null | condicional | `operacional` | `actor_id` verificador (`coordenador` ou `admin` conforme `verification = "coordinator"` no catálogo #94); obrigatório antes de `status` habilitar `open` ou `recovering` |
| `verification_status` | enum | sim (servidor) | `operacional` | `unverified` \| `verified` |
| `declared_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `server_timestamp` da declaração |
| `valid_until` | RFC 3339 UTC | sim | `operacional` | Validade declarada (padrão `declared_at + P90D`, alinhado a `environmental-indicators.md` §3) |
| `notes` | string \| null | não | `coordenacao` (`pii`-adjacente) | Observação interna sobre o contexto da manifestação (nunca exposta ao público ou à pesquisa) |

### 5.2 Regras operacionais do interesse de visitação

| `visitation_interest.status` | Efeito em `workflow.reopen` / `open` | Efeito em `recovering` | Efeito em `public-place-content.md` (§10) e Hub (`AUD-4`) | Se `valid_until` expirar |
|---|---|---|---|---|
| `willing` | Habilitado (desde que demais gates e `decision_log` estejam satisfeitos) | Permitido (`none`, `guided_only` ou `reduced_limit`) | `interest_gate = true`; redirecionamento no Hub permitido quando `open` e cota `<= 80%` | Emite alerta `workflow.interest_review_due`; **não** fecha nem bloqueia visitação em curso silenciosamente, mas impede nova promoção até renovação |
| `conditional` | Habilitado **apenas** quando `conditions` estiverem refletidas em regras operacionais/limites/horários ativos e `verification_status = "verified"` | Permitido com condições explícitas em `recovery_plan` | `interest_gate = true` com aviso das regras públicas verificadas | Idem acima — coordenação revalida condições com o local |
| `unwilling` | **Bloqueia** transição para `open` (`COMMUNITY_INTEREST_UNWILLING 409`). Se atrativo já estiver `open`/`paused`, sinaliza pendência crítica (`requires_closure_review = true`) para `coordenador` formalizar `workflow.close` | Bloqueia `allowed_visitors ≠ "none"` (`COMMUNITY_INTEREST_UNWILLING 409`) | `interest_gate = false` imediato (oculta de serviços/vitrine); bloqueia redirecionamento no Hub (`AUD-4`) | Não expira para `willing` nunca — saída de `unwilling` exige nova declaração explícita verificada |

> **Separação entre interesse e fechamento:** o gestor ou a liderança local
> declarar `visitation_interest = "unwilling"` **não** substitui o
> `decision_log` de fechamento em termos de governança territorial — ele trava
> imediatamente novas promoções/redirecionamentos e coloca o atrativo na fila
> prioritária do `coordenador` para emitir `decision.record(kind="temporary_closure")`
> + `workflow.close` com o modo de visibilidade acordado com o local.

---

## 6. Comandos, payloads e exemplos no envelope (`POST /v1/commands`)

Todos os comandos seguem estritamente
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
(`schema_version`, `command`, `idempotency_key`, `actor_id`, `device_id`,
`occurred_at`, `payload`).

### 6.1 Catálogo de comandos e conflitos principais

| Comando | Campos mínimos do `payload` | Códigos de rejeição (`error.code`) |
|---|---|---|
| `workflow.initialize` | `place_id`, `initial_interest` (`status`, `conditions` cond., `observation_ref` opc., `community_minutes_ref` cond., `valid_until` opc., `notes` opc., `verified`), `public_visibility`, `source` | `FORBIDDEN_ROLE` (403), `WORKFLOW_ALREADY_INITIALIZED` (409), `INTEREST_CONDITIONS_REQUIRED` (422), `CLPI_MINUTES_REQUIRED` (422), `VERIFIED_INTEREST_REQUIRED` (422), `VISIBILITY_MODE_FORBIDDEN_FOR_STATE` (422), `COMMUNITY_VISIBILITY_LOCKED` (409) |
| `workflow.pause` | `place_id`, `base_version`, `closure_reason_kind`, `reason`, `informed_by`, `pause_expires_at`, `public_visibility`, `supporting_refs` (opc.), `source` | `FORBIDDEN_ROLE` (403), `FORBIDDEN_PLACE` (403), `WORKFLOW_VERSION_CONFLICT` (409), `WORKFLOW_INVALID_TRANSITION` (409), `PAUSE_WINDOW_EXCEEDED` (422), `AUTO_TRANSITION_FORBIDDEN` (422), `COMMUNITY_VISIBILITY_LOCKED` (409) |
| `workflow.resume` | `place_id`, `base_version`, `reason`, `informed_by`, `public_visibility`, `source` | `FORBIDDEN_ROLE` (403), `WORKFLOW_VERSION_CONFLICT` (409), `WORKFLOW_INVALID_TRANSITION` (409), `INCIDENT_BLOCKING_RESUME` (409), `COMMUNITY_INTEREST_UNWILLING` (409), `CLPI_APPROVAL_REQUIRED` (409) |
| `workflow.close` | `place_id`, `base_version`, `closure_reason_kind`, `decision_ref`, `supporting_refs` (opc.), `expected_review_at` (opc.), `expected_reopen_at` (opc.), `public_visibility`, `source` | `FORBIDDEN_ROLE` (403), `WORKFLOW_MISSING_DECISION` (409), `DECISION_KIND_MISMATCH` (422), `DECISION_MISSING_VERIFICATION` (409), `COMMUNITY_VISIBILITY_LOCKED` (409), `AUTO_TRANSITION_FORBIDDEN` (422) |
| `workflow.start_recovery` | `place_id`, `base_version`, `decision_ref`, `recovery_plan`, `supporting_refs` (opc.), `public_visibility`, `source` | `FORBIDDEN_ROLE` (403), `WORKFLOW_MISSING_DECISION` (409), `INVALID_RECOVERY_PLAN` (422), `COMMUNITY_INTEREST_UNWILLING` (409), `CLPI_APPROVAL_REQUIRED` (409), `COMMUNITY_VISIBILITY_LOCKED` (409) |
| `workflow.reopen` | `place_id`, `base_version`, `decision_ref`, `acknowledged_criteria_refs` (opc.), `public_visibility`, `source` | `FORBIDDEN_ROLE` (403), `WORKFLOW_MISSING_DECISION` (409), `DECISION_KIND_MISMATCH` (422), `COMMUNITY_INTEREST_UNWILLING` (409), `CLPI_APPROVAL_REQUIRED` (409), `RECOVERY_CRITERIA_UNACKNOWLEDGED` (422), `VISIBILITY_MODE_FORBIDDEN_FOR_STATE` (422) |
| `workflow.set_visibility` | `place_id`, `base_version`, `public_visibility`, `reason`, `source` | `FORBIDDEN_ROLE` (403), `COMMUNITY_VISIBILITY_LOCKED` (409), `VISIBILITY_MODE_FORBIDDEN_FOR_STATE` (422), `UNVERIFIED_PUBLIC_TEXT` (422) |
| `workflow.declare_interest` | `place_id`, `base_version`, `status` (`willing\|conditional\|unwilling`), `conditions` (cond.), `observation_ref` (opc.), `community_minutes_ref` (cond.), `valid_until` (opc.), `notes` (opc.), `source` | `FORBIDDEN_ROLE` (403), `INTEREST_CONDITIONS_REQUIRED` (422), `CLPI_MINUTES_REQUIRED` (422), `OBSERVATION_SCOPE_MISMATCH` (409) |
| `workflow.correct` | `supersedes_event_id`, `place_id`, `field` (`supporting_refs\|expected_review_at\|expected_reopen_at\|recovery_plan.reopen_checklist_refs\|visitation_interest.verification_status`), `value`, `reason`, `source` | `FORBIDDEN_ROLE` (403), `CORRECTION_FIELD_FORBIDDEN` (422), `MISSING_CORRECTION_REASON` (422) |

### 6.2 Exemplos sintéticos no envelope canônico

Todos os exemplos abaixo validam contra
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)
(Draft 2020-12) e utilizam identificadores **sintéticos**.

#### Exemplo 1 — Request `workflow.pause` (`gerente` suspende entrada por tempestade súbita)

```json
{
  "schema_version": "1.0.0",
  "command": "workflow.pause",
  "idempotency_key": "1c2d3e4f-0301-4aaa-8bbb-cccccccccccc",
  "actor_id": "usr_synth_gerente_01",
  "device_id": "dev_synth_tablet_01",
  "occurred_at": "2026-11-26T15:10:00Z",
  "payload": {
    "place_id": "plc_synth01",
    "base_version": 4,
    "closure_reason_kind": "operational_pause",
    "reason": "Chuva intensa com raios proximos ao fervedouro; admissao suspensa ate passagem da frente.",
    "informed_by": ["usr_synth_op_01", "usr_synth_gerente_01"],
    "supporting_refs": ["inc_synth_0025"],
    "pause_expires_at": "2026-11-26T21:00:00Z",
    "public_visibility": {
      "mode": "visible_status_only",
      "public_notice_text": "Visitacao pausada temporariamente por condicao climatica.",
      "expose_expected_reopen": false,
      "allow_hub_redirect": false
    },
    "source": "app_tablet"
  }
}
```

#### Exemplo 2 — Response `applied` para `workflow.pause`

```json
{
  "event_id": "1c2d3e4f-0302-4aaa-8bbb-cccccccccccc",
  "status": "applied",
  "server_timestamp": "2026-11-26T15:10:02Z",
  "entity": "place_closure_workflow",
  "entity_id": "wf_synth_plc01",
  "version": 5,
  "error": null
}
```

#### Exemplo 3 — Request `workflow.close` (`coordenador` formaliza fechamento temporário com `decision_ref`)

```json
{
  "schema_version": "1.0.0",
  "command": "workflow.close",
  "idempotency_key": "1c2d3e4f-0303-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_coord01",
  "device_id": "dev_synth_hub02",
  "occurred_at": "2026-11-26T16:00:00Z",
  "payload": {
    "place_id": "plc_synth01",
    "base_version": 5,
    "closure_reason_kind": "maintenance",
    "decision_ref": "dec_synth01",
    "supporting_refs": ["inc_synth_0025", "mnt_synth_0042"],
    "expected_review_at": "2026-11-28T13:00:00Z",
    "expected_reopen_at": "2026-11-30T11:00:00Z",
    "public_visibility": {
      "mode": "visible_full",
      "public_notice_text": "Atrativo temporariamente fechado para manutencao preventiva de passarela.",
      "expose_expected_reopen": true,
      "allow_hub_redirect": false
    },
    "source": "hub"
  }
}
```

#### Exemplo 4 — Request `workflow.start_recovery` (`coordenador` inicia recuperação controlada)

```json
{
  "schema_version": "1.0.0",
  "command": "workflow.start_recovery",
  "idempotency_key": "1c2d3e4f-0304-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_coord01",
  "device_id": "dev_synth_hub02",
  "occurred_at": "2026-11-30T11:30:00Z",
  "payload": {
    "place_id": "plc_synth01",
    "base_version": 6,
    "decision_ref": "dec_synth02",
    "supporting_refs": ["mnt_synth_0042", "obs_synth_0081"],
    "recovery_plan": {
      "recovery_mode": "controlled_partial",
      "allowed_visitors": "reduced_limit",
      "temporary_limit_ref": "lim_synth_rec01",
      "reopen_criteria": [
        "Sete dias consecutivos sem nova erosao nas cabeceiras da passarela",
        "Vistoria verificada pela coordenacao apos primeira semana de fluxo reduzido"
      ],
      "reopen_checklist_refs": ["obs_synth_0081", "mnt_synth_0042"],
      "next_review_at": "2026-12-07T14:00:00Z"
    },
    "public_visibility": {
      "mode": "visible_full",
      "public_notice_text": "Atrativo em recuperacao controlada com visita reduzida.",
      "expose_expected_reopen": true,
      "allow_hub_redirect": false
    },
    "source": "hub"
  }
}
```

#### Exemplo 5 — Request `workflow.declare_interest` (registro de desinteresse comunitário / descanso do local)

```json
{
  "schema_version": "1.0.0",
  "command": "workflow.declare_interest",
  "idempotency_key": "1c2d3e4f-0305-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_coord01",
  "device_id": "dev_synth_hub02",
  "occurred_at": "2026-12-02T14:00:00Z",
  "payload": {
    "place_id": "plc_synth04",
    "base_version": 2,
    "status": "unwilling",
    "conditions": null,
    "observation_ref": "obs_synth_0094",
    "community_minutes_ref": "ATA-ASCOFAGAITA-2026-12-SINT",
    "valid_until": "2027-03-02T14:00:00Z",
    "notes": "Associacao deliberou descanso voluntario da prainha durante periodo de cheia e colheita familiar.",
    "source": "hub"
  }
}
```

#### Exemplo 6 — Request `workflow.reopen` (`coordenador` conclui recuperação e retorna a `open`)

```json
{
  "schema_version": "1.0.0",
  "command": "workflow.reopen",
  "idempotency_key": "1c2d3e4f-0306-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_coord01",
  "device_id": "dev_synth_hub02",
  "occurred_at": "2026-12-07T15:00:00Z",
  "payload": {
    "place_id": "plc_synth01",
    "base_version": 7,
    "decision_ref": "dec_synth03",
    "acknowledged_criteria_refs": ["obs_synth_0081", "obs_synth_0099", "mnt_synth_0042"],
    "public_visibility": {
      "mode": "visible_full",
      "public_notice_text": null,
      "expose_expected_reopen": false,
      "allow_hub_redirect": true
    },
    "source": "hub"
  }
}
```

#### Exemplo 7 — Response `rejected` (tentativa automática ou sem `decision_log`)

```json
{
  "event_id": "00000000-0000-4000-8000-000000000000",
  "status": "rejected",
  "server_timestamp": "2026-12-07T15:05:00Z",
  "entity": "place_closure_workflow",
  "entity_id": "wf_synth_plc01",
  "version": 8,
  "error": {
    "code": "AUTO_TRANSITION_FORBIDDEN",
    "message": "Transicoes de fechamento ou recuperacao exigem ator humano autorizado; source=sensor e proibido.",
    "details": {
      "source": "sensor",
      "command": "workflow.close"
    }
  }
}
```

---

## 7. Consultas de resultado e reconciliação offline (F3/F4)

Conformes à regra 2 de [`events/README.md`](./events/README.md) §1 e
[`monitoring-session.md`](./monitoring-session.md) §7:

| Consulta prevista | Uso | Escopo mínimo |
|---|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry em memória (F3) — retorna confirmação original | `actor_id + device_id` |
| `GET /v1/place_workflows?place_id={p}` | Reconciliação pós-restart (F4) pela chave natural `place_id` e verificação de `version` antes de novo comando | `operador` (`atr`, somente `state` + `public_visibility.mode`), `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/place_workflows?state={s}` | Fila de atrativos em `paused`, `closed` ou `recovering` com revisões vencidas (`expected_review_at < now_utc`) | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/place_workflows/{workflow_id}/history` | Série cronológica completa de transições e retificações do atrativo | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/public/places/{place_id}/profile` | Leitura pública (`public-place-content.md` §11) já filtrada por `public_visibility.mode` e precedência CLPI (`AUD-5`) | `turista`, `display_tv`, `agencia_guia` |

---

## 8. Autorização por papel e projeções por audiência

### 8.1 Autorização por papel (`ACCESS_MATRIX.md` §1, §3 + extensão CLPI `AUD-5`)

| Papel | `workflow.pause` / `.resume` | `workflow.close` / `.start_recovery` / `.reopen` | `workflow.set_visibility` | `workflow.declare_interest` | `workflow.correct` | Leitura |
|---|---|---|---|---|---|---|
| `operador` | — (`FORBIDDEN_ROLE` 403; aciona via `incident.report`) | — (`FORBIDDEN_ROLE` 403) | — | — | — | `atr` (`state`, `public_visibility.mode` e avisos ativos) |
| `gerente` | `emp` (pausas operacionais curtas e retomada se não houver `temporary_closure` / `critical`) | — (`FORBIDDEN_ROLE` 403 — alinhado a `ACCESS_MATRIX.md` §3 e #119 §7.1) | `emp` (apenas durante `paused` próprio, sem violar trava CLPI) | `emp` (declara `visitation_interest`; entra `unverified` até conferência da coordenação) | — | `emp` operacional (sem notas privadas de veto comunitário alheias) |
| `coordenador` | `ter` | `ter` (com `decision_ref` válido) | `ter` (sujeito à trava absoluta `AUD-5`) | `ter` (declara e verifica `verification_status="verified"`) | `ter` | `ter` completo |
| `pesquisador` | — | — | — | — | — | Apenas projeção `pesquisa` minimizada (§8.2) |
| `admin` | `ter` | `ter` (com `decision_ref` válido) | `ter` (sujeito à trava absoluta `AUD-5`) | `ter` | `ter` | `ter` + auditoria |
| `agencia_guia`, `display_tv`, `turista` | — | — | — | — | — | **Nenhum acesso** ao workflow interno (**N3, N6, N7**); consomem apenas projeção `publico` de §4 |

> **Governança resolvida (#170, 2026-12-18):** escrita territorial de
> `coordenador`/`admin` neste contrato está incorporada a
> `ACCESS_MATRIX.md` §3 (emenda #170, base `main @ 6aab905`; negativos
> N11/N12, testes T11/T12). Autoriza o desenho da implementação; a
> imposição em `POST /v1/commands` é tarefa própria verificável.

> **`workflow.initialize`:** somente `coordenador` (`ter`) ou `admin` (`ter`),
> porque cria o baseline governado do agregado com interesse declarado e
> visibilidade inicial explícitos. Não é uma transição operacional de rotina e
> rejeita `WORKFLOW_ALREADY_INITIALIZED` quando o singleton do `place_id` já existe.

> **Nota sobre `lideranca_comunitaria` (`AUD-5`):** a migração `AUD-5`
> ([`community-clpi-vault.md`](./community-clpi-vault.md) §1.1) introduziu o
> papel `lideranca_comunitaria` no PocketBase para deliberações CLPI. Enquanto a
> revisão formal da [`ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13) não
> incorporar explicitamente o novo papel no plano de comandos v1, registros de
> interesse comunitário (`community_minutes_ref`) são formalizados no workflow
> por `coordenador` (com `declared_by_role="lideranca_comunitaria"`) ou
> diretamente por `lideranca_comunitaria` no escopo da própria associação após
> consolidação na matriz.

### 8.2 Projeções por audiência e minimização LGPD (`data-dictionary.md`)

| Audiência | Recebe | Exclui obrigatoriamente |
|---|---|---|
| **Operacional / Coordenação** | Entidade `place_closure_workflow` completa, `recovery_plan`, `public_visibility`, `visitation_interest`, histórico de eventos, `active_decision_ref` e `supporting_refs` | — |
| **Pesquisa** (`data-dictionary.md` §6, §7.1) | Séries históricas anonimizadas/agregadas por `place_id` × período: `state`, `closure_reason_kind`, `recovery_mode`, `allowed_visitors`, `effective_from`, duração de fechamento/recuperação, e contagem agregada de períodos por status de interesse (com `k_min` e respeito a sigilo CLPI) | `reason`, `public_notice_text`, `reopen_criteria`, `conditions`, `notes`, `actor_id`, `device_id`, `idempotency_key`, `informed_by`, `verified_by`, `decided_by`, `configured_by`, `declared_by`, `community_minutes_ref` |
| **Pública (`display_tv`, `turista`, `agencia_guia`)** | Apenas `public_place_profile` filtrado conforme §4.2 e §4.3 (`operating_state`, `reason_kind`, `public_notice_text` verificado, e `expected_reopen_at` somente se `expose_expected_reopen=true`) | **Sempre** exclui `visitation_interest.status` bruto (`willing`/`conditional`/`unwilling`), `conditions`, `notes`, `active_decision_ref`, `supporting_refs`, `actor_id`, `device_id`, `recovery_plan` interno e qualquer detalhe quando `mode = "suppressed_community_protection"` |

---

## 9. Relação com o baseline legado, adendo à taxonomia, fora de escopo e validação

### 9.1 Baseline legado (`PocketBase` + `Hive`)

- Na collection `places` do PocketBase atual
  ([`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)), existem apenas
  `status ∈ {pending, approved, rejected, active, archived}` e os campos CLPI
  da `AUD-5` (`requires_community_approval`, `community_approval_status`,
  `public_layer_visibility`).
- **Mapeamento legado → canônico:**
  - `places.status = "active"` corresponde à condição de base para o workflow
    operar em `open` / `paused` / `recovering`;
  - `places.status ∈ {pending, rejected, archived}` impede operação turística e
    corresponde a inativo (`closed` / não publicado);
  - Não existem no PocketBase atual os estados `paused` nem `recovering`, nem
    histórico dedicado de `visitation_interest` ou `public_visibility.mode` por
    estado — essa lacuna fica registrada como **gap** entre o legado e a API v1
    alvo (scaffold #116).
- Nenhuma collection PocketBase nem código Dart/Next.js é alterado por esta
  especificação.

### 9.2 Adendo à taxonomia (`events/README.md`)

`events/README.md` (#97) registrou `decision_log` (§2.10, epic #9) indicando que
a máquina de estados de fechamento/recuperação seria detalhada na tarefa 9.3.
Seguindo o mesmo expediente de adendo adotado em [`receipt.md`](./receipt.md)
§10, [`environmental-indicators.md`](./environmental-indicators.md) §11,
[`maintenance-events.md`](./maintenance-events.md) §9.2 e
[`incident-decision-events.md`](./incident-decision-events.md) §8.6, este
contrato registra a entidade derivada `place_closure_workflow` com os eventos
`workflow.initialized`, `workflow.paused`, `workflow.resumed`, `workflow.closed`,
`workflow.recovery_started`, `workflow.reopened`, `workflow.visibility_updated`,
`workflow.interest_declared`, `workflow.corrected` (e alertas temporais
operacionais `workflow.pause_expired` / `workflow.interest_review_due`) sob o
envelope aprovado em `command-envelope.schema.json`.

### 9.3 Fora de escopo

- Implementação de API v1 (`/v1/commands`, `/v1/place_workflows`, views
  PostgreSQL — depende do scaffold #116), UI no app Flutter ou telas no `hub/`.
- Alteração de collections PocketBase legadas (`places`, `visits`,
  `place_visits`, `reservations`, `community_approvals`).
- Validação comunitária/territorial em campo e instrumentos ambientais reais —
  permanecem `#manual` (epic #9, `EPIC_DECOMPOSITION.md` §6).
- Cartografia/DRP — domínio separado (`AGENTS.md`).

### 9.4 Plano de validação e conferência de aceite (#120)

1. **Critérios de aceite da issue #120:**
   - **Toda transição com papel autorizado e decisão registrada:** coberto no §1,
     §2, §3.3 e §8.1 (`workflow.close`, `workflow.start_recovery` e
     `workflow.reopen` exigem `coordenador`/`admin` + `decision_ref` válido e
     verificado; `workflow.pause`/`resume` delimitados por papel e prazo;
     salvaguarda anti-automação no §1.2 e rejeição `AUTO_TRANSITION_FORBIDDEN`).
   - **Visibilidade pública configurável por estado:** coberto no §4 (4 modos
     explícitos, matriz por estado, precedência absoluta da trava CLPI `AUD-5`,
     mapeamento sem quebra para `public-place-content.md` §4).
   - **Registro do interesse do local em visitação:** coberto no §5 (integração
     entre `visitation_interest` de #94, `interest_gate` de #90, ata CLPI `AUD-5`
     e bloqueio explícito `COMMUNITY_INTEREST_UNWILLING` contra reabertura não
     consentida).
2. **Validação sintática do envelope:** todos os 7 JSONs inline do §6.2 validam
   contra `docs/contracts/schema/command-envelope.schema.json` (JSON Schema
   Draft 2020-12).
3. **Revisão documental:** links locais resolvidos no checkout, zero erro de
   whitespace (`git diff --check`), nenhum segredo ou PII real, alteração
   estritamente dentro de `docs/contracts/closure-workflow.md`.
