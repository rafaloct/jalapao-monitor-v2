# Contrato canônico — limite operacional e indicadores ambientais

- **Status:** `PROPOSED` — recorte do epic
  [#9](https://github.com/rafaloct/jalapao-monitor-v2/issues/9) (tarefa 9.1 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#94](https://github.com/rafaloct/jalapao-monitor-v2/issues/94).
- **Escopo:** o **catálogo `environmental_indicator`**, a entidade
  **`environmental_observation`** (medição/declaração ambiental — taxonomia
  §2.7) e a entidade **`operational_limit`** (limite administrativo de
  visitação) — campos, comandos `indicator.define`/`indicator.retire`,
  `observation.record`/`observation.correct`, `limit.define`/`limit.correct`,
  consultas, projeções e a **salvaguarda anti-automação** (§10). Cobre
  **monitoramento turístico** apenas.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  taxonomia de eventos em [`events/README.md`](./events/README.md) (#97) e
  matriz de acesso aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)). Nenhuma API
  implementada — este documento é especificação.
- **Exemplos:** payloads inline — identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Limite operacional × capacidade ambiental — a separação fundamental

Este contrato existe porque dois conceitos distintos são frequentemente
confundidos — e a confusão é risco de governança (epic #9; `AGENTS.md`:
"Limite operacional não equivale a capacidade ambiental"):

| | **Limite operacional** | **Capacidade ambiental** |
|---|---|---|
| O que é | Parâmetro **administrativo** de operação: quantas pessoas o atrativo admite simultaneamente/por dia, por decisão humana com fonte declarada | Avaliação **ecológico-social**: quanto uso o ambiente suporta sem degradação inaceitável — determinada por estudo, método e decisão institucional (Bollenbach 2024; Putjorn 2025, ver [`../research/LITERATURE_MAP.md`](../research/LITERATURE_MAP.md)) |
| Quem define | Humano autorizado via `decision_log` (`kind=limit_change`, taxonomia §2.10) | Avaliação técnica externa + deliberação institucional — nunca um campo calculado |
| No sistema | Entidade `operational_limit` (§5) | **Não existe como dado** — §10 |
| Vigência | `effective_from`/`effective_until` explícitos | Prazo do estudo que a avalia, fora do sistema |
| Evolui como | `limit.defined`/`limit.superseded` com `decision_ref` | Reavaliação técnica — pode **subsidiar** uma decisão de limite, nunca produzi-la |

Regras derivadas:

1. `"capacidade ambiental"`, `"capacidade de carga"` e cognatos **nunca**
   aparecem como campo armazenado, saída de API, rótulo público ou nome de
   enum. `operational_limit` é o único conceito de teto do sistema.
2. `operational_limit` **nunca é derivado** de indicadores nem de fluxo.
   Observações informam humanos; a única ponte indicador→limite é o
   `decision_log` humano referenciado em `decision_ref` (§5).
3. Todo `operational_limit` carrega `source_kind` + `decision_ref` — limite
   sem origem humana declarada **não pode existir** (§5, §10-S3).
4. Projeções públicas rotulam o teto como **"limite de visitação"** —
   nunca "capacidade" (§8).
