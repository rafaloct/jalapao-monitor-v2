# Contrato canônico — pagamento (`payment.*`) e impressão (`print.*`)

- **Status:** `PROPOSED` — recorte do epic
  [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) (tarefa 6.2 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#86](https://github.com/rafaloct/jalapao-monitor-v2/issues/86).
- **Escopo:** as entidades **`payment`** (transação de pagamento operacional
  — sem gateway, sem documento fiscal) e **`print_job`** (job físico na
  impressora térmica), os comandos `payment.authorize`, `payment.settle`,
  `payment.refund`, `payment.void`, `payment.correct` e `print.request`,
  `print.complete`, `print.fail`, `print.correct`, mais os eventos
  **emitidos em cascata** `print.requested`/`print.reprinted` pelo domínio do
  documento. Monitoramento turístico apenas — cartografia/DRP é domínio
  separado.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída),
  registro de tipos em [`events/README.md`](./events/README.md) §2.4/§2.5
  (#97) e fronteiras de [`receipt.md`](./receipt.md) §10 (#85, concluída).
  Nenhuma API implementada — este documento é especificação.
- **Exemplos:** [`examples/`](./examples/) `payment-print-*.json` —
  identificadores **sintéticos**; a narrativa continua a de
  `receipt-*.json` (`pay_synth42` é o lastro de `rcp_synth01`).
- **Schema executável:** [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. As duas famílias e a fronteira com `receipt`

`payment_event` é o **ciclo do dinheiro**; `print_event` é o **job físico**
na impressora. As fronteiras fixadas em `receipt.md` §10 valem aqui e não se
redefinem:

1. `receipt` **referencia** um `payment` confirmado via `payment_ref`;
   nenhum estado de pagamento vive dentro do documento.
2. Toda impressão nasce de transação confirmada com ID auditável — o job
   sempre carrega `document_kind` + `linked_ref` do documento de origem.
3. Nenhuma transição de `payment` ou `receipt` depende do job físico:
   `print.failed` deixa o documento `issued`, o pagamento `settled` e ambos
   recuperáveis.
4. Estorno e cancelamento são **eventos compensatórios** (taxonomia §1,
   regra 1) — `payment.refunded` e `payment.voided` se somam à série, que
   fica preservada; nenhum `DELETE` existe.

## 2. Entidade `payment` — campos (`entity_id` = `payment_ref`)

Recurso criado por `payment.authorize` (ou `payment.settle` imediato, §5.2);
`entity` do envelope de resposta = `"payment"`. Classe de dados:
**`operacional`**. **Não é transação fiscal**: sem emissão de NF, sem
gateway — `method_ref`/`channel` são declarações operacionais do catálogo
do empreendimento (tarefa 6.5, fora de escopo) e "confirmado" é ato do
operador, não retorno de provedor (registro D5, §11).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `payment_ref` | string (`pay_*`) | sim | Referência opaca proposta **pelo cliente** — chave natural para reconciliação F4 (mesmo padrão de `visit_ref`/`group_ref`) |
| `place_id` | string | sim | Atrativo onde a cobrança ocorreu |
| `session_id` | string | sim | Sessão `open` que registrou (vínculo de completude, taxonomia §4; base do fechamento diário, 6.4) |
| `linked_ref` | string | sim | Referência opaca à transação de origem da cobrança: `grp_*`/`vis_*` hoje; `res_*` quando reserva tiver tipo próprio (GAP §5 da taxonomia) |
| `method_ref` | string | sim | Método do catálogo configurável do empreendimento (6.5) — nunca texto livre, nunca dados de cartão/conta |
| `amount_cents` | integer ≥1 | sim | Valor cobrado em centavos; cortesia não gera `payment` (`receipt.channel=courtesy` sem `payment`) |
| `currency` | string | sim | Fixo `"BRL"` neste contrato |
| `channel` | enum | sim | `walk_in` \| `agency` \| `online` — sem `courtesy` (não há cobrança em cortesia) |
| `state` | enum | sim (servidor) | `authorized` \| `settled` \| `refunded` \| `voided` — §4.1 |
| `refunded_amount_cents` | integer ≥0 | sim (servidor) | Soma dos `payment.refunded` aplicados; `= amount_cents` implica `state=refunded` |
| `authorized_at` | RFC 3339 UTC | sim (servidor) | `server_timestamp` do `payment.authorized` |
| `settled_at` / `refunded_at` / `voided_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` do evento que produziu o estado |

Dados sensíveis de pagamento (PAN, chaves PIX, tokens de provedor) **nunca**
entram no evento nem na entidade — mesma regra do objeto `payment` do
recibo (`receipt.md` §2.1).

## 3. Entidade `print_job` — campos (`entity_id` = `print_ref`)

Recurso criado por `print.request` ou em cascata pelo documento de origem;
`entity` = `"print_job"`. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `print_ref` | string (`prj_*`) | sim (servidor) | ID opaco do job, atribuído no `print.requested` |
| `document_kind` | enum | sim | `receipt` \| `queue_ticket` \| `voucher` — `voucher` registrado pela taxonomia §2.5 mas **ainda não emitível** (GAP de #5, registro D4) |
| `linked_ref` | string | sim | Documento de origem (`rcp_*` hoje) — o job sempre nasce de documento existente |
| `printer_ref` | string (`prn_*`) | sim | Impressora pareada ao `device_id` (par e ciclo de vida em [`device-lifecycle.md`](./device-lifecycle.md) #106; capacidades na `PrinterAdapter`, 6.3) |
| `reprint_count` | integer ≥0 | sim (servidor) | Índice de reimpressão **do documento de origem** no momento do enfileiramento: `0` = impressão original; derivado pelo servidor, nunca proposto pelo cliente — §6.1 |
| `state` | enum | sim (servidor) | `requested` \| `completed` \| `failed` — §4.2 |
| `error_kind` | enum \| null | quando `failed` | `paper_jam` \| `paper_out` \| `printer_offline` \| `timeout` \| `adapter_error` |
| `detail` | string \| null | não | Detalhe operacional curto do adapter — `pii`-adjacente (texto livre, matriz §2) |
| `session_id` | string | sim | Sessão que originou o job (herdada do documento de origem ou do `print.request`) |
| `requested_at` / `finished_at` | RFC 3339 UTC \| null | (servidor) | `server_timestamp` do `print.requested`/`print.reprinted` e do evento terminal |

Tentativas internas do adapter (retry dentro do mesmo job) **não** geram
eventos — o job é a unidade de resultado. Jobs de reimpressão têm o mesmo
ciclo `requested → completed|failed`, diferindo apenas pelo
`reprint_count>0` e pela origem em cascata (§6.4).

## 4. Máquinas de estado

### 4.1 `payment`

```
 payment.authorize                    payment.refund (atinge o total)
      │                          ┌──────────────────────────┐
      ▼                          ▼                          │
  authorized ─── payment.settle ──► settled ── refund(parcial) ─┐
      │                              ▲  │                     │
      │ payment.void                 │  └── refunded_amount ──┘
      ▼                              │     < amount ⇒ segue settled
   voided                            │
  (terminal)                    refunded (terminal — estorno integral)
```

- `settled` é pré-condição para `receipt.issue` com pagamento
  (`LINKED_REF_NOT_CONFIRMED`, `receipt.md` §4.1).
- Estorno **total** leva a `refunded` (terminal); estorno **parcial**
  mantém `settled` com `refunded_amount_cents>0` — e o documento ancorado
  só anula após estorno total (`PAYMENT_STILL_SETTLED`, `receipt.md` §4.3).
  Ordem dinheiro→papel.
- `payment.void` vale **somente** em `authorized` — autorização não
  confirmada anulada (PIX não confirmado, desistência antes do acerto).
  Pagamento `settled` não voida: o caminho é `payment.refund`.
- `refunded` e `voided` são terminais: não há "desestorno"; erro exige
  novo `payment_ref` — a série preserva a história (§7).

### 4.2 `print_job`

```
 print.request (explícito)   ou   cascata do documento
 (receipt.issue → print.requested;  receipt.reprint → print.reprinted)
            │
            ▼
        requested ─── print.complete ──► completed (terminal)
            │
            └── print.fail ──► failed (terminal do job — documento
                                       intacto; reenvio = novo
                                       print.request, §6.1)
```

- O job `failed` é terminal; o **reenvio** cria job novo com o **mesmo**
  `reprint_count` do documento — falha física não é reimpressão (D2).
- Por `(linked_ref, reprint_count)` há **no máximo um** job `completed`.
- `document_kind=voucher` não é emitível hoje (GAP) — `print.request` sobre
  voucher rejeita `PRINT_DOCUMENT_NOT_FOUND`.

## 5. Comandos `payment.*` (envelope de `monitoring-session.md` §1–§3)

### 5.1 `payment.authorize` — registrar cobrança

```json
"payload": {
  "payment_ref": "pay_synth42",
  "place_id": "plc_synth01",
  "session_id": "ses_synth01",
  "linked_ref": "grp_synth01",
  "method_ref": "pm_pix",
  "amount_cents": 12000,
  "currency": "BRL",
  "channel": "walk_in",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `session_id` `open` e pertence ao `device_id` do comando; `place_id` ativo e autorizado ao ator (matriz §5); `linked_ref` existe |
| Chave natural | `payment_ref` — proposto pelo cliente; colisão rejeita `PAYMENT_REF_ALREADY_EXISTS` (409) com o `entity_id` vigente |
| Transição | cria `payment(state=authorized, authorized_at=server_timestamp)`; emite `payment.authorized` |
| Uso | cobrança com confirmação posterior (PIX a confirmar, conta de agência); métodos imediatos podem ir direto a `payment.settle` — §5.2 |
| Conflitos | `PAYMENT_REF_ALREADY_EXISTS` (409); `LINKED_REF_NOT_FOUND` (404); `SESSION_NOT_OPEN` (409); `PLACE_INACTIVE` (409); `FORBIDDEN_PLACE` (403) |

### 5.2 `payment.settle` — confirmar pagamento

Dois perfis (mesmo expediente do `visit.enter` direto, `queue-visit.md`
§5.2 — registro D1):

```json
"payload": { "payment_ref": "pay_synth42" }
```

- **(a)** `payment_ref` de pagamento `authorized` → confirma;
- **(b)** `payment_ref` **inédito** + payload completo de §5.1 → cria o
  `payment` já `settled` (pagamento imediato: dinheiro, PIX conferido no
  ato) — `authorized_at = settled_at = server_timestamp`. Ausência dos
  campos de §5.1 no perfil (b) é erro de validação (400).

| Aspecto | Regra |
|---|---|
| Pré-condição | perfil (a): `payment` existe e está `authorized`; perfil (b): todas as pré-condições de `payment.authorize` |
| Transição | `state=settled`, `settled_at=server_timestamp`; emite `payment.settled`; a transação passa a valer como `payment_ref` confirmado para `receipt.issue` |
| Conflitos | `PAYMENT_NOT_FOUND` (404) — perfil (a) sobre `payment_ref` inexistente; `PAYMENT_INVALID_STATE` (409) — já `settled`/`refunded`/`voided`; demais erros de §5.1 no perfil (b) |

### 5.3 `payment.refund` — estorno auditado

Estorno é **evento compensatório aditivo**, nunca remoção — o
`payment.settled` original permanece na série (aceite: estorno com
histórico, §7).

```json
"payload": { "payment_ref": "pay_synth42", "amount_cents": 12000, "reason": "erro operacional: pax informado 4, correto 2 — estorno integral" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `payment` `settled`; `reason` obrigatório (texto operacional curto — `pii`-adjacente); `amount_cents` (omitido = saldo restante) ≤ `amount_cents − refunded_amount_cents` |
| Transição | emite `payment.refunded` (o evento carrega o `amount_cents` estornado e o `reason`); `refunded_amount_cents += n`; atingiu `amount_cents` ⇒ `state=refunded`, `refunded_at=server_timestamp` |
| Parcial × total | estorno parcial mantém `settled` — o documento ancorado continua `issued` e **não** anulável (`PAYMENT_STILL_SETTLED`); estorno total torna o `payment` `refunded` e libera `receipt.void` |
| Conflitos | `PAYMENT_NOT_FOUND` (404); `PAYMENT_NOT_SETTLED` (409) — `authorized`/`voided`/`refunded` não estorna (autorização não confirmada usa `payment.void`); `REFUND_EXCEEDS_AMOUNT` (409); `FORBIDDEN_PLACE` (403); operador: somente na **mesma sessão** que emitiu o pagamento |

### 5.4 `payment.void` — anular autorização não confirmada

```json
"payload": { "payment_ref": "pay_synth44", "reason": "PIX nao confirmado pelo cliente — desistencia" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `payment` `authorized`; `reason` obrigatório |
| Transição | `authorized → voided` (terminal), grava `voided_at`, emite `payment.voided`; a autorização original permanece na série |
| Conflitos | `PAYMENT_NOT_FOUND` (404); `PAYMENT_ALREADY_SETTLED` (409) — pagamento confirmado usa `payment.refund`; `FORBIDDEN_PLACE` (403); operador: somente na **mesma sessão** |

### 5.5 `payment.correct` — correção auditável

Padrão `session.correct` (`monitoring-session.md` §6): evento
compensatório `payment.corrected` com `supersedes_event_id`.

| Aspecto | Regra |
|---|---|
| Corrigíveis | `method_ref`, `channel` (estados não terminais); `amount_cents` **somente** em `authorized` — depois de `settled`, erro de valor = `payment.refund` + novo `payment_ref` |
| Não corrigíveis | `payment_ref`, `linked_ref`, `place_id`, `session_id`, `currency`, timestamps — identidade e lastro são imutáveis |
| Papel | somente corretor (§10); `payment` `refunded`/`voided` não se corrige (`PAYMENT_NOT_CORRECTABLE` 409) — estado terminal é fato histórico |

## 6. Comandos `print.*`

### 6.1 `print.request` — enfileirar/reenviar job

```json
"payload": {
  "document_kind": "receipt",
  "linked_ref": "rcp_synth01",
  "printer_ref": "prn_synth01",
  "session_id": "ses_synth01",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Uso | **Reenvio** após `print.failed` (falha física resolvida) ou redirecionamento para outra `printer_ref`; a **primeira** impressão é enfileirada automaticamente pelo evento do documento (`receipt.issue` → `print.requested`) — o comando explícito não é o caminho normal |
| Pré-condição | `session_id` `open` do `device_id`; documento de `linked_ref` existe e está emitível (`receipt`/`queue_ticket` `issued`); `printer_ref` pareada ao `device_id`; **nenhum** job `requested` para `(linked_ref, reprint_count)` vigente |
| `reprint_count` | derivado pelo servidor do documento de origem (`receipt.reprint_count` na família `receipt`); reenvio de job falho mantém o contador — falha física não é via nova |
| Transição | cria `print_job(state=requested)` com `print_ref` novo; emite `print.requested` |
| Conflitos | `PRINT_DOCUMENT_NOT_FOUND` (404) — inclui `document_kind=voucher` (GAP); `PRINT_DOCUMENT_VOIDED` (409); `PRINT_JOB_IN_FLIGHT` (409); `PRINT_ALREADY_COMPLETED` (409) — via física nova sobre job concluído exige reimpressão auditada no documento (`receipt.reprint`); `PRINTER_NOT_PAIRED` (409); `SESSION_NOT_OPEN` (409); `FORBIDDEN_PLACE` (403) |

### 6.2 `print.complete` — reportar sucesso

Reporte do **dispositivo** que gerencia a impressora (saída da
`PrinterAdapter`, tarefa 6.3).

```json
"payload": { "print_ref": "prj_synth02" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `print_ref` existe, `state=requested`, pertence ao escopo do ator/dispositivo |
| Transição | `requested → completed` (terminal), grava `finished_at`; emite `print.completed` |
| Conflitos | `PRINT_JOB_NOT_FOUND` (404); `PRINT_JOB_TERMINAL` (409); `FORBIDDEN_PLACE` (403) |

### 6.3 `print.fail` — reportar falha

```json
"payload": { "print_ref": "prj_synth01", "error_kind": "paper_jam", "detail": "papel travado na alimentacao" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `print_ref` `requested`; `error_kind` enum obrigatório; `detail` opcional curto |
| Transição | `requested → failed` (terminal do job); emite `print.failed` — **não** desfaz documento nem pagamento (invariante de `receipt.md` §6); o operador reenvia com `print.request` ou reimprime pelo documento |
| Conflitos | `PRINT_JOB_NOT_FOUND` (404); `PRINT_JOB_TERMINAL` (409); `FORBIDDEN_PLACE` (403) |

### 6.4 `print.reprinted` — evento sem comando próprio

`print.reprinted` é emitido **somente em cascata**: quando o documento de
origem autoriza reimpressão (`receipt.reprint` → `receipt.reprinted`), o
servidor enfileira o job `print.reprinted` com o `reprint_count` já
incrementado. **Não existe `print.reprint` nesta versão** (registro D2):
reimpressão física sem auditoria do documento não é possível; `voucher` —
única família sem contrato de reimpressão próprio — ainda não é emitível.

Eventos em cascata (`print.requested` de `receipt.issue`, `print.reprinted`
de `receipt.reprint`) herdam `actor_id`/`device_id`/`session_id` do comando
de origem e circulam na série de eventos com `event_id` próprio — a resposta
do comando de origem continua sendo o envelope da entidade comandada.

### 6.5 `print.correct` — correção auditável

| Aspecto | Regra |
|---|---|
| Corrigíveis | `printer_ref` (job roteado à impressora errada — só enquanto `requested`), `error_kind`, `detail` (classificação do reporte) |
| Não corrigíveis | `print_ref`, `linked_ref`, `document_kind`, `reprint_count`, `state`, timestamps — job terminal é fato físico; erro de vínculo exige novo `print.request` |
| Papel | somente corretor (§10); evento `print.corrected` com `supersedes_event_id` |

## 7. Estorno, anulação e histórico (aceite)

1. **Série imutável por `payment_ref`**: `authorized → settled → refunded
   (×n)` e `voided`/`corrected` são eventos aditivos; a consulta
   `GET /v1/payments/{payment_ref}/events` devolve a série completa — é ela
   que prova que o estorno preservou o evento original.
2. `refunded_amount_cents` do estado corrente = soma dos
   `payment.refunded`; divergência série×estado é sinal de perda de evento
   (spec de qualidade, tarefa 11.3).
3. `payment.voided` idem: o `payment.authorized` original permanece na
   série — anulação nunca apaga.
4. Impressão: a série de jobs por `linked_ref` (`requested`/`reprinted`/
   `failed`/`completed`) somada ao `reprint_count` do documento prova cada
   via física emitida — reconciliável com `receipt.reprint_count`
   (`receipt.md` §6, invariante 2).

## 8. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/payments/{payment_ref}` | Estado corrente (chave natural de `payment.authorize`/`settle`) |
| `GET /v1/payments/{payment_ref}/events` | Série completa — histórico de estorno/correção (aceite) |
| `GET /v1/payments?session_id={s}` | Reconciliação pós-restart (F4) e insumo do fechamento diário (6.4) |
| `GET /v1/print_jobs/{print_ref}` | Estado corrente do job |
| `GET /v1/print_jobs?device_id={d}&state=requested` | Fila de impressão pendente do tablet — job `requested` sobrevive a restart (F4) |
| `GET /v1/print_jobs?linked_ref={ref}` | Todos os jobs/vias de um documento — inclui reprints e falhas |

## 9. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `reason`,
`detail`) só no stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `payment.authorized/settled/refunded/voided/corrected` e `print.requested/completed/failed/reprinted/corrected` completos + snapshots | — |
| Turista / Display | nada — a conferência pública do documento (`verify`, `receipt.md` §8) já exclui `payment.*`; impressão não é projeção pública | tudo |
| Pesquisa | agregados por atrativo/período: `method_ref`, `channel`, faixas de `amount_cents`, taxa de estorno; taxa de falha/reimpressão por `document_kind` (confiabilidade operacional) | `payment_ref`, `print_ref`, `linked_ref`, `actor_id`, `device_id`, `reason`, `detail` |

## 10. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `payment.authorize`/`settle` | `payment.refund` | `payment.void` | `payment.correct` | `print.request` | `print.complete`/`fail` | `print.correct` | leitura operacional |
|---|---|---|---|---|---|---|---|---|
| Operador | atr, sessão própria | atr, **mesma sessão** | atr, **mesma sessão** | não | atr | device dono do job | não | seu atrativo |
| Gerente | emp | emp | emp | não | emp | — | não | seu empreendimento |
| Coordenador | — | ter | ter | sim | ter | — | sim | território |
| Admin técnico | — | — | — | sim | — | — | sim | tudo + auditoria |

Turista e agência/guia: nenhum comando — a agência produz a transação de
origem (`linked_ref`); a cobrança e a impressão são atos do operador do
atrativo.

## 11. Decisões e divergências registradas

| # | Registro | Encaminhamento |
|---|---|---|
| D1 | `payment.settle` cria `settled` direto com `payment_ref` inédito (pagamento imediato) — excede o ciclo `authorize → settle` literal | Justificado: sem gateway, métodos imediatos (dinheiro, PIX conferido no ato) não têm fase de autorização real; mesmo expediente do `visit.enter` direto (`queue-visit.md` §5.2). Confirmar na revisão da #86 |
| D2 | `print.reprinted` existe só como evento em cascata — nenhum `print.reprint` na v1; reenvio de job falho = `print.request` com o mesmo `reprint_count` | Elimina via física sem auditoria de documento; revisitar quando `voucher` tiver ciclo de vida (GAP) |
| D3 | Payload mínimo da taxonomia §2.5 lista `status` para `print_event` — resolvido pelo `state` do job somado ao verbo do evento; sem campo `status` redundante | Registro de interpretação da taxonomia |
| D4 | `document_kind=voucher` consta no enum mas não é emitível | GAP de #5 preservado — não inventa ciclo de vida |
| D5 | "Confirmado" = ato do operador, não retorno de provedor | Sem gateway por desenho do epic #6; homologação/gateway real = `#manual` (decomposição §3) |

## 12. Plano de validação automatizada (sem API ainda)

1. Exemplos `examples/payment-print-*.json` validam contra
   `schema/command-envelope.schema.json` (requests e respostas) —
   verificação executada nesta entrega e reexecutável em CI quando o job
   de contratos for adicionado.
2. Aceites que viram teste da API: dedup por `idempotency_key`,
   `PAYMENT_REF_ALREADY_EXISTS`, `PAYMENT_NOT_SETTLED` e
   `REFUND_EXCEEDS_AMOUNT` nos estornos, `PAYMENT_ALREADY_SETTLED` no void
   de confirmado, `PRINT_ALREADY_COMPLETED` bloqueando via física sem
   reimpressão auditada, invariante `refunded_amount_cents ≤ amount_cents`,
   `reprint_count` derivado do documento (nunca proposto pelo cliente).
3. Revisão cruzada: taxonomia §2.4/§2.5 (famílias e payloads mínimos),
   `receipt.md` §4.1/§4.3/§10 (fronteiras `settled`, `PAYMENT_STILL_SETTLED`,
   cascata de impressão), matriz §2/§5 (classes e papéis), THREAT_MODEL
   §3.4 (reimpressão auditada).

## 13. Fora de escopo

- `PrinterAdapter` (6.3 — capacidades LAN/USB/Bluetooth e estados),
  fechamento diário e conciliação (6.4), catálogo de métodos de pagamento
  (6.5), ciclo de vida de `voucher` (GAP de #5).
- Gateway/PSP, maquininha, emissão fiscal, integração ERP — decisão
  contábil/provedor, `#manual`.
- Implementação de API, store de eventos, driver físico ou qualquer código.
- Mapeamento legado→canônico: o app atual **não possui** collections de
  pagamento/impressão — nada a mapear nesta entrega (diferente de
  `queue-visit.md` §7).
- Cartografia/DRP — domínio separado.
