# Spec — qualidade e completude de dados

- **Status:** `PROPOSED` — recorte do epic
  [#11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11) (tarefa 11.3
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#99](https://github.com/rafaloct/jalapao-monitor-v2/issues/99).
- **Escopo:** as **dimensões de qualidade**, o **catálogo de métricas**
  computáveis sobre os eventos canônicos (por evento, sessão, atrativo e
  território), os **limiares** por escopo e o **formato do relatório**
  `data_quality_report`. Monitoramento turístico apenas — cartografia/DRP é
  domínio separado.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  taxonomia de tipos em [`events/README.md`](./events/README.md) (#97) e
  classes de dados da matriz aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2).
  Nenhuma API implementada — este documento é especificação.
- **Consumidores previstos:** `data-dictionary.md` (11.4),
  `research-export.md` (11.5 — o manifesto carrega `spec_version` e o
  `summary` da janela exportada), `ai-data-gate.md` (12.1 — gate que
  **consome** estes status como pré-condição objetiva) e `PILOT_PLAN.md`
  (15.1 — métricas de etapa mapeadas a `metric_key` desta spec). Regras de
  anomalia por evento (12.3) são complemento reativo: `integ.*` aqui mede a
  **taxa**; lá se define a **reação** caso a caso.
- **Exemplos:** payloads inline — identificadores **sintéticos**.

## 1. Princípios

1. **Toda métrica é função determinística sobre a série de eventos
   canônicos** (envelope + payload, `monitoring-session.md` §1–§3). Nenhuma
   métrica consulta estado fora da série nem estado mutável de projeção —
   a própria série imutável é a entrada auditável e o relatório é
   reproduzível sobre o mesmo recorte (pré-requisito do lineage 11.5).
2. **Dado insuficiente é resultado declarado.** Status
   `insufficient_data` (denominador abaixo do mínimo) e `not_computable`
   (insumo estruturalmente ausente) são explícitos — nunca contam como
   `pass`, nunca como `fail`, e um relatório inconclusivo **não sobe**
   para `healthy` (decomposição §9: "dados insuficientes são bloqueio,
   não autorização").
3. **Tempo verdadeiro é `server_timestamp`.** `occurred_at` (relógio do
   cliente) entra apenas nas métricas de tempestividade §3.3 — durações,
   ordenações e coberturas usam exclusivamente `server_timestamp`
   (taxonomia §1; divergência D4 de `queue-visit.md`).
4. **Qualidade não é capacidade.** Nenhuma métrica lê
   `capacity_snapshot`, `operational_limit` ou fluxo como capacidade de
   carga/capacidade ambiental (AGENTS.md; `environmental-indicators.md`
   §10). Métrica de qualidade mede o **registro**, nunca o ambiente.
5. **Qualidade aprovada não autoriza nada.** `overall=healthy` é insumo
   do gate de IA (12.1) e do go/no-go humano do piloto (15.1) — não é
   licença automática para modelo, decisão ou limite.
6. **O relatório é `operacional` e não carrega PII.** Findings
   referenciam `event_id`/`entity_id` opacos; valores suspeitos de PII
   são sinalizados por campo, nunca copiados (§3.6, §6).
7. **Modo legado é declarado.** Collections PocketBase sem envelope
   (`visits`, `place_visits`, `reservations`) computam um subconjunto
   marcado `input_mode=legacy` — degradação explícita, nunca silenciosa
   (§7).

## 2. Escalões de medida (scopes)

| Escopo | Recorte | Uso |
|---|---|---|
| `event` | Um evento canônico | Checagens pontuais S0 — campos obrigatórios, invariantes de formato |
| `session` | Uma `monitoring_session` (`session.opened` → `session.closed`) | Completude operacional do turno de coleta — vínculo `session_id` (taxonomia §4) |
| `place_day` | Um `place_id` × um dia civil **America/Sao_Paulo** ([`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)) | Operação diária; janelas civis sempre em BRT, armazenamento UTC |
| `place_period` | Um `place_id` × janela declarada (semana, mês, ciclo do Plano de Manejo) | Tendência e completude de pesquisa |
| `territory_period` | Todos os `place_id` × janela declarada | Roll-up de coordenação e piloto |

Regras de escalão:

- Métricas percentuais sobem de escalão por **agregação de denominadores**
  (soma de eventos), nunca por média de percentuais — atrativo com pouco
  volume não dilui nem infla o territorial.
- Cada métrica declara `min_n` (denominador mínimo). Abaixo dele o status
  é `insufficient_data` — uma sessão com 2 eventos não sustenta taxa.
- A janela do relatório é inclusiva em `from`, exclusiva em `to` (UTC);
  janelas civis (`place_day`) são o dia civil BRT convertido para UTC —
  meia-noite BRT = 03:00 UTC (TIMEZONE_POLICY).

## 3. Catálogo de métricas

Colunas: `key` (nome estável — consumidores citam por ela), definição
computável com a **fonte canônica**, unidade, escopos, `min_n`, limiares
`warn`/`fail`. `—` = limiar não aplicável. "nº" = contagem absoluta;
"%" = razão sobre o denominador indicado.

### 3.1 `comp` — completude (o esperado existe?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `comp.envelope_fields` | % de eventos com os campos obrigatórios do envelope presentes: `schema_version`, `command`, `idempotency_key`, `actor_id`, `device_id`, `occurred_at` (envelope §1) | % | todos | 1 | — | <100 |
| `comp.payload_minimo` | % de eventos cujo payload contém o payload mínimo do tipo declarado na taxonomia §2 e no contrato detalhado do tipo | % | todos | 1 | — | <100 |
| `comp.session_fechada` | % de `session.opened` na janela com `session.closed` correspondente (mesmo `session_id`) — sessão pendurada indica coleta não encerrada | % | session+ | 5 | <95 | <80 |
| `comp.visit_encerrada` | % de `visit` criadas na janela que atingiram `state=exited` até `session.closed` + carência de 24h (`visit.exited` com saldo `pax_pending+pax_visiting=0`) | % | session+ | 10 | <95 | <85 |
| `comp.queue_resolvida` | % de `queue_entry` criadas na janela que atingiram `state=resolved` até `session.closed` + carência de 24h | % | session+ | 10 | <95 | <85 |
| `comp.pagamento_resolvido` | % de `payment.authorized` na janela com evento terminal (`payment.settled`, `payment.refunded` total ou `payment.voided`) — transação aberta é dinheiro pendente | % | place_day+ | 10 | <98 | <90 |
| `comp.print_resolvido` | % de `print.requested` na janela com `print.completed` ou `print.failed` — job sem desfecho é impressora travada ou evento perdido | % | place_day+ | 10 | <98 | <90 |
| `comp.origin_city` | % de eventos criadores de grupo/visita (`queue.entered`, `visit.arrived`, `visit.entered` sem `arrive` prévio) com `origin_city` preenchido — dado primário da pesquisa (taxonomia §2.2) | % | session+ | 20 | <70 | — |
| `comp.cobertura_dia` | % de dias operáveis **declarados** do período com ≥1 `session.opened`. Requer insumo de referência `operating_calendar` (escala/horário do atrativo); ausente → `not_computable` | % | place_period+ | 7 dias | <80 | <50 |
| `comp.cadencia_indicador` | % de intervalos `cadence` do `environmental_indicator` (contrato 9.1 §2) com ≥1 `observation.recorded` vigente no atrativo. Requer indicador `active` com `cadence` declarada; sem indicador → `not_computable` | % | place_period+ | 4 intervalos | <80 | <50 |

Violações de `comp.envelope_fields`/`comp.payload_minimo` abaixo de 100%
indicam **falha de ingestão** (o servidor rejeitaria o comando) — são
`fail` absoluto e sempre geram finding com os `event_id` afetados.

### 3.2 `integ` — integridade e consistência (o registrado é possível?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `integ.pax_balance` | nº de entidades violando o invariante de pax **recomputado da série**: `pax_waiting+pax_called+pax_entered+pax_left = pax_qty` (`queue_entry`); `pax_pending+pax_visiting+pax_exited = pax_qty` (`visit`) — `queue-visit.md` §2 | nº | session+ | 1 | — | >0 |
| `integ.duracao_negativa` | nº de pares com instante final < inicial em `server_timestamp`: `arrived_at→called_at`, `arrived_at→entered_at`, `entered_at→exited_at`, `opened_at→closed_at`, `authorized→settled`, `valid_from→valid_until` | nº | session+ | 1 | — | >0 |
| `integ.sequencia_impossivel` | nº de violações de ordem legal: `visit.entered` sem `queue.called` prévio em atrativo com fila (`QUEUE_CALL_REQUIRED`); evento aplicado sobre entidade terminal (`exited`, `resolved`, `closed`, `retired`, `voided`); `queue.left`/`visit.exit` com `pax_qty` excedente | nº | session+ | 1 | — | >0 |
| `integ.ref_orfa` | % de eventos cujo `session_id`, `group_ref`, `visit_ref`, `indicator_ref`, `payment_ref`, `decision_ref` ou `supersedes_event_id` não resolve na série consultada | % | session+ | 10 | >0 | >1 |
| `integ.chave_duplicada` | nº de `idempotency_key` repetida pelo mesmo `actor_id+device_id` com **payload divergente** — a dedup responderia `duplicate`; payload diferente sob mesma chave é bug de cliente (envelope §3) | nº | session+ | 1 | — | >0 |
| `integ.conflito_chave_natural` | nº de rejeições `*_ALREADY_EXISTS` (`GROUP_REF_`, `VISIT_REF_`, `INDICATOR_KEY_`, `SESSION_ALREADY_OPEN`) — colisão de ref cliente, informativo de geração de refs | nº | place_day+ | 1 | >0 | — |

Métricas `integ.*` com `fail >0` são absolutas: uma única violação é
evidência de defeito de escrita/ingestão — não existe "pouca" sequência
impossível.

### 3.3 `time` — tempestividade (o dado chega quando?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `time.ingest_lag_p95` | p95 de `server_timestamp − occurred_at` **quando ≥ 0** — atraso cliente→servidor do tablet offline-first; lag alto sustentado indica sync quebrado ou tablet desligado | min | session+ | 20 | >360 | >1440 |
| `time.relogio_adiantado` | % de eventos com `occurred_at > server_timestamp + 5min` — relógio de cliente adiantado corrompe a ordenação informativa e esconde lag real | % | session+ | 20 | >1 | >5 |
| `time.janela_vazia` | `1` se o período declarado operável (`operating_calendar`) não contém **nenhum** evento canônico; `0` caso contrário. Sem calendário → `not_computable` | 0/1 | place_day+ | 1 | — | =1 |

`time.ingest_lag_p95` é o único lugar onde `occurred_at` participa de
conta — e mesmo assim apenas subtraído do `server_timestamp`
autoritativo (princípio 3).

### 3.4 `uniq` — unicidade (sem duplicidade real?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `uniq.resposta_duplicada` | % de respostas `status=duplicate` sobre o total de comandos — retry legítimo F3; taxa alta indica cliente sem reconciliação ou timeout agressivo | % | session+ | 20 | >5 | — |
| `uniq.legado_sobreposicao` | nº de pares suspeitos em `input_mode=legacy/mixed`: mesmo grupo (`group_id`/`group_name` + `place_id`), `tablet_id` distintos, `arrival_time` a <30s — evidência da janela de duplicidade multi-tablet documentada (AGENTS.md; `queue-visit.md` D4). Canônico puro: a unicidade server-side torna a métrica `not_computable` por desenho (bom sinal) | nº | session+ | 1 | >0 | — |

### 3.5 `prov` — proveniência (quem/como produziu?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `prov.actor_device` | % de eventos com `actor_id + device_id` presentes — proveniência mínima obrigatória (taxonomia §1) | % | todos | 1 | — | <100 |
| `prov.source_declarada` | % de eventos de tipos multi-canal com `payload.source` presente e válido no enum (`app_tablet\|hub\|api\|import\|sensor\|public_token`) | % | todos | 1 | — | <100 |
| `prov.schema_compat` | % de eventos cujo `schema_version` é compatível em major com a versão vigente do contrato do tipo — evento fora de major não deveria existir | % | todos | 1 | — | <100 |
| `prov.taxa_rejeicao` | % de respostas `status=rejected` por código (breakdown por `error.code` nos findings) — rejeição esperada existe; taxa alta é problema de cliente/validação | % | session+ | 20 | >2 | >10 |
| `prov.taxa_correcao` | % de eventos `applied` posteriormente superseded por `*.corrected` — mede erro de captura, não fraude; taxa alta exige revisão de UX/treinamento | % | place_day+ | 20 | >5 | >15 |
| `prov.taxa_verificacao` | % de `environmental_observation` com `verification_status=verified` dentre as de indicadores com `verification ≠ none` e janela de verificação decorrida (`valid_until` ou 72h, o menor) | % | place_period+ | 10 | <90 | — |

### 3.6 `min` — minimização (o campo livre carrega pessoa?)

| key | Definição (fonte canônica) | Unid. | Escopos | min_n | warn | fail |
|---|---|---|---|---|---|---|
| `min.texto_livre_pii` | nº de campos livres com padrão determinístico de PII: telefone BR (`\d{10,11}` com DDD), e-mail, CPF (`\d{11}` com dígito verificador válido). Campos auditados: `group_label`, `notes`, `incident.description`, `decision.rationale`, `instrument_ref`, `evidence_ref`, `responsible_ref`. O detector é declarado e versionado em `inputs.reference_inputs.pii_detector` — finding registra `event_id`+campo, **nunca** o valor (mesma regra `pii`-adjacente da matriz §2) | nº | session+ | 1 | >0 | — |

Fora de `min.*`, qualidade de minimização (regras de anonimização por
classe) é domínio do dicionário 11.4 — esta spec só sinaliza suspeita
determinística.

## 4. Limiares — modelo e governança

1. **Dois níveis:** `warn` = atenção operacional (investigar na próxima
   rotina); `fail` = bloqueia consumo downstream — o gate de IA (12.1) e
   o export de pesquisa (11.5) leem o status e decidem; esta spec não os
   executa.
2. **Defaults da tabela §3** valem para qualquer atrativo sem configuração.
3. **Override versionado:** limiares por `place_id` ou por escopo vivem em
   configuração declarada (`quality_thresholds` — recurso de catálogo a
   definir na implementação); o relatório registra em
   `inputs.reference_inputs.threshold_overrides` qual conjunto foi
   aplicado. Override nunca é silencioso: limiar usado aparece em
   `metrics[].thresholds`.
4. **Métricas absolutas** (`integ.*`, `comp.envelope_*`,
   `comp.payload_minimo`, `prov.*` com `fail <100`) não admitem override
   — violação de contrato não é negociável por atrativo.
5. **`min_n` por métrica** protege percentuais de denominadores
   irrisórios; denominador abaixo → `insufficient_data`.

## 5. Formato do relatório — `data_quality_report`

Objeto JSON único por escopo×janela. Classe de dados: `operacional`.
Campos:

| Campo | Tipo | Regra |
|---|---|---|
| `report_id` | string (`dqr_*`) | ID opaco e imutável do relatório — referência do manifesto 11.5 |
| `spec_version` | string SemVer | Versão **desta** spec que produziu métricas e limiares |
| `generated_at` | RFC 3339 UTC | Instante de geração |
| `scope` | object | `{level: event\|session\|place_day\|place_period\|territory_period, place_id?, session_id?, period:{from,to} UTC, civil_tz: "America/Sao_Paulo"}` — `civil_tz` presente quando a janela é civil |
| `inputs` | object | `{event_count, command_count, session_count, first_event_id, last_event_id, schema_versions:[], input_mode: canonical\|legacy\|mixed, reference_inputs:{operating_calendar_ref?, threshold_overrides?, pii_detector?}}` — tudo que a computação consumiu, para reprodutibilidade |
| `metrics` | array | `{key, value, unit, n, denominator, status, thresholds:{warn,fail}, detail?}` — `status ∈ pass\|warn\|fail\|insufficient_data\|not_computable`; `value=null` quando sem denominador |
| `summary` | object | `{pass, warn, fail, insufficient_data, not_computable}` (contagens) + `overall` |
| `findings` | array | `{metric_key, severity: info\|warn\|fail, message, event_refs[], entity_refs[]}` — máx. 20 refs por finding; **nunca** valores de campo |
| `lineage` | object | `{spec_version, source: "canonical_events", first_event_id, last_event_id, generator}` — produtor+versão do gerador |

`overall`: `failing` se ≥1 métrica `fail`; senão `attention` se ≥1 `warn`
ou ≥1 métrica requerida `insufficient_data`/`not_computable`; senão
`healthy`. `insufficient` como `overall` é reservado ao relatório sem
base alguma de conclusão (janela sem eventos e sem calendário) — e mesmo
assim nunca sobe.

Exemplo sintético (`place_day`, modo canônico):

```json
{
  "report_id": "dqr_synth01",
  "spec_version": "1.0.0",
  "generated_at": "2026-11-21T13:00:00Z",
  "scope": {
    "level": "place_day",
    "place_id": "plc_synth01",
    "period": { "from": "2026-11-20T03:00:00Z", "to": "2026-11-21T03:00:00Z" },
    "civil_tz": "America/Sao_Paulo"
  },
  "inputs": {
    "event_count": 412,
    "command_count": 430,
    "session_count": 1,
    "first_event_id": "evt_synth100",
    "last_event_id": "evt_synth511",
    "schema_versions": ["1.0.0"],
    "input_mode": "canonical",
    "reference_inputs": { "operating_calendar_ref": "cal_synth01", "pii_detector": "pii-det-1.0" }
  },
  "metrics": [
    { "key": "comp.session_fechada", "value": 100, "unit": "%", "n": 1, "denominator": 1, "status": "insufficient_data", "thresholds": { "warn": 95, "fail": 80 }, "detail": "n<5" },
    { "key": "integ.duracao_negativa", "value": 0, "unit": "n", "n": 380, "denominator": 380, "status": "pass", "thresholds": { "warn": null, "fail": 0 } },
    { "key": "comp.origin_city", "value": 61.5, "unit": "%", "n": 24, "denominator": 39, "status": "warn", "thresholds": { "warn": 70, "fail": null } }
  ],
  "summary": { "pass": 14, "warn": 1, "fail": 0, "insufficient_data": 2, "not_computable": 0, "overall": "attention" },
  "findings": [
    { "metric_key": "comp.origin_city", "severity": "warn", "message": "15 eventos criadores sem origin_city", "event_refs": ["evt_synth133", "evt_synth140"], "entity_refs": [] }
  ],
  "lineage": { "spec_version": "1.0.0", "source": "canonical_events", "first_event_id": "evt_synth100", "last_event_id": "evt_synth511", "generator": "dq-worker 0.1" }
}
```

## 6. Projeções por audiência

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional / coordenação | Relatório completo (metrics + findings + refs) | — |
| Pesquisa | `scope`, `metrics`, `summary`, `lineage` | `findings[].event_refs`, `detail` que cite campos livres, `actor_id`/`device_id` |
| Pública (TV/QR) | Nada — relatório de qualidade não é conteúdo de atrativo | tudo |

## 7. Modo legado — baseline PocketBase (`input_mode=legacy|mixed`)

As collections atuais (`visits`, `place_visits`, `reservations`) não têm
envelope: sem `idempotency_key`, `server_timestamp`, `actor_id`/`source`
— toda a marca temporal é **relógio de cliente** (`arrival_time` etc.) e
a identidade do emissor é indireta (`tablet_id`, `approved_by_user_id`).

| Consequência | Métricas afetadas |
|---|---|
| Sem envelope → `not_computable` | `comp.envelope_fields`, `comp.payload_minimo`, `prov.actor_device`, `prov.source_declarada`, `prov.schema_compat`, `uniq.resposta_duplicada`, `integ.chave_duplicada` |
| Tempo de cliente → `not_computable` | `time.*` (não existe `server_timestamp` para subtrair) |
| Estados mapeáveis via projeção (`queue-visit.md` §7) → computável em modo degradado | `comp.session_fechada` (sem sessão — usa turno/dia), `comp.visit_encerrada` (`concluido`/`exited`), `comp.queue_resolvida`, `comp.origin_city`, `integ.duracao_negativa`, `integ.pax_balance` (parcial — splits geram linhas novas), `uniq.legado_sobreposicao`, `min.texto_livre_pii` |

Regras do modo legado:

1. `input_mode` é obrigatório no relatório — `mixed` quando a janela
   contém eventos canônicos e registros legados.
2. Relatório `legacy`/`mixed` declara degradação e **nunca alimenta
   sozinho** o gate 12.1 nem o manifesto 11.5 como evidência de
   qualidade canônica.
3. Nenhuma collection é alterada para "melhorar" métrica — modo legado
   mede o que existe (AGENTS.md: baseline a preservar).

## 8. Conferência cruzada do aceite — métrica × fonte canônica

Cada métrica remete a eventos/campos já registrados — prova de
computabilidade (aceite "toda métrica computável sobre eventos
canônicos"):

| Métrica | Fonte canônica |
|---|---|
| `comp.envelope_fields`, `prov.actor_device`, `prov.schema_compat` | Envelope de todo evento — `monitoring-session.md` §1 |
| `comp.payload_minimo`, `prov.source_declarada` | Payload mínimo por tipo — taxonomia §2 + contratos detalhados |
| `comp.session_fechada` | `session.opened`/`session.closed` — `monitoring-session.md` §4–§5 |
| `comp.visit_encerrada`, `comp.queue_resolvida`, `integ.pax_balance`, `integ.duracao_negativa`, `integ.sequencia_impossivel`, `integ.ref_orfa`, `uniq.legado_sobreposicao` | `queue.*`/`visit.*` — `queue-visit.md` §2–§5; pares de estados e refs §3 |
| `comp.pagamento_resolvido`, `comp.print_resolvido` | `payment.*`/`print.*` — `payment-print-events.md` |
| `comp.cadencia_indicador`, `prov.taxa_verificacao` | `environmental_indicator.cadence/verification` + `observation.recorded/verification_status` — `environmental-indicators.md` §2/§4 |
| `comp.origin_city` | `origin_city` de `queue.entered`/`visit.*` — `queue-visit.md` §2, taxonomia §2.2 |
| `time.*` | `occurred_at` × `server_timestamp` — envelope §1–§2 |
| `uniq.resposta_duplicada`, `prov.taxa_rejeicao`, `integ.conflito_chave_natural` | `status`/`error.code` da resposta — envelope §2–§3 |
| `prov.taxa_correcao`, `integ.ref_orfa` (`supersedes_event_id`) | `*.corrected` — `monitoring-session.md` §6 |
| `min.texto_livre_pii` | Campos livres dos payloads — contratos detalhados |
| `comp.cobertura_dia`, `time.janela_vazia` | `session.opened` × insumo `operating_calendar` declarado — o único insumo externo admitido, sempre versionado em `inputs` |

## 9. Plano de validação

1. Revisão doc: links locais resolvidos; estrutura no padrão dos
   contratos; zero artefato executável novo (mudança exclusivamente
   documental).
2. Cobertura do aceite: toda métrica com definição computável (§3) e
   fonte canônica (§8); limiares `warn`/`fail` + `min_n` por métrica
   (§3–§4); formato de relatório completo (§5).
3. Revisão cruzada: taxonomia §1–§4 (campos comuns, `session_id`),
   `monitoring-session.md` (envelope, correção, consultas),
   `queue-visit.md` §2–§7 (invariantes pax, projeção legado),
   `environmental-indicators.md` §2/§4 (cadence/verification), matriz §2
   (classes, campos `pii`-adjacentes), TIMEZONE_POLICY (janelas civis
   BRT).
4. Registro de divergência: nenhuma identificada — `session.close`
   bloqueia com pendências (`SESSION_HAS_OPEN_VISITS`), então
   `comp.visit_encerrada`/`comp.queue_resolvida` medem o resíduo pós-
   correção e o legado, não um fluxo canônico normal.

## 10. Fora de escopo

- Implementação de pipeline, armazenamento de relatórios, dashboards,
  agendamento ou alertas de qualidade — esta spec define medida e
  formato, não runtime.
- Gate de qualidade para IA (12.1 — `ai-data-gate.md`): consome estes
  status como pré-condição e define mínimos próprios.
- Regras de anomalia por evento (12.3 — `anomaly-rules.md`): reação
  determinística caso a caso; aqui ficam as taxas agregadas.
- Dicionário de dados e anonimização (11.4), export e manifesto (11.5) —
  tarefas seguintes da fila.
- Insumo `operating_calendar` como recurso (escala/horário por atrativo)
  — referenciado, não especificado; entra com o catálogo operacional.
- Migração legado→canônico e alteração de collections PocketBase (§7).
- Monitoramento de frota/dispositivos (heartbeat, offline) — tarefa
  #109; `time.ingest_lag` mede o **dado**, não a saúde do aparelho.
- Cartografia/DRP — domínio separado.