5. Nenhum modelo/IA converte parâmetro operacional em capacidade de carga
   (salvaguarda do epic #9); o gate de dados da #12 herda esta proibição
   (§10-S6).

## 2. Catálogo `environmental_indicator` — definição de indicador

Recurso criado por `indicator.define`; `entity` do envelope de resposta =
`"environmental_indicator"`. É o **dicionário controlado** das métricas
ambientais: toda `environmental_observation` referencia um indicador
definido. Classe de dados: **`operacional`** — metadado de catálogo, sem
`pii` (matriz §2).

Cada indicador declara **obrigatoriamente** os cinco eixos do aceite —
fonte, unidade, validade, responsável e instrumento — mapeados assim:

| Eixo (aceite) | Campo(s) do contrato |
|---|---|
| Fonte | `instrument` — categoria da origem do valor (instrumento de campo, laudo, declaração do gestor, relato comunitário, órgão externo, pesquisa) + `responsible_role` (quem informa). O canal de emissão técnico é o `payload.source` do envelope |
| Unidade | `unit` ⊕ `scale` (exatamente um) |
| Validade | `validity` (+ `cadence` esperada) → `valid_until` por observação |
| Responsável | `responsible_role` (+ `responsible_ref` por observação) |
| Instrumento | `instrument_ref` — instrumento/método concreto quando houver (modelo do medidor, nº do laudo, instrumento de pesquisa); `null` é legítimo em `declared`, cuja fonte é a própria declaração |

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `indicator_id` | string (`ind_*`) | sim (servidor) | ID opaco e imutável; `entity_id` do envelope |
| `key` | string `snake_case` | sim | Nome canônico da métrica; único por `scope + place_id` |
| `scope` | enum | sim | `territory` (aplicável a qualquer `place_id`) \| `place` (restrito a `place_id`) |
| `place_id` | string \| null | condicional | Obrigatório quando `scope=place`; `null` em `territory` |
| `domain` | enum | sim | `water` \| `waste` \| `erosion` \| `trail` \| `access` \| `social` \| `safety` |
| `label` | string | sim | Nome de exibição pt-BR (ex.: `"Turbidez da água"`) |
| `unit` | string | condicional | Unidade explícita da medida (ex.: `"cm"`, `"NTU"`, `"kg"`). Obrigatório **ou** `scale` — nunca ambos, nunca nenhum |
| `scale` | enum ordenado | condicional | Escala ordinal declarada: `none\|low\|moderate\|severe`, `adequate\|attention\|inadequate`, `open\|restricted\|closed`, `normal\|restricted\|interrupted`, `willing\|conditional\|unwilling`, `favorable\|neutral\|unfavorable` — a escala usada é a declarada no indicador |
| `value_kind` | enum | sim | `measured` (instrumento produz o número) \| `observed_scale` (inspeção humana em escala declarada) \| `declared` (declaração de responsável — sem medição) — **distinção medido × declarado é obrigatória** (taxonomia §2.7) |
| `instrument` | enum | sim | **Instrumento/método que produz o valor:** `field_instrument` (régua, turbidímetro, sensor) \| `lab_analysis` (laudo laboratorial) \| `operator_visual` (inspeção do operador) \| `manager_declaration` (declaração do gestor/local) \| `community_report` (relato comunitário) \| `external_agency` (órgão externo: NATURATINS, ICMBio, vigilância) \| `survey` (instrumento de pesquisa estruturado) |
| `instrument_ref` | string \| null | não | Modelo/método livre (ex.: `"turbidímetro portátil mod. X"`, `"laudo nº 2026-041"`); texto operacional — `pii`-adjacente (matriz §2) |
| `responsible_role` | enum | sim | **Responsável** por informar: `operador` \| `gerente` \| `coordenador` \| `pesquisador` \| `externo` — papel da matriz #13 ou agente externo declarado |
| `verification` | enum | sim | **Quem verifica:** `none` (registro aceito como informado) \| `peer` (segundo operador/gerente confere) \| `coordinator` (coordenação confere antes de `verified`) |
| `validity` | ISO 8601 duration | sim | **Validade** padrão da observação (ex.: `PT24H`, `P30D`) — `valid_until` computado no registro salvo override justificado (§4) |
| `cadence` | ISO 8601 duration | não | Periodicidade esperada de coleta — métrica de completude (spec 11.3), não obrigação automática |
| `visibility` | set de enum | sim | **Quem visualiza** — subconjunto de `operacional`, `coordenacao`, `pesquisa`, `publico`. Default `operacional+coordenacao`; `publico` só declarado explicitamente (§8) |
| `state` | enum | sim (servidor) | `active` \| `retired` — §6.2 |
| `notes` | string \| null | não | Notas do catálogo — `pii`-adjacente |

Imutáveis após `active`: `key`, `scope`, `place_id`, `domain`, `unit`,
`scale`, `value_kind` — mudança de unidade/escala é **novo indicador**
(retire + define), nunca edição silenciosa: a série histórica não pode ter
sua unidade reescrita.

## 3. Catálogo inicial proposto

Semente alinhada ao modelo do epic #9 (água, resíduos, erosão, trilha,
acesso, interesse do local). Cada linha declara os cinco eixos do §2 — a
coluna `instrument` traz a **fonte** (categoria da origem; o método
concreto entre parênteses é o `instrument_ref` típico) — mais
`verification` e `visibility`:

