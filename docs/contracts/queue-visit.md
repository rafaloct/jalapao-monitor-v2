# Contrato canônico — fila do atrativo (`queue.*`) e visita (`visit.*`)

- **Status:** `PROPOSED` — recorte do epic
  [#11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11) (tarefa 11.2
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#98](https://github.com/rafaloct/jalapao-monitor-v2/issues/98).
- **Escopo:** as entidades **`queue_entry`** (senha/grupo aguardando na fila)
  e **`visit`** (permanência efetiva no atrativo), os comandos
  `queue.enter`, `queue.call`, `queue.leave`, `queue.correct` e
  `visit.arrive`, `visit.enter`, `visit.exit`, `visit.correct`. Cobre os
  **dois fluxos do app atual**: fila do fervedouro (DashboardScreen →
  collection `visits`) e contador de atrativos (CounterScreen → collection
  `place_visits`). Monitoramento turístico apenas — cartografia/DRP é
  domínio separado.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída) e
  registro de tipos em [`events/README.md`](./events/README.md) (#97) —
  famílias §2.1 (`queue_event`) e §2.2 (`arrival/entry/exit` = `visit.*`).
  Nenhuma API implementada — este documento é especificação.
- **Exemplos:** [`examples/`](./examples/) `queue-visit-*.json` —
  identificadores **sintéticos**.
- **Schema executável:** [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Os dois fluxos do app atual

| Fluxo | Tela / collection | Sequência observada | Comandos canônicos |
|---|---|---|---|
| Fervedouro (fila + capacidade) | `DashboardScreen` → `visits` | `fila` → `agua` → `concluido`; entrada/saída podem ser **parciais** (`moveToWater`, `releasePartially` dividem o grupo) | `queue.enter` → `queue.call` → `visit.enter` → `visit.exit`; desistência = `queue.leave` |
| Contador (cachoeira, atrativo cultural, loja, fazenda, chácaras) | `CounterScreen` → `place_visits` | chegada → (`entry_time` opcional, área de espera) → saída | `visit.arrive` → `visit.enter` → `visit.exit` — ou `visit.enter` direto quando chegada ≈ entrada |

Regras de desenho derivadas:

1. **`queue_entry` e `visit` são entidades distintas.** A fila termina na
   chamada/admissão; a visita começa na entrada efetiva no recurso (água,
   trilha, área do atrativo). A duração da fila (`called − entered`) e a da
   permanência (`entered − exited`) ficam computáveis separadamente.
2. **Chegada existe nos dois fluxos, com verbos diferentes.** No atrativo
   com fila, chegar = entrar na fila (`queue.enter` registra `arrived_at`
   da `queue_entry`). No contador, chegar = `visit.arrive` (presença no
   local antes da entrada efetiva — a "staging area" do `entry_time`
   legado) ou `visit.enter` direto quando não há espera.
3. **Chamada e entrada são eventos separados.** O operador chama o grupo
   (`queue.call` — decisão de admissão); o grupo efetivamente entra
   (`visit.enter`). O app legado executa os dois num único toque
   (`moveToWater`) — o cliente **pode** emitir os dois comandos a partir
   de uma única ação, mas a ordem `called → entered` é obrigatória.
4. **`visit.arrive` integra este contrato** embora a issue titule apenas
   `visit.enter/exit`: a família `visit.*` registrada na taxonomia §2.2
   inclui `visit.arrived`, e o schema legado (`place_visits.arrival_time`
   × `entry_time`) exige o instante da chegada como evento próprio para o
   contador com área de espera. Registro de expansão na §7.
5. **Quantidades parciais são contabilidade, não novos registros.** O
   legado divide o grupo criando linhas novas; o modelo canônico registra
   `pax_qty` por evento e deriva o estado por projeção (§3).

## 2. Entidades

### 2.1 `queue_entry` — grupo na fila (`entity_id` = `group_ref`)

Recurso criado por `queue.enter`; `entity` do envelope de resposta =
`"queue_entry"`. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `group_ref` | string (`grp_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural para reconciliação F4 (o tablet gera antes de emitir, como o `group_id` legado) |
| `place_id` | string | sim | Atrativo com fila habilitada (`queue_enabled` — mapeia `places.type=fervedouro` do legado) |
| `session_id` | string | sim | Sessão de monitoramento aberta (vínculo de completude, taxonomia §4) |
| `pax_qty` | integer ≥1 | sim | Pessoas do grupo que entraram na fila |
| `pax_waiting` / `pax_called` / `pax_entered` / `pax_left` | integer ≥0 | sim (servidor) | Contadores derivados dos eventos; `pax_waiting + pax_called + pax_entered + pax_left = pax_qty` sempre |
| `state` | enum | sim (servidor) | `waiting` (`pax_waiting>0`) \| `called` (`pax_waiting=0`, `pax_called>0`) \| `resolved` (`pax_waiting+pax_called=0`) — §3.1 |
| `group_label` | string \| null | não | Rótulo operacional do grupo (ex.: `"F-043"`, `"Grupo Ipê"`). **Proibido nome de turista** — campo livre é `pii`-adjacente (mesma regra de `ticket_label` em `receipt.md`, matriz §2) |
| `origin_city` | string \| null | não | Cidade de origem — dado primário da pesquisa; agrega em `pesquisa` (taxonomia §2.2) |
| `arrived_at` | RFC 3339 UTC | sim (servidor) | `server_timestamp` do `queue.entered` — é o registro da chegada no fluxo com fila |
| `called_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` do último `queue.called` |

### 2.2 `visit` — permanência no atrativo (`entity_id` = `visit_ref`)

Recurso criado por `visit.enter` (ou `visit.arrive` no contador com
espera); `entity` do envelope de resposta = `"visit"`. Classe de dados:
**`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `visit_ref` | string (`vis_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural (o `id` gerado no tablet do legado) |
| `place_id` | string | sim | Atrativo visitado |
| `session_id` | string | sim | Sessão aberta que registrou |
| `group_ref` | string \| null | condicional | Vínculo com a `queue_entry` de origem — **obrigatório** em atrativo com fila, **ausente** em atrativo sem fila (§5.2) |
| `pax_qty` | integer ≥1 | sim | Pessoas admitidas na visita |
| `pax_entered` / `pax_exited` / `pax_pending` | integer ≥0 | sim (servidor) | `pax_entered` entrou no recurso; `pax_pending = pax_qty − pax_entered − pax_exited` aguarda na área de espera; `pax_pending + pax_visiting + pax_exited = pax_qty` |
| `state` | enum | sim (servidor) | `arrived` (`pax_entered=0`, `pax_pending>0`) \| `visiting` (`pax_entered>pax_exited`) \| `exited` (terminal, `pax_pending=0` e `pax_entered=pax_exited`) — §3.2 |
| `group_label` | string \| null | não | Mesma regra de `queue_entry.group_label` |
| `origin_city` | string \| null | não | Idem `queue_entry.origin_city` |
| `capacity_snapshot` | integer ≥0 \| null | não | Limite operacional configurado no momento (espelha `visits.capacity_limit` legado). **Informativo** — não é gate; limite operacional ≠ capacidade ambiental (AGENTS.md, `environmental-indicators.md`) |
| `arrived_at` | RFC 3339 UTC | sim (servidor) | `server_timestamp` do `visit.arrived`; em `visit.enter` direto, = `entered_at` |
| `entered_at` / `exited_at` | RFC 3339 UTC \| null | (servidor) | Último `visit.entered` / `visit.exited` que zerou a permanência |

## 3. Máquinas de estado

### 3.1 `queue_entry`

```
                 queue.enter
 (grupo chega)      │
                    ▼
        ┌─────── waiting ────────────┐
        │            │               │
 queue.leave(pax)   │ queue.call(pax)│
        ▼           ▼               │
   pax_left += n  called ◄──────────┘   (parciais mantêm waiting+called > 0)
        │            │
        │            │ visit.enter consome pax_called → pax_entered += n
        │            │ queue.leave sobre called = não comparecimento
        ▼            ▼
        resolved (pax_waiting + pax_called = 0 — terminal)
```

- `queue.call`/`queue.leave`/`visit.enter` sobre a fila aceitam `pax_qty`
  **parcial** (padrão = todo o saldo aplicável) — é o split do legado
  expresso como evento.
- Ordem da fila é **server-side**: posição = `server_timestamp` do
  `queue.entered` (elimina a dependência de relógio de cliente e a
  duplicidade multi-tablet do legado — §7, divergência D4).
- `pax_called` é represado por `visit.enter`: pessoas chamadas que não
  entram ficam `called` até `queue.leave` (desistência/não
  comparecimento) — não há expiração automática nesta versão (política de
  tempo de chamada é desenho operacional futuro).

### 3.2 `visit`

```
   visit.arrive                 visit.enter (direto ou pós-queue.call)
       │                              │
       ▼                              ▼
   arrived ── visit.enter(pax) ──► visiting ── visit.exit(pax) ──► exited
       │                              │                ▲    │
       └──── visit.exit (desiste ─────┴──────────────────┘    │ (parcial:
             da área de espera; entered_at permanece null)      │  segue
                                                              │  visiting)
```

- `visit.exit` decrementa primeiro `pax_visiting` (entrou); excedente sai
  de `pax_pending` (desistência na área de espera). Estado `exited` só é
  atingido quando `pax_pending + pax_visiting = 0`.
- `exited` é terminal. Reentrada do mesmo grupo = **novo** `visit_ref`
  (novo `visit.enter`), nunca reabertura.
- `arrived_at`/`entered_at`/`exited_at` são `server_timestamp` dos
  eventos — a duração da espera (`entered_at − arrived_at`) e da
  permanência (`exited_at − entered_at`) derivam da série.

## 4. Comandos `queue.*` (envelope de `monitoring-session.md` §1–§3)

### 4.1 `queue.enter` — entrar na fila

```json
"payload": {
  "group_ref": "grp_synth01",
  "place_id": "plc_synth01",
  "session_id": "ses_synth01",
  "pax_qty": 10,
  "group_label": "Grupo Pequi",
  "origin_city": "Palmas-TO",
  "capacity_snapshot": 12,
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `session_id` está `open` e pertence ao `device_id`; `place_id` ativo, autorizado ao ator (matriz §5) e **com fila habilitada**; `group_ref` opaco e inédito |
| Chave natural | `group_ref` — proposto pelo cliente; colisão com `group_ref` existente **nesta sessão** rejeita `GROUP_REF_ALREADY_EXISTS` (409) |
| Transição | cria `queue_entry(state=waiting, pax_waiting=pax_qty, arrived_at=server_timestamp)`; emite `queue.entered` |
| Conflitos | `SESSION_NOT_OPEN` (409); `PLACE_INACTIVE` (409); `FORBIDDEN_PLACE` (403); `QUEUE_NOT_ENABLED` (409) — atrativo sem fila usa `visit.arrive`/`visit.enter`; `GROUP_REF_ALREADY_EXISTS` (409) |

### 4.2 `queue.call` — chamar/admitir da fila

```json
"payload": { "group_ref": "grp_synth01", "session_id": "ses_synth01", "pax_qty": 6, "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `group_ref` existe na sessão/lugar do dispositivo com `pax_waiting>0`; `pax_qty ≤ pax_waiting` (omitido = todo `pax_waiting`) |
| Transição | `pax_waiting −= n`, `pax_called += n`, `called_at=server_timestamp`; emite `queue.called`. É a admissão — autoriza, não move para o recurso: a entrada efetiva é `visit.enter` |
| Cliente | o app atual executa chamar+entrar num toque (`moveToWater`); o cliente pode emitir `queue.call` seguido imediatamente de `visit.enter` — a série exige a ordem, não a latência |
| Conflitos | `GROUP_NOT_FOUND` (404); `GROUP_NOT_WAITING` (409) — fila já `called`/`resolved`; `PAX_EXCEEDS_WAITING` (409); `SESSION_NOT_OPEN` (409); `FORBIDDEN_PLACE` (403) |

### 4.3 `queue.leave` — sair da fila sem entrar

Desistência do grupo, remoção pelo operador ou não comparecimento após
chamada. Evento — **nunca** remoção do registro (divergência D1, §7).

```json
"payload": { "group_ref": "grp_synth01", "session_id": "ses_synth01", "pax_qty": 4, "reason": "desistencia", "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `group_ref` com `pax_waiting + pax_called > 0`; `reason` enum: `desistencia` (grupo desistiu da espera) \| `no_show` (chamado e não compareceu) \| `operator_removed` (removido pelo operador) |
| Transição | decrementa `pax_waiting` primeiro, depois `pax_called`; `pax_left += n`; emite `queue.left`. Se zera `waiting+called` → `resolved` |
| Efeito | `pax_left` **nunca** pode entrar — saída da fila é definitiva para aqueles pax |
| Conflitos | `GROUP_NOT_FOUND` (404); `GROUP_RESOLVED` (409); `PAX_EXCEEDS_WAITING` (409) — soma de waiting+called insuficiente; `FORBIDDEN_PLACE` (403) |

### 4.4 `queue.correct` — correção auditável

Padrão `session.correct` (`monitoring-session.md` §6): evento
compensatório `queue.corrected` com `supersedes_event_id`.

| Aspecto | Regra |
|---|---|
| Corrigíveis | `pax_qty` (respeitando `pax_qty ≥ pax_called + pax_entered + pax_left` — senão `PAX_BELOW_RESOLVED` 409), `group_label`, `origin_city` |
| Não corrigíveis | `group_ref`, `place_id`, `session_id`, timestamps — erro de identidade exige `queue.leave` + novo `queue.enter` |
| Papel | somente corretor (§9) |

## 5. Comandos `visit.*`

### 5.1 `visit.arrive` — chegada com espera (contador com área de espera)

```json
"payload": {
  "visit_ref": "vis_synth02",
  "place_id": "plc_synth02",
  "session_id": "ses_synth01",
  "pax_qty": 8,
  "group_label": "Grupo Buriti",
  "origin_city": "São Paulo-SP",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | sessão `open` do dispositivo; `place_id` ativo, autorizado e **sem fila**; `visit_ref` inédito |
| Transição | cria `visit(state=arrived, pax_qty=n, pax_pending=n, arrived_at=server_timestamp)`; emite `visit.arrived` |
| Uso | chegada registrada antes da entrada efetiva — o `arrival_time` do `place_visits` legado quando `entry_time` nasce `null` |
| Conflitos | `QUEUE_ENTRY_REQUIRED` (409) — atrativo com fila registra chegada via `queue.enter`; `VISIT_REF_ALREADY_EXISTS` (409); demais erros de envelope/escopo como §4.1 |

### 5.2 `visit.enter` — entrada efetiva no recurso

```json
"payload": { "visit_ref": "vis_synth01", "group_ref": "grp_synth01", "session_id": "ses_synth01", "pax_qty": 6, "capacity_snapshot": 12, "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição (com fila) | `place_id` com fila ⇒ `group_ref` **obrigatório** com `pax_called ≥ pax_qty` — consome `pax_called` (`−= n`, `pax_entered += n`). Ausência de `group_ref` rejeita `QUEUE_CALL_REQUIRED` (409): no fluxo com fila, toda entrada nasce de chamada |
| Pré-condição (sem fila) | `group_ref` **ausente** (presença rejeita `QUEUE_NOT_ENABLED` 409). `visit_ref` inédito ⇒ cria a visita já `visiting` (chegada ≈ entrada: `arrived_at = entered_at`); `visit_ref` em `arrived` ⇒ move `pax_pending → pax_entered` |
| Chave natural | `visit_ref` — colisão rejeita `VISIT_REF_ALREADY_EXISTS` (409) |
| Transição | emite `visit.entered`; `entered_at=server_timestamp`; ocupação do atrativo `+= n` |
| Conflitos | `VISIT_NOT_FOUND` (404); `GROUP_NOT_FOUND` (404); `PAX_EXCEEDS_CALLED` (409); `PAX_EXCEEDS_PENDING` (409); `VISIT_EXITED` (409) — visita terminal não recebe entrada; erros de escopo como §4.1 |

### 5.3 `visit.exit` — saída

```json
"payload": { "visit_ref": "vis_synth01", "pax_qty": 4, "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `visit_ref` com `pax_pending + pax_visiting > 0`; `pax_qty` (omitido = todo o saldo) ≤ saldo |
| Transição | decrementa `pax_visiting` primeiro, depois `pax_pending`; `pax_exited += n`; emite `visit.exited`. Saldo zerado ⇒ `state=exited`, `exited_at=server_timestamp` |
| Saída sem entrada | `visit.arrive` seguido de `visit.exit` (desistência na espera) é válido e registrado — `entered_at` permanece `null`, permanência conta de `arrived_at` |
| Conflitos | `VISIT_NOT_FOUND` (404); `VISIT_EXITED` (409); `PAX_EXCEEDS_PRESENT` (409); `SESSION_NOT_OPEN` (409); `FORBIDDEN_PLACE` (403) |

### 5.4 `visit.correct` — correção auditável

| Aspecto | Regra |
|---|---|
| Corrigíveis | `pax_qty` (respeitando `pax_qty ≥ pax_entered + pax_exited` — senão `PAX_BELOW_RESOLVED` 409), `group_label`, `origin_city`, `capacity_snapshot` |
| Não corrigíveis | `visit_ref`, `group_ref`, `place_id`, `session_id`, timestamps — erro de identidade/vínculo exige `visit.exit` + novo `visit.enter` |
| Papel | somente corretor (§9); evento `visit.corrected` com `supersedes_event_id` |

## 6. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/queue_entries/{group_ref}` | Estado corrente da entrada de fila (chave natural do `queue.enter`) |
| `GET /v1/queue_entries?session_id={s}&state=waiting\|called` | Reconciliação pós-restart (F4): fila viva da sessão |
| `GET /v1/visits/{visit_ref}` | Estado corrente da visita (chave natural do `visit.arrive`/`visit.enter`) |
| `GET /v1/visits?session_id={s}&state=arrived\|visiting` | Visitas abertas da sessão — também usada por `session.close` para `SESSION_HAS_OPEN_VISITS` |

## 7. Compatibilidade com `visits`/`place_visits` (sem migração de dados)

Mapeamento de projeção — **as collections legadas não mudam**; o registro
serve à leitura combinada do Hub e ao desenho futuro de interop
(`docs/POCKETBASE_SCHEMA.md`; merge do Hub em `hub/src/lib/places-service.ts`
já faz `fila→queued`, `agua→visiting`, `concluido→exited`).

| Legado | Evento canônico | Observação |
|---|---|---|
| `visits` insert `status=fila` | `queue.entered` | `arrival_time→arrived_at`, `group_id→group_ref`, `pax_qty`, `capacity_limit→capacity_snapshot`, `origin_city`, `group_name→group_label` |
| `visits` `fila→agua` (`moveToWater`, total ou parcial) | `queue.called` **+** `visit.entered` | `entry_time→entered_at`; split parcial = `pax_qty` parcial nos dois eventos; linhas divididas mantêm o `group_id` → mesmo `group_ref` |
| `visits` `agua→concluido` (`release`/`releasePartially`) | `visit.exited` | `exit_time→exited_at`; parcial = `pax_qty` parcial |
| `visits` remoção da fila (`removeFromQueue`) | `queue.left` | **Divergência D1** — o legado **apaga** o registro local; se já sincronizado, deixa linha `fila` órfã no servidor. O canônico preserva a série com `queue.left` + `reason` |
| `place_visits` insert `status=visiting` | `visit.arrived` (ou `visit.entered` quando `entry_time` já nasce preenchido — chegada ≈ entrada) | `arrival_time→arrived_at`, `entry_time→entered_at`, `origin_city`, `group_name→group_label` |
| `place_visits` `entry_time` posterior (`registerEntry`) | `visit.entered` | área de espera: `arrived → visiting` |
| `place_visits` `exited` (`registerExit`) | `visit.exited` | `exit_time→exited_at` |
| `reservations` (pousada/restaurante) | — | Fora deste contrato — tipo próprio a decidir (gap §5 da taxonomia: `reservation_event` não registrado) |

Divergências registradas nesta entrega:

| # | Divergência | Encaminhamento |
|---|---|---|
| D1 | `removeFromQueue` apaga o registro (e pode deixar `fila` órfã já sincronizada) — canônico exige `queue.left` | Comportamento legado documentado; correção de app em tarefa própria |
| D2 | `visit.arrive` excede o título literal da issue (`visit.enter/exit`) | Justificado pela taxonomia §2.2 (`visit.arrived` na família) e pelo campo `arrival_time`×`entry_time` do legado; confirmar na revisão da #98 |
| D3 | `status`/`group_name` legados são texto livre; canônico usa enums e proíbe nome de turista no rótulo | Projeção legado→canônico trata `group_name` como `pii`-adjacente |
| D4 | Legado depende de relógio do tablet e não ordena fila server-side; multi-tablet no mesmo atrativo tem janela de duplicidade (AGENTS.md) | Ordem da fila e timestamps passam a ser `server_timestamp` — a limitação fica registrada, não corrigida no legado |
| D5 | `capacity_limit` do legado é só snapshot informativo; canônico mantém `capacity_snapshot` sem gate | Reforça "limite operacional ≠ capacidade ambiental" (AGENTS.md); política de limite em `environmental-indicators.md`/`decision_log` |

## 8. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `reason`)
só no stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `queue.entered/called/left/corrected` e `visit.arrived/entered/exited/corrected` completos + snapshot | — |
| Pública (TV/QR) | Por `place_id`: tamanho da fila, próximo a ser chamado (posição/estimativa), ocupação agregada; snapshot inicial + stream incremental | `group_ref`, `visit_ref`, `group_label`, `origin_city`, `actor_id`, `device_id`, `reason` |
| Turista (`self`) | Posição/estimativa do **próprio** grupo via voucher opaco — projeção `self` (taxonomia §2.3, D7: desenho de #5/#7, ainda GAP) | todo o restante |
| Pesquisa | Agregados por atrativo/período: `pax_qty`, durações de espera e permanência, `origin_city` agregada, taxa de desistência (`pax_left`) | `group_ref`, `visit_ref`, `group_label`, identificadores de ator/dispositivo |

## 9. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `queue.*` | `visit.*` | `*.correct` | leitura operacional |
|---|---|---|---|---|
| Operador | atr, sessão própria | atr, sessão própria | não | seu atrativo |
| Gerente | — | — | não | seu empreendimento |
| Coordenador | `queue.leave`/`visit.exit` remotos (resolução de pendências — mesmo princípio do `session.close` remoto) | idem | sim | território |
| Admin técnico | — | — | sim | tudo + auditoria |

Turista e agência/guia: nenhum comando `queue.*`/`visit.*` — auto-serviço
depende do desenho de voucher/QR (#5/#7, D7). O `device_id` do envelope já
identifica o tablet; comandos carregam `session_id` da sessão `open` do
dispositivo.

## 10. Plano de validação automatizada (sem API ainda)

1. Exemplos `examples/queue-visit-*.json` validam contra
   `schema/command-envelope.schema.json` (requests e respostas) —
   verificação executada nesta entrega e reexecutável em CI quando o job
   de contratos for adicionado.
2. Aceites que viram teste da API: dedup por `idempotency_key`,
   `GROUP_REF_ALREADY_EXISTS`/`VISIT_REF_ALREADY_EXISTS` por chave
   natural, `QUEUE_CALL_REQUIRED` sem `group_ref` em atrativo com fila,
   `PAX_EXCEEDS_*` em parciais, invariante `pax_waiting+pax_called+
   pax_entered+pax_left = pax_qty`, `queue.leave` preserva registro,
   projeções públicas sem refs/rótulos.
3. Revisão cruzada: taxonomia §2.1/§2.2 (famílias e payloads mínimos),
   `monitoring-session.md` §5 (`SESSION_HAS_OPEN_VISITS` consome a
   consulta de visitas abertas), matriz §2/§5 (classes e papéis),
   schema legado (`POCKETBASE_SCHEMA.md`) — mapeamento §7.

## 11. Fora de escopo

- `reservation.*` (pousada/restaurante), `voucher.*` (GAP de #5),
  `payment_event`, `print_event` (6.2), sessão (já contratada em #23).
- Política de tempo de chamada/expiração, limites duros de capacidade,
  prioridades de fila (agência, PCD, reserva) — desenho operacional
  posterior; nenhum deles altera este envelope.
- Implementação de API, store de eventos, views ou qualquer código;
  alteração das collections PocketBase legadas — mapeamento §7 é
  projeção, não migração.
- Transporte realtime (D-F), janelas (D-G), provisionamento (D-E).
- Cartografia/DRP — domínio separado.
