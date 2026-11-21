# Spec — fechamento diário e conciliação por atrativo

- **Status:** `PROPOSED` — recorte do epic
  [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) (tarefa 6.4 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#88](https://github.com/rafaloct/jalapao-monitor-v2/issues/88).
- **Escopo:** a entidade **`daily_close`** — o fechamento de um `place_id` por
  dia civil — e a entidade **`close_divergence`** (divergência declarada pela
  operação), os comandos `close.compute`, `close.diverge`, `close.attest`,
  `close.reopen` e `close.correct`, o relatório derivado, os findings de
  conciliação e a deriva pós-fechamento. Monitoramento turístico apenas —
  cartografia/DRP é domínio separado.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  contratos de fluxo [`queue-visit.md`](./queue-visit.md) (#98), documento
  [`receipt.md`](./receipt.md) (#85, concluída), dinheiro/impressão
  [`payment-print-events.md`](./payment-print-events.md) (#86, concluída),
  taxonomia [`events/README.md`](./events/README.md) (#97) e escalão
  `place_day` + modo legado de [`data-quality.md`](./data-quality.md) (#99).
  Nenhuma API implementada — este documento é especificação.
- **Exemplos:** payloads inline — identificadores **sintéticos** (a issue
  permite somente este arquivo; nenhum artefato em `examples/` nesta
  entrega).
- **Schema executável:** [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Princípios

1. **O fechamento é artefato derivado, nunca fonte.** O `daily_close` é
   computado deterministicamente sobre a série imutável de eventos
   canônicos — a série é a verdade; o relatório é um recorte versionado
   dela. Nenhum total do fechamento é digitado: números informados pela
   operação entram apenas como **`close_divergence`** (declaração sobre a
   diferença registro×realidade, §3), nunca como reescrita do derivado.
2. **Somente eventos confirmados compõem o fechamento** (aceite da #88).
   Entram no recorte exclusivamente eventos `applied` com
   `server_timestamp` — respostas `rejected` não geram evento, respostas
   `duplicate` são a mesma confirmação, e comandos ainda pendentes no
   cliente (offline-first, F4) **não existem** para a série: quando
   sincronizam, caem na janela do `server_timestamp` de chegada, não na
   do dia operacional (princípio 3).
3. **O dia é civil BRT; a janela é `server_timestamp`.** `close_date` é o
   dia civil `America/Sao_Paulo` ([`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md))
   — `window_from`/`window_to` em UTC (meia-noite BRT = 03:00 UTC, sem
   horário de verão). A atribuição de cada evento ao dia é pelo
   `server_timestamp`; `occurred_at` é informativo — `occurred_at` fora da
   janela gera finding `late_arrival` (§5), coerente com `data-quality.md`
   princípio 3 (`occurred_at` só participa de tempestividade).
4. **Nada se apaga.** Revisões, divergências, attestations e reaberturas
   são eventos na série; o snapshot `superseded` permanece consultável —
   reabrir nunca reescreve o que foi attestado (mesma regra 1 da
   taxonomia §1).
5. **Fechamento ≠ qualidade ≠ capacidade.** O fechamento concilia
   registro×operação; não certifica qualidade de dado (domínio de
   `data-quality.md`, 11.3) e nenhum total é leitura de capacidade de
   carga ou capacidade ambiental (AGENTS.md;
   `environmental-indicators.md` — limite operacional ≠ capacidade
   ambiental).
6. **Modo legado é declarado.** Janelas computadas sobre collections
   PocketBase sem envelope marcam `input_mode=legacy|mixed` — degradação
   explícita, nunca silenciosa (§11, convenção de `data-quality.md` §7).

## 2. Entidade `daily_close` — campos (`entity_id` = `close_ref`)

Recurso criado pelo primeiro `close.compute` do par `(place_id,
close_date)`; `entity` do envelope de resposta = `"daily_close"`. Classe de
dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `close_ref` | string (`cls_*`) | sim (servidor) | ID opaco e imutável do fechamento |
| `place_id` | string | sim | Atrativo fechado |
| `close_date` | string `YYYY-MM-DD` | sim | Dia civil BRT fechado — com `place_id` forma a **chave natural**: no máximo um `daily_close` ativo por atrativo×dia |
| `window_from` / `window_to` | RFC 3339 UTC | sim (servidor) | `close_date` 00:00:00.000 → 23:59:59.999 em `America/Sao_Paulo`, convertido a UTC (03:00Z → 02:59:59.999Z do dia seguinte) |
| `state` | enum | sim (servidor) | `computed` \| `attested` \| `superseded` — §6 |
| `revision` | integer ≥1 | sim (servidor) | `1` no primeiro compute; cada `close.compute` após `close.reopened` incrementa — §6. Recomputes em `computed` atualizam o rascunho sem nova revisão |
| `reopen_count` | integer ≥0 | sim (servidor) | Nº de `close.reopened` aplicados — evidência de instabilidade do dia |
| `spec_version` | string SemVer | sim (servidor) | Versão desta spec que produziu o relatório (lineage, como `data-quality.md` §5) |
| `input_mode` | enum | sim (servidor) | `canonical` \| `legacy` \| `mixed` — §11 |
| `session_refs` | array | sim (servidor) | `session_id`s que intersectam a janela — o vínculo de completude da taxonomia §4 |
| `event_cursor` | object | sim (servidor) | `{first_event_id, last_event_id, event_count, command_count}` — o corte da série usado pelo snapshot; é o que torna a revisão reproduzível |
| `totals` | object | sim (servidor) | Totais derivados por bloco — §4 |
| `findings` | array | sim (servidor) | Divergências **computadas** `{kind, severity, message, entity_refs[]}` — §5; nunca valores de campo livre |
| `computed_at` | RFC 3339 UTC | sim (servidor) | `server_timestamp` do último `close.computed` |
| `attested_at` / `attested_by` | RFC 3339 UTC / string | quando `attested` | `server_timestamp` e `actor_id` do `close.attested` |
| `superseded_at` / `superseded_by` / `supersede_reason` | RFC 3339 UTC / string / string | quando `superseded` | Preenchidos pelo `close.reopened` — §6 |

## 3. Entidade `close_divergence` — campos (`entity_id` = `dvg_ref`)

Recurso criado por `close.diverge`; `entity` = `"close_divergence"`. É a
**declaração humana** de diferença entre o derivado e a realidade física/
operacional — o caixa contado, a contagem manual de visitantes, a venda não
registrada. Divergência declarada **não altera** `totals`: registra o gap.
Classe de dados: **`operacional`** (`note` é texto livre —
`pii`-adjacente, matriz §2).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `dvg_ref` | string (`dvg_*`) | sim (servidor) | ID opaco da divergência |
| `close_ref` | string | sim | Fechamento ao qual se vincula (herda `place_id`/`close_date`) |
| `kind` | enum | sim | `cash_total` (caixa contado ≠ soma derivada) \| `pax_total` (contagem física ≠ pax derivado) \| `unrecorded_sale` (cobrança fora do sistema) \| `unrecorded_entry` (grupo/visita fora do sistema) \| `offline_gap` (intervalo sem registro por falha de coleta) \| `late_arrival_ack` (reconhecimento de finding `late_arrival`) \| `other` |
| `expected_qty` / `expected_cents` | integer ≥0 \| null | condicional | Valor **derivado** confrontado (pax ou centavos, conforme `kind`) — preenchido pelo servidor a partir do `totals` vigente quando omitido |
| `observed_qty` / `observed_cents` | integer ≥0 \| null | condicional | Valor **declarado** pela operação — obrigatório em `cash_total`/`pax_total`/`unrecorded_*` |
| `linked_ref` | string \| null | não | Referência opaca ao objeto relacionado (`payment_ref`, `session_id`, `visit_ref`) quando aplicável |
| `note` | string | sim | Explicação operacional curta — `pii`-adjacente; proibido nome de turista |
| `recorded_at` / `recorded_by` | RFC 3339 UTC / string | sim (servidor) | `server_timestamp` do `close.divergence_recorded` e `actor_id` |

## 4. O relatório derivado — `totals`

Cada bloco agrega **somente eventos `applied` com `server_timestamp` na
janela** (princípios 1–3), computado sobre o estado da série até
`event_cursor.last_event_id`. Blocos sem fonte canônica na janela
(pagamento/impressão em `input_mode=legacy`, §11) aparecem
`not_computable` — **ausência declarada, nunca zero silencioso**.

| Bloco | Conteúdo derivado | Fonte canônica |
|---|---|---|
| `sessions` | `opened_count`, `closed_count`, `open_count` (abertas na janela sem `session.closed` até o cursor) | `session.opened/closed` |
| `queue` | `groups`, `pax_entered`, `pax_called`, `pax_left` (breakdown por `reason` do `queue.left`), `pax_unresolved` (`waiting+called` no cursor) | `queue.*` — `queue-visit.md` §2.1/§3.1 |
| `visits` | `created`, `pax_entered`, `pax_exited`, `pax_present` (`entered−exited` ainda no atrativo no cursor) | `visit.*` — `queue-visit.md` §2.2/§3.2 |
| `payments` | por `method_ref`: `{settled_count, settled_cents, refunded_cents}`; por `channel`: mesma quebra; `authorized_open_cents`/`authorized_open_count` (autorizado sem desfecho — dinheiro pendente); `voided_count`; `courtesy_count` (recibos `channel=courtesy` — sem `payment`) | `payment.*` + `receipt.channel` — `payment-print-events.md` §2, `receipt.md` §2 |
| `receipts` | por `document_kind`: `issued`, `voided`, `reprint_total`; `number_first`/`number_last` e `gaps[]` da numeração | `receipt.*` — `receipt.md` §3/§6 |
| `print` | `requested`, `completed`, `failed`, `pending_count`; por `document_kind` e `printer_ref` | `print.*` — `payment-print-events.md` §3 |
| `corrections` | `corrected_count` (eventos `*.corrected` na janela), `supersedes_inbound` (correções **na** janela sobre eventos **anteriores** a ela) | `*.corrected` — `monitoring-session.md` §6 |

`payments.settled_cents` por método/canal é o **dinheiro declarado
recebido** pelo sistema — não é receita fiscal nem conferência bancária
(sem gateway, `payment-print-events.md` D5); a conciliação com o caixa
físico é `close_divergence` `cash_total`.

## 5. Findings computados — divergências detectadas

Findings são função determinística do recorte (mesmo princípio de
`data-quality.md`): recomputar o mesmo cursor reproduz os mesmos findings.

| `kind` | Condição no cursor | `severity` |
|---|---|---|
| `open_session` | `session.opened` na janela sem `session.closed` até o cursor | `warn` |
| `unresolved_queue` | `queue_entry` criada na janela não `resolved` no cursor — pax ainda `waiting`/`called` no registro | `warn` |
| `unresolved_visit` | `visit` criada na janela não `exited` no cursor — pax ainda presente no registro | `warn` |
| `open_payment` | `payment` `authorized` na janela sem evento terminal — dinheiro pendente (`data-quality.md` `comp.pagamento_resolvido`) | `warn` |
| `pending_print` | `print_job` `requested` na janela sem desfecho — possível impressora travada/evento perdido | `warn` |
| `receipt_number_gap` | buraco na numeração `receipt_number` da janela — evidência de auditoria, não defeito (`receipt.md` §3) | `info` |
| `late_arrival` | evento `applied` na janela cujo `occurred_at` cai em outro dia civil BRT — ingestão tardia cruzando a virada | `info` |
| `empty_day` | janela sem nenhum evento — fechamento attested declara "dia sem operação" | `info` |
| `legacy_mode` | `input_mode ≠ canonical` — degradação declarada (§11) | `warn` |
| `integrity_violation` | violação de invariante recomputada da série: `pax_balance`, `duracao_negativa`, `sequencia_impossivel`, `ref_orfa` (`data-quality.md` §3.2) | **`fail`** |

**Regra de attestation:** findings `warn`/`info` não impedem
`close.attest` — são o material da conciliação. Finding `fail`
(`integrity_violation`) **bloqueia** a attestation com
`CLOSE_INTEGRITY_FAIL` (409): não se declara conciliado um recorte cuja
série recomputada viola invariante — o caminho é corrigir a série
(`*.correct`, papel corretor) e recomputar (registro D4, §12).

## 6. Máquina de estados

```
 close.compute (1º do par place×dia)        close.attest
        │                                (close_date encerrado,
        ▼                                 sem finding fail)
    computed ───────────────────────────► attested
        │                                    │
        │ close.reopen (corretor;            │ close.reopen
        │ reason obrigatório; drift §7       │ (corretor; reason;
        │ ou attested prematuro)             │ deriva pós-fechamento)
        ▼                                    ▼
    superseded ◄──────────────────────── superseded
        │
        └── close.compute → nova revisão (revision+1) em computed →
            ciclo recomeça; snapshot superseded permanece consultável
```

- `computed` é o rascunho: recomputável livremente; `event_cursor`,
  `totals` e `findings` refletem o último compute.
- `attested` é a declaração humana do fechamento: congela `event_cursor`/
  `totals`/`findings`/`divergences` da revisão attested.
- `superseded` é terminal por revisão — a entidade `daily_close` segue
  com `revision` nova em `computed`; a cadeia de revisões é a trilha de
  reabertura (aceite: reabertura com trilha auditada).

## 7. Comandos (envelope de `monitoring-session.md` §1–§3)

### 7.1 `close.compute` — computar/recomputar o recorte

```json
"payload": { "place_id": "plc_synth01", "close_date": "2026-11-20", "source": "hub" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `place_id` ativo e autorizado ao ator (matriz §10); `close_date` ≤ dia corrente BRT (futuro rejeita `CLOSE_DATE_IN_FUTURE` 400) |
| Chave natural | `(place_id, close_date)` — primeiro compute cria a entidade; computes subsequentes atualizam o rascunho `computed` |
| Transição | cria ou atualiza `daily_close(state=computed)` — `event_cursor` avança ao fim da série; após `close.reopened`, incrementa `revision`; emite `close.computed` |
| Compute no dia corrente | permitido — rascunho de acompanhamento do turno; findings de pendências são esperados, não defeito |
| Conflitos | `PLACE_INACTIVE` (409); `FORBIDDEN_PLACE` (403); `CLOSE_ALREADY_ATTESTED` (409) — recompute sobre attested exige `close.reopen` (deriva é consulta, §8) |

### 7.2 `close.diverge` — declarar divergência de conciliação

```json
"payload": {
  "close_ref": "cls_synth01",
  "kind": "cash_total",
  "observed_cents": 118000,
  "note": "caixa contado 1180,00; sistema soma 1200,00 — duas vendas em dinheiro nao registradas no turno da tarde",
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `close_ref` em `computed`; `kind` válido; `observed_*` obrigatório conforme §3; `note` obrigatório |
| Transição | cria `close_divergence`; `expected_*` derivado do `totals` vigente quando omitido; emite `close.divergence_recorded` |
| Pós-attest | declarar divergência nova sobre dia `attested` exige `close.reopen` — o attested congela o conjunto divergências+findings |
| Conflitos | `CLOSE_NOT_FOUND` (404); `CLOSE_NOT_COMPUTED` (409) — alvo `attested`/`superseded`; `DIVERGENCE_KIND_INVALID` (400); `FORBIDDEN_PLACE` (403) |

### 7.3 `close.attest` — atestar o fechamento

```json
"payload": { "close_ref": "cls_synth01", "note": "fechado com 2 divergencias declaradas", "source": "hub" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `close_ref` em `computed`; `close_date` **já encerrado** em BRT — attested sobre o dia em curso rejeita `CLOSE_DATE_NOT_ENDED` (409) (registro D2); nenhum finding `fail` (`CLOSE_INTEGRITY_FAIL` 409) |
| Transição | `computed → attested`, grava `attested_at`/`attested_by`; emite `close.attested` carregando `revision`, `event_cursor` e os `dvg_ref`s vigentes — o snapshot attested inclui findings computados **e** divergências declaradas |
| Efeito | congela a revisão: `close.compute`/`close.diverge` passam a rejeitar até eventual `close.reopen` |
| Conflitos | `CLOSE_NOT_FOUND` (404); `CLOSE_ALREADY_ATTESTED` (409); `CLOSE_DATE_NOT_ENDED` (409); `CLOSE_INTEGRITY_FAIL` (409); `FORBIDDEN_PLACE` (403) |

### 7.4 `close.reopen` — reabrir fechamento (trilha auditada)

Reabertura é **evento**, nunca edição — o snapshot attested vira
`superseded` e permanece consultável (aceite da #88: reabertura com
trilha auditada).

```json
"payload": {
  "close_ref": "cls_synth01",
  "trigger": "post_close_correction",
  "reason": "visit.corrected evt_synth77 supersedeu evento da janela — recomputar e reatestado",
  "source": "hub"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `close_ref` `attested`; `reason` obrigatório; `trigger` enum `post_close_correction` \| `post_close_event` \| `audit` \| `declared_error`; papel corretor (§10) |
| Transição | `attested → superseded`, grava `superseded_*`, `reopen_count += 1`; emite `close.reopened` referenciando a `revision` supersedida; o próximo `close.compute` abre `revision+1` em `computed` e o ciclo compute→diverge→attest repete |
| Conflitos | `CLOSE_NOT_FOUND` (404); `CLOSE_NOT_ATTESTED` (409) — `computed` não reabre, recomputa; `superseded` é terminal; `FORBIDDEN_PLACE` (403); `FORBIDDEN_ROLE` (403) — reabertura exige papel corretor |

### 7.5 `close.correct` — correção auditável

Padrão `session.correct` (`monitoring-session.md` §6): evento
compensatório `close.corrected` / `close_divergence.corrected` com
`supersedes_event_id`.

| Aspecto | Regra |
|---|---|
| Corrigíveis | `note` e `observed_*`/`linked_ref` de uma `close_divergence`; `note` do `close.attested` |
| Não corrigíveis | `close_ref`, `place_id`, `close_date`, `window_*`, `totals`, `findings`, `event_cursor`, `kind`, timestamps — o derivado nunca se corrige à mão: recomputa-se (`close.compute`) ou reabre-se |
| Papel | somente corretor (§10) |

## 8. Deriva pós-fechamento e consultas (F3/F4)

**Deriva.** Um fechamento `attested` pode derivar quando a série recebe
`*.corrected` que **supersede evento dentro da janela** (o evento
corretivo cai na janela do seu próprio `server_timestamp`, mas altera o
recorte derivado do dia fechado). A consulta read-only
`GET /v1/daily_closes/{close_ref}/drift` recomputa o recorte do attested
contra a série corrente e devolve:

- `post_close_correction` — nº de `*.corrected` aplicados após o
  `event_cursor` do attested cujo `supersedes_event_id` está na janela;
- `post_close_event` — nº de eventos `applied` na janela posteriores ao
  cursor (possível apenas se o attest ocorreu dentro da janela — vedado a
  `close.attest`, só ocorre em histórico/legado);
- `totals_diff`/`findings_diff` — divergência entre o recorte recomputado
  e o snapshot attested.

Deriva não modifica o fechamento: evidencia o gatilho para
`close.reopen` (§7.4). **Nenhuma transição automática existe** — reabrir
é ato humano registrado (princípio 4 + salvaguarda anti-automação da
taxonomia §2.7).

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/daily_closes?place_id={p}&close_date={d}` | Chave natural — reconciliação pós-restart (F4) antes de computar/atestar |
| `GET /v1/daily_closes/{close_ref}` | Estado corrente: `state`, `revision`, `reopen_count`, `totals`, `findings` |
| `GET /v1/daily_closes/{close_ref}/revisions` | Cadeia de snapshots (computed/attested/superseded) — a trilha de reabertura |
| `GET /v1/daily_closes/{close_ref}/divergences` | `close_divergence`s declaradas na revisão vigente |
| `GET /v1/daily_closes/{close_ref}/drift` | Deriva pós-attest — read-only, §8 |
| `GET /v1/close_divergences/{dvg_ref}` | Estado corrente de uma divergência |

## 9. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `note`, `reason`) só no
stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `close.computed/attested/reopened/corrected`, `close.divergence_recorded/corrected` completos + snapshots e revisões | — |
| Pesquisa | agregados por atrativo/dia: `totals` (sem refs), contagens de findings por `kind`/`severity`, `reopen_count`, `input_mode` | `close_ref`, `dvg_ref`, `linked_ref`, `note`, `actor_id`, `device_id`, `session_refs` |
| Pública (TV/QR/turista) | nada — fechamento e conciliação não são conteúdo de atrativo | tudo |

## 10. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `close.compute` | `close.diverge` | `close.attest` | `close.reopen` | `close.correct` | leitura operacional |
|---|---|---|---|---|---|---|
| Operador | atr | atr | não | não | não | seu atrativo |
| Gerente | emp | emp | emp | não | não | seu empreendimento |
| Coordenador | ter | ter | ter | ter | sim | território |
| Admin técnico | ter | — | — | ter | sim | tudo + auditoria |

Turista, agência/guia e display: nenhum comando, nenhuma leitura.
Attestation é o ato de responsabilidade do dia — gerente do
empreendimento ou coordenador territorial (registro D3, §12); o operador
computa o rascunho e declara as divergências do próprio turno.

## 11. Modo legado — `input_mode=legacy|mixed`

Collections PocketBase atuais (`visits`, `place_visits`, `reservations`)
não têm envelope — toda marca temporal é **relógio de cliente** e a
identidade é indireta (`data-quality.md` §7). O fechamento sobre janela
legada:

- deriva `sessions`, `queue`, `visits` e `corrections` pela projeção
  legado→canônico (`queue-visit.md` §7) — `input_mode=legacy` (ou `mixed`
  quando a janela mistura eventos canônicos e registros legados);
- declara `payments`, `receipts` e `print` como `not_computable` — o
  legado **não possui** essas collections (ausência declarada, não zero);
- `late_arrival` é `not_computable` (não há `server_timestamp` para
  comparar); a atribuição ao dia segue `arrival_time`/timestamps de
  cliente — degradação registrada;
- attested em modo legado/mixed é permitido e marcado `degraded` nas
  projeções — é o único modo disponível hoje, mas **nunca** prova de
  conciliação canônica.

## 12. Decisões e divergências registradas

| # | Registro | Encaminhamento |
|---|---|---|
| D1 | Janela de atribuição por `server_timestamp`, não `occurred_at` | Consistente com `data-quality.md` princípio 3 e a correção D4 de `queue-visit.md`; evento tardio cai na janela de chegada e gera finding `late_arrival` — a virada de dia operacional é material de divergência, não de reatribuição |
| D2 | `close.attest` exige `close_date` já encerrado em BRT (`CLOSE_DATE_NOT_ENDED`); `compute`/`diverge` no dia corrente ficam rascunho | Elimina a deriva trivial de eventos do próprio dia pós-attest; mantém o acompanhamento do turno via compute livre |
| D3 | `close.attest` restrito a gerente(emp)/coordenador(ter); operador computa e declara divergências mas não atesta | Espelha a restrição de `*.correct` ao papel corretor; confirmar na revisão da #88 |
| D4 | Finding `fail` (`integrity_violation`) bloqueia attestation | Não se declara conciliado um recorte com invariante violado; correção na série + recompute é o caminho — consistente com a natureza absoluta de `integ.*` em `data-quality.md` §3.2 |
| D5 | `daily_close`/`close_divergence` não constam no registro de tipos da taxonomia (#97 lista 10 + `monitoring_session`) | Adendo registrado — mesmo procedimento de `receipt` (`receipt.md` §10): tipos propostos `daily_close` (eventos `close.computed/attested/reopened/corrected`) e `close_divergence` (`close.divergence_recorded/corrected`), epic dono #6, classe `operacional`; formalização na próxima revisão da taxonomia |
| D6 | Conciliação do dinheiro é declaratória | Sem gateway (`payment-print-events.md` D5): `cash_total` registra contagem física × soma derivada; nenhum ajuste automático de `totals` existe |
| D7 | Escopo = atrativo×dia | Fechamento de caixa unificado do empreendimento está na decomposição §5 (8.x, bloqueado) e depende desta spec — não implementado aqui |

## 13. Plano de validação (sem API ainda)

1. Revisão doc: links locais resolvidos; estrutura no padrão dos
   contratos; zero artefato executável novo — mudança exclusivamente
   documental, dentro do único path permitido pela issue.
2. Cobertura do aceite: **fechamento deriva somente de eventos
   confirmados** → princípios 1–3 + definição dos blocos §4 + chave
   `event_cursor` reproduzível; **divergências e reabertura com trilha
   auditada** → entidade `close_divergence` (§3), findings determinísticos
   (§5), `close.reopen` com `trigger`/`reason`/papel corretor e cadeia de
   revisões consultável (§6–§8).
3. Aceites que viram teste da API: unicidade `(place_id, close_date)`;
   `CLOSE_DATE_IN_FUTURE`/`CLOSE_DATE_NOT_ENDED`; `CLOSE_INTEGRITY_FAIL`
   bloqueando attest; `CLOSE_ALREADY_ATTESTED` no compute/diverge
   pós-attest; `close.reopened` incrementando `reopen_count` e
   preservando o superseded; `drift` detectando `*.corrected` inbound;
   dedup por `idempotency_key`; projeções sem refs/notas.
4. Revisão cruzada: taxonomia §1–§4 (campos comuns, correção
   compensatória, `session_id`), `monitoring-session.md` §1–§7
   (envelope, consultas), `queue-visit.md` §2–§7 (invariantes pax,
   projeção legado), `receipt.md` §3/§6 (numeração, trilha),
   `payment-print-events.md` §2–§7 (estados e estorno),
   `data-quality.md` §2–§5/§7 (escalão `place_day`, `integ.*`,
   `input_mode`), TIMEZONE_POLICY (janela civil BRT), matriz §2/§5
   (classes e papéis).

## 14. Fora de escopo

- Implementação de API, worker de compute, scheduler/notificação de
  fechamento — esta spec define entidade, comandos e formato; o runtime é
  da API v1 (scaffold pendente, gap #116).
- Fechamento de caixa unificado do empreendimento, exportação/ERP,
  dashboards (decomposição §5 — bloqueado; depende desta spec + 8.1).
- Catálogo de métodos de pagamento (6.5 — `payment-methods-config.md`),
  ciclo de `voucher` (GAP de #5), `operating_calendar` como recurso
  (referenciado por `data-quality.md`, não especificado).
- Indicadores de empreendimento e permanência/picos analíticos (8.1) — o
  fechamento concilia; não é produto de analytics.
- Política de tempo de chamada/expiração de fila — desenho operacional
  posterior (`queue-visit.md` §11).
- Migração legado→canônico e alteração de collections PocketBase —
  projeção de §11, não migração.
- Cartografia/DRP — domínio separado.