| `key` | `domain` | `unit`/`scale` | `value_kind` | `instrument` (fonte) | `responsible_role` | `verification` | `validity` | `visibility` |
|---|---|---|---|---|---|---|---|---|
| `water_level` | water | `cm` | measured | field_instrument (régua/sensor) | operador | none | `PT24H` | operacional |
| `water_clarity` | water | `NTU` | measured | field_instrument (turbidímetro) | operador | peer | `PT24H` | operacional+coordenacao |
| `bathing_water_quality` | water | `adequate\|attention\|inadequate` | measured | lab_analysis (laudo de balneabilidade) | externo | coordinator | vigência do laudo (`valid_until` do payload) | coordenacao+pesquisa |
| `waste_accumulation` | waste | `none\|low\|moderate\|severe` | observed_scale | operator_visual (inspeção; pesagem entra como `instrument_ref`) | gerente | peer | `P7D` | operacional+coordenacao |
| `trail_erosion` | erosion | `none\|low\|moderate\|severe` | observed_scale | operator_visual/external_agency | coordenador | coordinator | `P30D` | coordenacao+pesquisa |
| `trail_condition` | trail | `open\|restricted\|closed` | observed_scale | operator_visual/external_agency | coordenador | coordinator | `P14D` | coordenacao+publico |
| `access_condition` | access | `normal\|restricted\|interrupted` | declared | community_report/manager_declaration | gerente | coordinator | `P7D` | coordenacao+publico |
| `visitation_interest` | social | `willing\|conditional\|unwilling` | declared | manager_declaration (interesse do local em receber visitação) | gerente | coordinator | `P90D` | coordenacao |
| `resident_perception` | social | `favorable\|neutral\|unfavorable` | declared | survey (instrumento estruturado — Tee 2025) | pesquisador | coordinator | `P180D` | pesquisa |

O catálogo é extensível por `indicator.define`; indicador novo sem os cinco
eixos declarados é rejeitado na validação do payload.

## 4. Entidade `environmental_observation` — medição/declaração registrada

Recurso criado por `observation.record`; `entity` =
`"environmental_observation"`, evento `observation.recorded` (taxonomia
§2.7). Classe de dados: `operacional`/`pesquisa` conforme `visibility` do
indicador.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `observation_id` | string (`obs_*`) | sim (servidor) | `entity_id` do envelope |
| `indicator_ref` | string | sim | `indicator_id` `active`; `scope=place` exige `place_id` coincidente — senão `INDICATOR_SCOPE_MISMATCH` (409) |
| `place_id` | string | sim | Atrativo observado |
| `session_id` | string \| null | não | Sessão de monitoramento quando registrada dentro de uma; `null` em coleta fora de sessão (laudo, inspeção territorial) |
| `value` | number \| string | sim | Número (quando `unit`) ou valor da `scale` declarada — divergente rejeita `VALUE_KIND_MISMATCH` (422) |
| `unit` | string | sim (servidor) | Cópia **congelada** da `unit`/`scale` do indicador no instante do registro — a série preserva a unidade original mesmo se o indicador for aposentado |
| `value_kind` | enum | sim (servidor) | Copiado do indicador — **obrigatório distinguir medido de declarado** em toda leitura |
| `instrument` | enum | sim (servidor) | Copiado do indicador |
| `instrument_ref` | string \| null | não | Instrumento efetivamente usado, se mais específico que o do catálogo |
| `responsible_role` | enum | sim | Copiado/compatível com o indicador |
| `responsible_ref` | string \| null | não | **Quem informa** quando não é o `actor_id` — referência opaca (órgão, laudo, pessoa institucional); nunca PII de turista |
| `observed_at` | RFC 3339 UTC | sim | Momento da observação declarado pelo cliente — verdade temporal do registro é `server_timestamp`, mas `observed_at` ancora a validade |
| `valid_from` | RFC 3339 UTC | sim (servidor) | `= observed_at` |
| `valid_until` | RFC 3339 UTC | sim (servidor) | `valid_from + indicator.validity`; aceita override do payload quando o instrumento traz vigência própria (laudo de balneabilidade) |
| `verification_status` | enum | sim (servidor) | `unverified` \| `verified` — nasce `unverified`; `verified` exige `verified_by` (§6.4) |
| `verified_by` | string \| null | condicional | `actor_id` do verificador, obrigatório quando `verification_status=verified` e `indicator.verification≠none` |
| `evidence_ref` | string \| null | não | Referência opaca a evidência documental (laudo, ata). **Nunca** mídia/imagem — fotos dependem do protocolo de privacidade 10.1 |
| `notes` | string \| null | não | Texto livre — `pii`-adjacente (matriz §2) |
| `source` | enum | sim | `payload.source` do envelope (taxonomia §1): `app_tablet` \| `hub` \| `api` \| `import` \| `sensor` \| `public_token` |

**Chave natural:** `indicator_ref + place_id + observed_at` — consultável
por `GET /v1/environmental_observations?place_id=&indicator_ref=` (§7), o
que torna o registro reconciliável pós-restart (F4).

**Validade vencida ≠ apagada:** observação com `valid_until` passado
permanece na série; a projeção "vigente" simplesmente a omite e declara
"sem dado vigente" — nunca extrapola nem exibe dado expirado como atual.

## 5. Entidade `operational_limit` — teto administrativo de visitação

Recurso criado por `limit.define`; `entity` = `"operational_limit"`.
Classe de dados: `operacional` (projeção pública restrita — §8).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `limit_id` | string (`lim_*`) | sim (servidor) | `entity_id` do envelope |
| `place_id` | string | sim | Atrativo limitado |
| `kind` | enum | sim | `simultaneous_occupancy` (pessoas na área) \| `simultaneous_water` (banhistas na água — fervedouros) \| `daily_entries` \| `group_size_max` \| `queue_max` \| `cycle_minutes` (permanência máxima por ciclo) — extensível por revisão do contrato |
| `value` | integer >0 | sim | Teto declarado |
| `unit` | enum | sim | `pax` \| `entries` \| `minutes` — unidade operacional explícita |
| `source_kind` | enum | sim | **Fonte do limite:** `legal_instrument` (plano de manejo, portaria, licença) \| `safety_rule` \| `manager_policy` (regra do empreendimento) \| `operational_practice` (prática histórica) \| `research_recommendation` (recomendação de estudo — **não é capacidade**, ver §10-S5). O enum **não contém** `computed`/`automatic`/`ml_derived` — tentativa rejeita `LIMIT_SOURCE_FORBIDDEN` (422) |
| `basis_ref` | string \| null | condicional | Instrumento de origem (nº de portaria, ata, documento, DOI do estudo). **Obrigatório** quando `source_kind=legal_instrument` ou `research_recommendation` |
| `decision_ref` | string | sim | Referência ao `decision_log` (`kind=limit_change`, taxonomia §2.10 — contrato detalhado na tarefa 9.2) que instituiu o limite. **Inexistência do log é a própria proibição da salvaguarda** — rejeita `LIMIT_MISSING_DECISION` (409) |
| `responsible` | string | sim | **Responsável/decisor** — `actor_id` do `decision_log` referenciado |
| `informed_by` | string[] | não | Referências que subsidiaram a decisão (`obs_*`, laudos, estudos) — trilha informa→decide |
| `effective_from` | RFC 3339 UTC | sim | Início da vigência |
| `effective_until` | RFC 3339 UTC \| null | não | Fim da vigência; `null` = vigente até decisão posterior |
| `state` | enum | sim (servidor) | `active` \| `superseded` \| `expired` — §5.1 |
| `notes` | string \| null | não | `pii`-adjacente |

**Chave natural:** `place_id + kind` → **no máximo um `active` por tipo
por atrativo**. `limit.define` sobre chave com limite ativo emite
`limit.superseded` (no antigo) + `limit.defined` (no novo) — a série de
limites é histórico imutável, nunca sobrescrita.

### 5.1 Máquina de estados e snapshot de admissão

```
               limit.define                limit.define (mesmo place+kind)
 (decision_log ─────────→ active ────────────────────────────┐
  registrado)              │    limit.superseded (antigo)    │
                           │    limit.defined    (novo)     ▼
                           │                               active (novo)
                           │ effective_until atingido
                           ▼
                         expired (terminal — detectado na projeção vigente)
```

- `expired` é transição temporal detectada pelo servidor ao servir a
  projeção vigente — evento `limit.expired` é emitido na detecção; enquanto
  não detectado, o limite consta `active` com `effective_until` passado e a
  projeção vigente o omite.
- **Suspensão por fechamento temporário** é domínio do workflow de
  fechamento (tarefa 9.3) — o limite permanece `active`; o atrativo é que
  fecha. Não existe `limit.suspend` neste contrato.
- **Snapshot de admissão (baseline preservado):** o legado já grava
  `visits.capacity_limit` por admissão. No canônico, eventos de admissão
  (`visit.*`, taxonomia §2.2) carregam `limit_ref` + `limit_value` do
  `operational_limit` vigente — a trilha mostra **sob qual teto** cada
  entrada ocorreu.

## 6. Comandos (envelope de `monitoring-session.md` §1–§3)

### 6.1 `indicator.define` — definir indicador do catálogo

```json
"payload": {
  "key": "trail_condition",
  "scope": "territory",
  "place_id": null,
  "domain": "trail",
  "label": "Condição da trilha",
  "scale": "open|restricted|closed",
  "value_kind": "observed_scale",
  "instrument": "operator_visual",
  "instrument_ref": null,
  "responsible_role": "coordenador",
  "verification": "coordinator",
  "validity": "P14D",
  "visibility": ["operacional", "coordenacao", "publico"],
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | ator autorizado (§9); os cinco eixos presentes (`unit`⊕`scale`, `value_kind`, `instrument`, `responsible_role`, `validity`) |
| Chave natural | `scope + place_id + key` → `INDICATOR_KEY_EXISTS` (409) se `active` igual |
| Transição | cria `environmental_indicator(state=active)`; emite `indicator.defined` |
| Conflitos | `INDICATOR_KEY_EXISTS` (409); `FORBIDDEN_SCOPE` (403) |

### 6.2 `indicator.retire` — aposentar indicador

```json
"payload": { "indicator_ref": "ind_synth07", "reason": "escala substituida por nova versao" }
```

| Aspecto | Regra |
|---|---|
| Transição | `active → retired` (terminal); emite `indicator.retired`. A série de observações **permanece** — a unidade congelada (§4) preserva a leitura histórica |
| Efeito | `observation.record` para indicador `retired` rejeita `INDICATOR_RETIRED` (409) |

### 6.3 `observation.record` — registrar observação

```json
"payload": {
  "indicator_ref": "ind_synth07",
  "place_id": "plc_synth03",
  "session_id": null,
  "value": "restricted",
  "instrument_ref": "inspecao de rotina 2026-11-20",
  "responsible_role": "coordenador",
  "responsible_ref": "equipe-territorial-synth",
  "observed_at": "2026-11-20T14:00:00Z",
  "valid_until": null,
  "evidence_ref": null,
  "notes": "passarela com tabuas soltas no km 2",
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `indicator_ref` `active` e escopo compatível; `place_id` autorizado ao ator; `responsible_role` compatível com o indicador |
| Chave natural | `indicator_ref + place_id + observed_at` — reconciliação F4 por §7 antes de regravar |
| Transição | cria `environmental_observation(verification_status=unverified)` com `unit`/`value_kind`/`instrument` congelados do indicador e `valid_until` computado; emite `observation.recorded` |
| Sem efeito automático | `observation.recorded` **nunca** altera `operational_limit`, `state` de atrativo ou projeção de status — §10-S4 |
| Conflitos | `INDICATOR_NOT_FOUND` (404); `INDICATOR_RETIRED` (409); `INDICATOR_SCOPE_MISMATCH` (409); `VALUE_KIND_MISMATCH` (422); `FORBIDDEN_PLACE` (403) |

### 6.4 `observation.correct` — correção auditável e verificação

Correção é evento compensatório (padrão `session.correct`). O mesmo verbo
serve à **verificação**: `field: "verification_status", value: "verified"`
com `verified_by` registrado — verificar não edita a observação, anexa
estado.

```json
"payload": { "supersedes_event_id": "evt_synth88", "field": "verification_status", "value": "verified", "reason": "conferido em inspecao conjunta" }
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | `value`, `valid_until`, `instrument_ref`, `evidence_ref`, `notes`, `verification_status` |
| Não corrigíveis | `indicator_ref`, `place_id`, `observed_at`, `unit`, `value_kind` — erro neles = nova observação (a anterior permanece como trilha) |
| Verificação | `verified` exige ator com papel verificador declarado em `indicator.verification` (`peer` ou `coordinator`) — `FORBIDDEN_VERIFICATION` (403) |

### 6.5 `limit.define` — instituir/alterar limite operacional

```json
"payload": {
  "place_id": "plc_synth03",
  "kind": "simultaneous_water",
  "value": 12,
  "unit": "pax",
  "source_kind": "legal_instrument",
  "basis_ref": "portaria-synth-2026-014",
  "decision_ref": "dec_synth21",
  "responsible": "usr_synth_coord",
  "informed_by": ["obs_synth30"],
  "effective_from": "2026-12-01T03:00:00Z",
  "effective_until": null,
  "notes": null,
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `decision_ref` aponta `decision_log` `kind=limit_change` existente do escopo compatível; `basis_ref` presente quando `source_kind` o exige; ator com papel decisor (§9) |
| Chave natural | `place_id + kind` — limite `active` existente é `superseded` atomicamente na aplicação |
| Transição | cria `operational_limit(state=active)`; emite `limit.defined` (+ `limit.superseded` no antigo, se houver) |
| Salvaguarda | `decision_ref` ausente/inválido/não-`limit_change` → `LIMIT_MISSING_DECISION` (409); `source_kind` fora do enum ou `computed`-like → `LIMIT_SOURCE_FORBIDDEN` (422) — **rejeições nomeadas tornam a salvaguarda testável** |
| Conflitos | `LIMIT_MISSING_DECISION` (409); `LIMIT_SOURCE_FORBIDDEN` (422); `LIMIT_BASIS_REQUIRED` (422); `FORBIDDEN_PLACE` (403); `PLACE_INACTIVE` (409) |

### 6.6 `limit.correct` — correção auditável

```json
"payload": { "supersedes_event_id": "evt_synth91", "field": "basis_ref", "value": "portaria-synth-2026-015", "reason": "numero de portaria digitado errado" }
```

| Aspecto | Regra |
|---|---|
| Corrigíveis | `basis_ref`, `informed_by`, `effective_until`, `notes` |
| Não corrigíveis | `place_id`, `kind`, `value`, `unit`, `source_kind`, `decision_ref`, `responsible` — mudança de teto é **nova decisão** (`limit.define`), nunca emenda silenciosa |

## 7. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/environmental_indicators?place_id={p}&state=active` | Catálogo vigente por atrativo/território |
| `GET /v1/environmental_observations?place_id={p}&indicator_ref={i}` | Série do indicador — chave natural, reconciliação F4 |
| `GET /v1/environmental_observations/latest?place_id={p}` | Última observação **vigente** por indicador (read model) |
| `GET /v1/operational_limits?place_id={p}&state=active` | Limites vigentes — chave natural `place_id+kind`, reconciliação antes de `limit.define` |
| `GET /v1/operational_limits/{limit_id}` | Estado corrente + `version` |

## 8. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `notes`,
`reason`, `responsible_ref`) só no stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `indicator.*`, `observation.*`, `limit.*` completos + snapshots | — |
| Pública (TV/QR/PWA — consumida pelo contrato 7.1) | Indicadores com `visibility∋publico`: `label`, `value`/`scale`, `valid_until`, `domain`. Limite: `label` fixo **"limite de visitação"** + `value`+`unit` | `responsible*`, `evidence_ref`, `notes`, `decision_ref`, `basis_ref`, `actor_id`, `device_id`, indicadores sem `publico`, **qualquer rótulo "capacidade"** |
| Pesquisa | Séries de observações e histórico de limites com `source_kind`, `domain`, unidades — agregáveis por período/atrativo | `notes`, `responsible_ref`, `actor_id`, `device_id`, `evidence_ref` |
| Coordenação | Tudo + vínculo `decision_ref → decision_log` | — |

## 9. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `indicator.define/retire` | `observation.record` | `observation.correct` | `limit.define` | `limit.correct` | leitura |
|---|---|---|---|---|---|---|
| Operador | — | atr — indicadores `responsible_role=operador` | não | não | não | seu atrativo |
| Gerente | — | emp — `manager_declaration` | não | emp — só `manager_policy`/`safety_rule`/`operational_practice` com `decision_ref` próprio (`scope=place`) | não | seu empreendimento |
| Coordenador | ter | ter | sim (verificação `coordinator`) | ter — qualquer `source_kind` | sim | território |
| Pesquisador | — | ter — indicadores `responsible_role=pesquisador` | não | não | não | visões `pesquisa` |
| Admin técnico | ter | — | sim | ter | sim | tudo + auditoria |

`agencia_guia`, `display_tv`, `turista`: nenhum comando — apenas projeção
pública §8. Agente externo (`externo`) não é papel autenticado: quem
registra é `coordenador`/`admin` com `responsible_role=externo` +
`responsible_ref` apontando a origem (laudo, órgão).

## 10. Salvaguarda anti-automação — o núcleo do contrato

Regras verificáveis (aceite da #94):

| # | Regra | Verificação |
|---|---|---|
| S1 | Nenhuma entidade, campo, enum, saída ou rótulo usa `capacity*`/`capacidade*`/`carrying_capacity`. `operational_limit` é o único teto; rótulo público fixo "limite de visitação" | Grep do contrato + revisão de projeções §8 |
| S2 | `source_kind` não contém `computed`/`automatic`/`ml_derived`; tentativa rejeita `LIMIT_SOURCE_FORBIDDEN` (422) | Caso de teste na implementação |
| S3 | `decision_ref` obrigatório apontando `decision_log(kind=limit_change)` — `LIMIT_MISSING_DECISION` (409). Nenhum limite nasce de pipeline, job, agregação ou evento de indicador | Caso de teste + revisão de código |
| S4 | `observation.recorded` não produz efeito automático sobre limite, status ou projeção — ponte única é decisão humana | Revisão de transições §6.3 |
| S5 | `research_recommendation` exige `basis_ref` (o estudo) e `decision_ref` (o humano que adotou) — registrar recomendação ≠ adotar limite | Validação de payload §6.5 |
| S6 | Modelos/IA (#12) leem observações e limites como **dados**; nenhum artefato de IA emite limite nem rótulo de capacidade — o gate de dados (tarefa 12.1) reprova violações S1–S5 | Cross-ref na spec `ai-data-gate.md` |
| S7 | Campos legados `places.capacity_total` e `visits.capacity_limit` leem-se canonicamente como **`operational_limit`** — renomeação semântica neste contrato; projeções futuras (7.1/#90) não exibem o termo "capacidade" | §11 + conferência #90 |

**Checklist da salvaguarda (revisão doc — aceite):**

- [ ] Todo `operational_limit` tem `decision_ref` + `source_kind` (S3, S2)
- [ ] Nenhum campo permite leitura automática como capacidade de carga (S1–S6)
- [ ] Todo indicador declara fonte, unidade, validade, responsável e
      instrumento (§2–§3)
- [ ] `value_kind` distingue medido × declarado em toda observação (§4)
- [ ] Separação limite operacional × capacidade ambiental explícita (§1)
- [ ] Projeções públicas nunca exibem limite como "capacidade" (§8, S1)

## 11. Relação com o baseline legado (sem migração aqui)

| Legado | Leitura canônica | Observação |
|---|---|---|
| `places.capacity_total` (classe `publico` na matriz §2) | `operational_limit(kind=simultaneous_occupancy)` | **Divergência registrada:** a matriz aprovada expõe "capacidade" como público; este contrato a re-etiqueta como limite operacional. O rótulo público vira "limite de visitação" — ajuste fino de exposição pertence à 7.1 (#90), registrado para a revisão |
| `visits.capacity_limit` | `limit_snapshot` nos eventos de admissão (§5.1) | Mesma semântica — preservada |
| Inexistência de `decision_log` no legado | Limites migrados não terão `decision_ref` válido | Reconciliação exige `decision_log` de regularização por atrativo — trabalho de migração com escopo próprio; **não** se contorna S3 inventando decisão |

Nenhuma collection PocketBase é alterada por este documento; o mapeamento
legado→canônico é tarefa de migração delimitada.

**Adendo à taxonomia:** `events/README.md` (#97) registrou
`environmental_observation` (§2.7) sem as entidades âncora. Este contrato
introduz `environmental_indicator` (eventos `indicator.defined/retired`),
`environmental_observation` (`observation.recorded/corrected`) e
`operational_limit` (`limit.defined/superseded/expired/corrected`) —
formalização do registro fica para a revisão da #94, mesmo procedimento do
adendo de `receipt` (§10 de `receipt.md`).

## 12. Plano de validação

1. Revisão doc: links locais resolvidos; estrutura no padrão
   `monitoring-session.md`/`receipt.md`; zero artefato executável novo.
2. Checklist da salvaguarda §10 conferido item a item contra o texto.
3. Cobertura do aceite: cinco eixos por indicador (§2 tabela + §3
   catálogo); separação explícita §1; proibição de leitura automática §10.
4. Payloads inline seguem o envelope
   `schema/command-envelope.schema.json` (campos do envelope omitidos nos
   exemplos por clareza — `"payload"` é o objeto exibido).
5. Revisão cruzada: epic #9 (modelo, governança, salvaguarda), taxonomia
   §2.7/§2.10, matriz §1–§3, baseline §11.

## 13. Fora de escopo

- `incident_event` e `decision_log` detalhados (tarefa 9.2 —
  `incident-decision-events.md`); `decision_ref` aqui referencia a
  estrutura registrada na taxonomia §2.10.
- Workflow de fechamento temporário/recuperação (9.3) — inclui suspensão
  operacional e visibilidade pública configurável de fechamento.
- Conteúdo público do atrativo (7.1, #90) — consome as projeções §8.
- Validação comunitária/territorial e instrumentos ambientais reais —
  trabalho de campo, `#manual` (decomposição §6).
- Implementação de API, store, dashboards, sensores ou qualquer código;
  alteração das collections PocketBase legadas (§11).
- Cartografia/DRP — domínio separado.
