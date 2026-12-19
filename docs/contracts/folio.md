# Spec — Conta unificada de estadia (`guest_folio` — pousada+restaurante)

- **Status:** `APPROVED` — spec da onda CAMPO (`FOL-01`, fila de
  auto-desenvolvimento), aprovada com ressalvas pelo mantenedor em
  2026-12-17; as 4 ressalvas e os ajustes menores da revisão estão
  incorporados neste texto (saldo derivado pós-transferência, bloqueio de
  `folio.transfer` com pedido aberto, cascata `kitchen` × `credit_limit`,
  `account_token` condicional a `kind=stay`). A "conta unificada" (comanda/folio) lança consumo
  de restaurante, diárias e extras na conta da estadia e acerta tudo no
  checkout — incluindo o regime dominante do Jalapão, o grupo de agência
  que liquida em lote.
- **Seed:** [`../research/CONTA-UNIFICADA-POUSADA.md`](../research/CONTA-UNIFICADA-POUSADA.md)
  (SPEC-SEED M3-CONTA) — fatos `OBSERVED`/`INFERRED` lá marcados. Nenhuma
  fonte observou conta unificada digital operando numa pousada do Jalapão
  (hoje: verbal/papel); este contrato transpõe o padrão PMS/PDV para o
  contexto offline-first medido no piloto.
- **Escopo:** as entidades **`guest_folio`** (conta de estadia 1:1 com
  `res_*` ou conta de agência `kind=agency` liquidada em lote),
  **`folio_charge`** (lançamento de consumo com subconta por hóspede) e
  **`meal_order`** (encomenda de refeição com cutoff configurável); os
  comandos `folio.open`, `folio.close`, `folio.transfer`, `folio.correct`,
  `charge.post`, `charge.void`, `charge.correct`, `order.place`,
  `order.confirm`, `order.cancel` e `order.fulfill`; o settlement como
  `payment` existente com `linked_ref=fol_*` (**pagamento misto**: N
  payments por folio); a página pública `/conta/<token>`; os novos
  `document_kind` `folio_statement` e `kitchen_order`; e os findings
  `open_folio`/`folio_unpaid_exit` do `daily_close`. Monitoramento
  turístico apenas — cartografia/DRP é domínio separado. **Nenhuma
  collection existente é alterada; nenhuma API implementada — este
  documento é especificação.**
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23), dinheiro/
  impressão [`payment-print-events.md`](./payment-print-events.md) (#86),
  catálogo de métodos [`payment-methods-config.md`](./payment-methods-config.md)
  (#89 — `kind=agency_invoice` já cobre conta de agência), documento
  operacional [`receipt.md`](./receipt.md) (#85), fechamento
  [`daily-close.md`](./daily-close.md) (#88), superfície/token público de
  [`queue-notification.md`](./queue-notification.md) (QUEUE-01),
  `PrinterAdapter` de [`printer-adapter.md`](./printer-adapter.md) (PRN-01),
  taxonomia [`events/README.md`](./events/README.md) (#97), entidade
  `reservations` implementada por RES-01 (commit `d7eadc9` — ciclo
  `reserva → no_local → concluida`, `channel`, `table_label`), política de
  timezone [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) e matriz de
  acesso [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)
  (#13, aprovada).
- **Dependência declarada — GAP `reservation_event`:** a linha da fila
  declara "depende de RES-01 fechar o GAP `reservation_event`". RES-01
  entregou a entidade operacional `reservations` com ciclo de estadia
  (base real deste contrato), mas **não** tipificou `reservation_event`
  canônico — a divergência permanece registrada na taxonomia
  (`events/README.md` §5; `enterprise-indicators.md` G1: decisão humana na
  revisão da #97/#117). Este spec **ancora o folio na entidade `res_*`
  existente** e não inventa o tipo canônico: quando `reservation.*`
  for decidido, `reservation_ref` continua resolvendo a mesma estadia
  (registro D1, §16).
- **Exemplos:** payloads inline — identificadores **sintéticos**.
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Princípios

1. **O folio é da estadia, não do turista.** `guest_folio` nasce 1:1 com a
   reserva `res_*` no check-in (`no_local`) e morre no acerto do checkout
   — nunca carrega nome, telefone ou documento de hóspede (`guest_name`/
   `contact_phone` da reserva ficam no stream operacional da reserva,
   jamais no folio nem em projeções dele). A exceção estrutural é a conta
   de **agência** (`kind=agency`), que pertence à pessoa jurídica parceira
   e agrega N estadias por período.
2. **Charge ≠ payment.** `folio_charge` é débito de consumo; o acerto é o
   `payment` já contratado (GH-86) com `linked_ref=fol_*` e `method_ref`
   do catálogo do empreendimento (GH-89). **Pagamento misto é natural:**
   um folio liquida com N payments (parte dinheiro + parte PIX + resto
   `agency_invoice` deferred). Nenhum comando `payment.*` novo existe.
3. **Saldo é derivado, nunca digitado.** `saldo(folio) =
   Σ charge.posted.amount_cents − Σ payment.settled.amount_cents` —
   mesmo princípio do `daily_close` (GH-88 §1.1). Nenhum campo de saldo
   é persistido; leituras derivam no cursor da série. O somatório de
   charges considera **apenas os lançamentos atualmente atribuídos ao
   `folio_ref` e em estado `posted`** — ou seja, após aplicar o último
   evento compensatório de cada charge: `charge.transferred` (reatribui
   ao folio destino — §6.3), `charge.corrected` e `charge.voided` (§6.5)
   retiram o valor do somatório do folio de origem. Sem esse filtro o
   folio de origem de uma transferência continuaria exibindo saldo.
4. **Elegibilidade no ato do lançamento** (anti-erro-clássico da seed
   §2.3): `charge.post` exige folio `open` **e** estadia `no_local`
   (`STAY_NOT_IN_HOUSE`) — bloqueia "quarto que já fez checkout" e
   "número de quarto alheio". A seleção da estadia é por lista na tela,
   nunca por digitação de número de quarto.
5. **Lançamento funciona offline no tablet.** `charge.post`,
   `order.place`/`fulfill` e os `payment.*` entram na outbox transacional
   com `idempotency_key` (SYNC-01) — a janta de uma pousada sem sinal
   não pode depender de rede. Confirmar depois não é defeito: `payment`
   `authorized` (deferred) não segura o checkout — vira `open_payment`
   no fechamento, não refém na recepção.
6. **Cutoff é dados de cozinha, não comanda.** O produto do `meal_order`
   é a contagem de covers por serviço — a cozinha compra/prepara por
   cabeça ("37 jantares confirmados às 16h02"). O cutoff é configurável
   por `place_id` (default **16:00 `America/Sao_Paulo`** — evidência
   regimento São Félix/Por Enquanto, seed §3.1) e a recusa nomeada é
   `ORDER_CUTOFF_PASSED`.
7. **Dia civil BRT, armazenamento UTC.** `service_date`, cutoff e extratos
   seguem `America/Sao_Paulo` ([`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md));
   a verdade temporal é `server_timestamp`; `occurred_at` é informativo.
   Checkout de madrugada é regime real (recepção 6h–23h, saídas 7h–8h) —
   mitigado por pré-fechamento na véspera e `closed_unpaid` declarado, §11.
8. **Nada se apaga.** Void, correção e transferência são eventos
   compensatórios na série imutável (`*.corrected` com
   `supersedes_event_id`) — extrato itemizado é a evidência de disputa
   (seed §2.2); a autoridade de estorno segue limiar por papel, §13.

## 2. Entidade `guest_folio` — campos (`entity_id` = `folio_ref`)

Recurso criado por `folio.open`; `entity` do envelope de resposta =
`"guest_folio"`. Classe de dados: **`operacional`** — o rótulo público da
conta (`room_label`) é gerado pelo sistema e nunca contém nome de hóspede
(mesma regra de `ticket_label`, `receipt.md` §2).

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `folio_ref` | string (`fol_*`) | sim | `operacional` | Referência opaca proposta **pelo cliente** — chave natural de reconciliação F4 (mesmo padrão de `payment_ref`/`visit_ref`) |
| `place_id` | string | sim | `operacional` | Empreendimento (pousada/restaurante) dono da conta — escopo `emp` do gerente |
| `kind` | enum | sim | `operacional` | `stay` (conta de uma estadia, 1:1 com `res_*`) \| `agency` (conta corrente de agência, 1:N estadias, liquidada em lote por período) |
| `reservation_ref` | string (`res_*`) | condicional | `operacional` | **Obrigatório e único** quando `kind=stay` — a estadia à qual a conta pertence; `null` em `agency` |
| `agency_ref` | string | condicional | `operacional` | Referência opaca à agência parceira — obrigatório quando `kind=agency` (também usado por `folio.transfer`, §6.3). Pessoa jurídica parceira — não é `pii` de turista |
| `period` | string `YYYY-MM` | condicional | `operacional` | Competência da conta agência — com `agency_ref` forma a chave natural; `null` em `stay` |
| `room_label` | string | condicional | `operacional` | Designação humana gerada pelo sistema da unidade de cobrança (ex.: `"Q-03"`, `"H-042"`, `"MESA 4"` — pode reutilizar `table_label` da reserva); obrigatória em `stay`, **proibido** nome de hóspede (campo livre é `pii`) |
| `subfolios` | array de string | não | `operacional` | Subcontas por hóspede/acompanhante dentro do folio — rótulos gerados `H-1…H-n` (§2.1); default `[]` = conta única |
| `credit_limit_cents` | integer ≥0 \| null | não | `operacional` | Teto de lançamentos `posted` simultâneos (limite de crédito da prática de conta corrente — seed §4); `null` = sem teto. Config do empreendimento/agência, alterável por `folio.correct` |
| `account_token` | string \| null | condicional (servidor) | `operacional` | Token opaco de alta entropia que abre `/conta/<token>` — emitido no `folio.opened` e reemitível pelo operador (§9), revogado no desfecho do folio + TTL máximo de 24h desde a emissão. **Obrigatório quando `kind=stay`; `null` quando `kind=agency`** — conta de agência é superfície B2B e não tem link público de turista. **Nunca** em projeções nem logs; servidor persiste verificador, não o token em claro |
| `account_token_issued_at` | RFC 3339 UTC \| null | condicional (servidor) | `operacional` | Emissão do token vigente (abertura ou última reemissão) — âncora do teto de 24h no Hub (§9). Gravado em todo `stay` novo/reemitido; `null` só em folio legado pré-reemissão (teto ancorado em `opened_at`) e em `agency` |
| `session_id` | string | sim | `operacional` | Sessão `open` que registrou a abertura (check-in) |
| `state` | enum | sim (servidor) | `operacional` | `open` \| `settled` \| `closed_unpaid` \| `transferred` — §7.1 |
| `opened_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `server_timestamp` do `folio.opened` |
| `settled_at` / `closed_at` | RFC 3339 UTC \| null | (servidor) | `operacional` | `server_timestamp` do `folio.settled` / do `folio.closed_unpaid` ou `folio.transferred` |

**Chaves naturais:** `stay` → `(reservation_ref)` — no máximo um folio
`open` por estadia; `agency` → `(agency_ref, period)` — no máximo um
folio `open` por agência×competência. Colisão rejeita
`FOLIO_ALREADY_OPEN` (409) com o `entity_id` vigente (mesmo expediente de
`SESSION_ALREADY_OPEN`).

### 2.1 Subcontas (`subfolios`)

`subfolio` é **rótulo de subconta dentro do folio**, não entidade: serve
para separar "diária+jantar do grupo" (conta principal, `subfolio_ref`
nulo) de "bebidas e extras de cada hóspede" (`H-1`, `H-2`…) — o caso real
de quartos compartilhados de grupo (seed §4). Os rótulos são gerados pelo
sistema (sem nome), declarados em `subfolios` na abertura ou adicionados
via `folio.correct`; um `charge` com `subfolio_ref` fora da lista rejeita
`SUBFOLIO_NOT_FOUND` (409). O extrato agrega por subconta; o saldo é do
folio inteiro.

## 3. Entidade `folio_charge` — campos (`entity_id` = `charge_ref`)

Recurso criado por `charge.post` ou em cascata por `order.fulfill`;
`entity` = `"folio_charge"`. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `charge_ref` | string (`chg_*`) | sim | `operacional` | Referência opaca proposta **pelo cliente** — chave natural; idempotência F3/F4 |
| `folio_ref` | string (`fol_*`) | sim | `operacional` | Folio de destino — deve estar `open` (§6.4) |
| `place_id` | string | sim | `operacional` | Empreendimento — deriva do folio, validado contra o ator |
| `session_id` | string | sim | `operacional` | Sessão que lançou (do comando ou herdada do `order.*` em cascata) |
| `kind` | enum | sim | `operacional` | `dinner` \| `lunch` \| `breakfast` \| `lodging` \| `service` \| `product` \| `fee` — taxonomia mínima de consumo (seed §6.1) |
| `label` | string ≤80 | sim | `operacional` | Item exibido no extrato (ex.: `"Jantar"`, `"Cerveja 600ml"`, `"Diária 12/08"`) — valor de catálogo do dia ou texto curto estruturado; **proibido** nome de hóspede |
| `qty` | integer ≥1 | sim | `operacional` | Quantidade |
| `unit_amount_cents` | integer ≥0 | sim | `operacional` | Preço unitário em centavos — do catálogo do dia ou declarado; `0` válido (item incluso no pacote — auditável como charge, não como "grátis" verbal) |
| `amount_cents` | integer ≥0 | sim (servidor) | `operacional` | `qty × unit_amount_cents` — **derivado pelo servidor**, nunca proposto divergente pelo cliente (payload divergente rejeita `CHARGE_AMOUNT_MISMATCH` 422) |
| `subfolio_ref` | string \| null | não | `operacional` | Subconta de hóspede (§2.1) — `null` = conta principal da estadia |
| `service_date` | string `YYYY-MM-DD` | sim | `operacional` | Dia civil BRT do consumo — permite lançar na véspera o jantar de hoje sem confundir o dia do serviço com o `server_timestamp` |
| `source` | enum | sim | `operacional` | `app_tablet` (operador) \| `kitchen` (cascata de `order.fulfill`). `tourist_qr` é **reservado** — em v1 o turista nunca lança charge direto: ele faz `order.place`/`order.cancel` (§9) e o charge nasce na cascata do `order.fulfill` com `source=kitchen` |
| `order_ref` | string (`ord_*`) \| null | condicional | `operacional` | Presente quando o charge nasce de `order.fulfill` — lastro da cascata |
| `state` | enum | sim (servidor) | `operacional` | `posted` \| `voided` — §7.2 |
| `voided_at` / `void_reason` / `voided_by` | RFC 3339 UTC / string / string | quando `voided` | `operacional` | Preenchidos pelo `charge.voided` — `void_reason` é texto livre `pii`-adjacente |
| `posted_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `server_timestamp` do `charge.posted` |

## 4. Entidade `meal_order` — campos (`entity_id` = `order_ref`)

Recurso fino criado por `order.place`; `entity` = `"meal_order"`. É o
pedido de refeição do dia (jantar encomendado até o cutoff), não uma
comanda à la carte. Classe de dados: **`operacional`**.

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---|---|---|
| `order_ref` | string (`ord_*`) | sim | `operacional` | Referência opaca proposta **pelo cliente** (tablet) ou pelo Hub em nome do turista (§9) — chave natural |
| `folio_ref` | string (`fol_*`) | sim | `operacional` | Folio da estadia que encomenda — deve estar `open` |
| `place_id` | string | sim | `operacional` | Deriva do folio |
| `session_id` | string \| null | condicional | `operacional` | Sessão do operador; `null` quando `source=tourist_qr` (canal público sem sessão de monitoramento — registro D4) |
| `service` | enum | sim | `operacional` | `dinner` \| `lunch` \| `breakfast` — o serviço encomendado |
| `service_date` | string `YYYY-MM-DD` | sim | `operacional` | Dia civil BRT do serviço |
| `covers` | integer ≥1 | sim | `operacional` | Quantos pratos preparar — **o dado da cozinha**; `source=tourist_qr` limita ao `pax_qty` da estadia (`ORDER_COVERS_EXCEEDED` 422) |
| `item_label` | string ≤80 \| null | não | `operacional` | Nome do menu do dia (ex.: `"Jantar — frango caipira"`); exibido à cozinha e no extrato |
| `unit_amount_cents` | integer ≥0 \| null | não | `operacional` | Preço do cover quando vendido à parte; `null`/`0` em refeição inclusa no pacote (o `charge` em cascata registra o valor acordado, inclusive zero — a auditoria do pacote é do `folio`/`payment` da agência) |
| `cutoff_at` | RFC 3339 UTC | sim (servidor) | `operacional` | `service_date` + `meal_cutoff_local` do `place_id` (config, default `"16:00"` BRT) convertido a UTC — §6.8 |
| `notes` | string ≤200 \| null | não | `operacional` | Restrição/preferência curta (ex.: `"1 vegetariano"`) — `pii`-adjacente; vai à cozinha, nunca a projeções de terceiros |
| `source` | enum | sim | `operacional` | `app_tablet` \| `tourist_qr` |
| `state` | enum | sim (servidor) | `operacional` | `placed` \| `confirmed` \| `cancelled` \| `fulfilled` — §7.3 |
| `placed_at` / `confirmed_at` / `cancelled_at` / `fulfilled_at` | RFC 3339 UTC \| null | (servidor) | `operacional` | `server_timestamp` de cada transição |

## 5. Settlement — `payment` existente, `linked_ref=fol_*`

**Não há entidade `folio_settlement`.** O acerto é o ciclo `payment.*`
de `payment-print-events.md` §5 sem nenhum comando novo:

- Cada parcela é um `payment` com `linked_ref=fol_*`, `method_ref` do
  catálogo do empreendimento (`payment-methods-config.md`) e `channel`
  coerente (`walk_in`/`online` para hóspede; `agency` para lote de
  agência via método `kind=agency_invoice`, `settlement=deferred`).
- **Pagamento misto:** saldo R$ X liquidado por `pay_1` dinheiro +
  `pay_2` PIX + `pay_3` `agency_invoice` — o folio vira `settled` quando
  `Σ payment.settled ≥ Σ charge.posted` (princípio 3). `payment`
  `authorized` pendente mantém o folio `open` com saldo parcial — o
  checkout **não bloqueia** (princípio 5; o pendente vira finding
  `open_payment` + `open_folio` no fechamento).
- **Agência (líquido em lote):** charges do pacote do grupo são lançados
  no folio `kind=agency` (ou transferidos a ele, §6.3); ao fim da
  competência, **um** `payment` `channel=agency` com `method_ref`
  `agency_invoice` liquida o período — espelho da prática "saldo
  acumulado que se liquida contra nota/transferência" (seed §4).
- Estorno segue `payment.refund` existente; a série por `payment_ref` é
  a trilha (`payment-print-events.md` §7).

## 6. Comandos (envelope de `monitoring-session.md` §1–§3)

### 6.1 `folio.open` — abrir a conta

```json
"payload": {
  "folio_ref": "fol_synth01",
  "place_id": "plc_synth_pou01",
  "session_id": "ses_synth02",
  "kind": "stay",
  "reservation_ref": "res_synth07",
  "room_label": "Q-03",
  "subfolios": ["H-1", "H-2"],
  "credit_limit_cents": null,
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Perfis | **(a) cascata do check-in:** emitido junto ao check-in da reserva (`res_* → no_local`) — o operador não abre conta em tela separada; **(b) explícito:** `kind=agency` (payload `agency_ref` + `period`, sem `reservation_ref`/`room_label`) ou `stay` quando o check-in não cascateou (recuperação) |
| Pré-condição | `place_id` ativo e autorizado ao ator; `session_id` `open`; `stay` → `reservation_ref` existe, pertence ao `place_id` e está `no_local`; `agency` → `agency_ref` + `period` válidos (`YYYY-MM`, competência corrente ou futura) |
| Chave natural | `(reservation_ref)` em `stay`; `(agency_ref, period)` em `agency` — §2 |
| Transição | cria `guest_folio(state=open, opened_at=server_timestamp)` com `account_token` atribuído; emite `folio.opened` |
| Conflitos | `FOLIO_ALREADY_OPEN` (409); `RESERVATION_NOT_FOUND` (404); `STAY_NOT_IN_HOUSE` (409) — reserva ainda `reserva` ou já `concluida`/`cancelada`; `FOLIO_KIND_INVALID` (422) — `stay` sem `reservation_ref`, `agency` sem `agency_ref`/`period`; `ROOM_LABEL_REQUIRED` (422); `FORBIDDEN_PLACE` (403); `SESSION_NOT_OPEN` (409) |

### 6.2 `folio.close` — tentativa de acerto

```json
"payload": { "folio_ref": "fol_synth01", "mode": "unpaid", "reason": "hospede saiu 7h10 antes da recepcao abrir — acordo PIX pendente", "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `folio_ref` existe e está `open` |
| Transição | **saldo = 0** → `settled`, `settled_at=server_timestamp`, emite `folio.settled` (o `account_token` revoga — §9); **saldo > 0** → exige `mode="unpaid"` + `reason` obrigatório → `closed_unpaid`, `closed_at`, emite `folio.closed_unpaid` — a base do finding `folio_unpaid_exit` (§11) |
| Conflitos | `FOLIO_NOT_FOUND` (404); `FOLIO_NOT_OPEN` (409) — já `settled`/`closed_unpaid`/`transferred`; `FOLIO_BALANCE_UNSETTLED` (409) — saldo > 0 sem `mode="unpaid"`+`reason` |

### 6.3 `folio.transfer` — mover charges para a conta da agência

Walk-in cujo consumo a agência assume, ou reserva `channel=agency`
lançada por engano na conta da estadia — o destino é o folio
`kind=agency` `open` da `(agency_ref, period)` (criado por `folio.open`
perfil b se ainda não existir).

```json
"payload": { "folio_ref": "fol_synth01", "agency_folio_ref": "fol_synth_ag01", "reason": "agencia confirmou faturamento do grupo", "source": "app_tablet" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `folio_ref` `open` `kind=stay`; `agency_folio_ref` `open` `kind=agency` no mesmo `place_id`; **papel gerente** (§13) — transferir saldo para faturamento é decisão de crédito; **nenhum `meal_order` em `placed`/`confirmed` no folio de origem** — pedido aberto ainda não virou charge e o folio de origem se tornaria terminal antes do `order.fulfill`, que falharia com `FOLIO_NOT_OPEN` |
| Transição | para cada `charge` `posted` do folio de origem emite `charge.transferred` (evento compensatório que reatribui o charge ao folio destino — a série por `charge_ref` preserva o lançamento original); folio de origem → `transferred` (`closed_at`), emite `folio.transferred` com a lista de `charge_ref`s; o saldo migra com os charges e o folio origem encerra sem acerto direto |
| Conflitos | `FOLIO_NOT_FOUND` (404); `FOLIO_NOT_OPEN` (409); `AGENCY_FOLIO_REQUIRED` (409) — destino não é `kind=agency` `open`; `TRANSFER_SCOPE_MISMATCH` (409) — `place_id` divergente; `ORDER_PENDING` (409) — existe `meal_order` `placed`/`confirmed` no folio de origem: o operador cumpre (`order.fulfill`) ou cancela (`order.cancel`) o pedido antes de transferir; `FORBIDDEN_ROLE` (403) |

### 6.4 `charge.post` — lançar consumo

```json
"payload": {
  "charge_ref": "chg_synth11",
  "folio_ref": "fol_synth01",
  "kind": "product",
  "label": "Cerveja 600ml",
  "qty": 2,
  "unit_amount_cents": 1200,
  "subfolio_ref": "H-1",
  "service_date": "2026-12-08",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `folio_ref` `open` — `FOLIO_NOT_OPEN` (409); `kind=stay` → estadia `no_local` — `STAY_NOT_IN_HOUSE` (409); `subfolio_ref ∈ subfolios` — `SUBFOLIO_NOT_FOUND` (409); saldo projetado `≤ credit_limit_cents` quando configurado — `CREDIT_LIMIT_EXCEEDED` (409); `service_date` é dia civil BRT válido (consumo futuro além de amanhã rejeita `CHARGE_DATE_INVALID` 422) |
| Chave natural | `charge_ref` — colisão rejeita `CHARGE_REF_ALREADY_EXISTS` (409) com o `entity_id` vigente; `idempotency_key` repetida → `duplicate` (F3) |
| Transição | cria `folio_charge(state=posted)` com `amount_cents` derivado; emite `charge.posted` |
| Lançamento ≤3 toques | seletor do catálogo do dia (`kind`+`label`+preço pré-configurados) → quantidade → confirmar; subconta só quando o folio tem `subfolios` |

### 6.5 `charge.void` — estorno de lançamento

| Aspecto | Regra |
|---|---|
| Pré-condição | `charge_ref` `posted`; folio `open` — charge de folio `settled`/`closed_unpaid`/`transferred` não voida (`FOLIO_NOT_OPEN` 409): o dinheiro já acertado se corrige por `payment.refund`, e a divergência restante é declarada no fechamento (`folio_writeoff`, §11) |
| `reason` | obrigatório (texto operacional curto — `pii`-adjacente) |
| Autoridade | operador voida até `void_limit_cents` do empreendimento (config; default: `0` — qualquer estorno exige gerente) — limiar de estorno do protocolo de disputa (seed §2.3); acima, papel gerente |
| Transição | `posted → voided`, grava `voided_*`, emite `charge.voided` — compensatório, o `posted` permanece na série |
| Conflitos | `CHARGE_NOT_FOUND` (404); `CHARGE_NOT_POSTED` (409); `VOID_EXCEEDS_AUTHORITY` (403); `FORBIDDEN_PLACE` (403) |

### 6.6 `folio.correct` / `charge.correct` — correção auditável

Padrão `session.correct` (`monitoring-session.md` §6): evento
compensatório `folio.corrected` / `charge.corrected` com
`supersedes_event_id`; papel corretor (§13).

| Entidade | Corrigíveis | Não corrigíveis |
|---|---|---|
| `guest_folio` | `room_label`, `subfolios` (adicionar/remover subconta sem charges), `credit_limit_cents`, `period` (agency ainda `open`) | `folio_ref`, `kind`, `reservation_ref`, `agency_ref`, `account_token`/`account_token_issued_at` (só pela reemissão, §9), `state`, timestamps |
| `folio_charge` | `label`, `qty`, `unit_amount_cents`, `subfolio_ref`, `kind`, `service_date` — só em `posted` (valor errado em `voided` é fato histórico) | `charge_ref`, `folio_ref`, `source`, `order_ref`, `amount_cents` (derivado), `state`, timestamps |

`charge.correct` em `qty`/`unit_amount_cents` recomputa `amount_cents` —
o evento `charge.corrected` carrega o novo derivado; `state=voided` ou
folio não `open` rejeita `FOLIO_NOT_OPEN`/`CHARGE_NOT_POSTED` (409).

### 6.7 `order.place` — encomendar refeição

```json
"payload": {
  "order_ref": "ord_synth03",
  "folio_ref": "fol_synth01",
  "service": "dinner",
  "service_date": "2026-12-08",
  "covers": 4,
  "item_label": "Jantar — frango caipira",
  "unit_amount_cents": 4500,
  "notes": "1 vegetariano",
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `folio_ref` `open`; `kind=stay` → estadia `no_local` (`STAY_NOT_IN_HOUSE`); `server_timestamp < cutoff_at` derivado — **`ORDER_CUTOFF_PASSED` (409)** quando a janela fechou; `source=tourist_qr` → `covers ≤ pax_qty` da estadia (`ORDER_COVERS_EXCEEDED` 422) |
| Transição | cria `meal_order(state=placed, cutoff_at derivado)`; emite `order.placed` — o pedido existe mas ainda não é compromisso de cozinha (§7.3) |
| Conflitos | `ORDER_REF_ALREADY_EXISTS` (409); `ORDER_CUTOFF_PASSED` (409); `FOLIO_NOT_OPEN`/`STAY_NOT_IN_HOUSE` (409); `ORDER_SERVICE_INVALID` (422) |

### 6.8 `order.confirm` / `order.cancel` / `order.fulfill`

| Comando | Regra |
|---|---|
| `order.confirm` | `placed → confirmed` — a cozinha/operador garante os covers; emite `order.confirmed`. É o ponto de contagem que a comanda de cozinha (`kitchen_order`) imprime no cutoff |
| `order.cancel` | `placed\|confirmed → cancelled` com `reason` obrigatório; emite `order.cancelled`. `fulfilled` não cancela — o caminho é `charge.void` no `charge_ref` gerado (`ORDER_ALREADY_FULFILLED` 409) |
| `order.fulfill` | `confirmed → fulfilled` — refeição servida/lançada: emite `order.fulfilled` **e em cascata** `charge.posted` com `kind` mapeado do `service` do pedido (`dinner→dinner`, `lunch→lunch`, `breakfast→breakfast` — enriquece o extrato e a projeção de pesquisa §14), `qty=covers`, `unit_amount_cents` do pedido, `order_ref`, `source=kitchen`, `service_date` do pedido (mesmo padrão `receipt.issue → print.requested`). **A cascata `source=kitchen` não aplica `credit_limit_cents`**: o compromisso de consumo foi assumido no `order.confirm` e a refeição já servida é fato operacional — o limite de crédito vale para decisões de lançamento (`charge.post`, `order.place`), não para impedir o registro do que já foi consumido; o excesso fica visível na projeção do folio para o operador. Se o folio fechou entre o pedido e o serviço, a cascata rejeita `FOLIO_NOT_OPEN` e o pedido permanece `confirmed` com o erro registrado — o operador decide `folio.close`→`unpaid` ou `charge.post` manual |

`cutoff_at` é derivado no `order.placed` (não vem do cliente): config
`meal_cutoff_local` do `place_id` (default `"16:00"`, formato `HH:mm`
`America/Sao_Paulo`) aplicada à `service_date` e convertida a UTC.
Pedido para outro `service_date` (ex.: jantar de amanhã) usa o cutoff
daquele dia.

## 7. Máquinas de estado

### 7.1 `guest_folio`

```
   folio.open (check-in / explícito)
        │
        ▼
     open ───── folio.close, saldo=0 ────► settled (terminal)
      │ │
      │ ├─ folio.close mode=unpaid+reason ► closed_unpaid (terminal)
      │ │
      │ └─ folio.transfer (gerente) ─────► transferred (terminal —
      │                                     saldo migra ao folio agency)
      └─ charge.post/void, order.*, payment.* com linked_ref=fol_*
```

- `open` aceita lançamentos e payments; `settled` exige saldo derivado
  0 (princípio 3); `closed_unpaid` é a declaração de saída sem acerto
  (material do finding §11, não perdão de dívida — cobrança posterior
  segue por `payment.*` novo + divergência de conciliação).
- `transferred` encerra a conta da estadia: charges migram ao folio
  `kind=agency` via `charge.transferred` e o acerto acontece em lote.
- Não existe reabertura: folio terminal é fato histórico; erro de
  fechamento = `*.correct` na série + declaração no `daily_close`.

### 7.2 `folio_charge`

```
 charge.post ──► posted ─── charge.void (reason; limiar) ──► voided
                   │                                        (terminal)
                   └── charge.correct (campos §6.6) — permanece posted
```

### 7.3 `meal_order`

```
 order.place ──► placed ─── order.confirm ──► confirmed ─── order.fulfill
                  │             │                              │
                  │             │                              ▼
                  │             │                         fulfilled (+ charge.posted
                  │             │                                  em cascata — terminal)
                  └── order.cancel (reason) ◄──┘
                        ▼
                     cancelled (terminal)
```

## 8. Telas

**Operador (tablet, offline-first):**

1. **Folios abertos** — lista de estadias `no_local` com saldo derivado e
   subcontas; lançamento rápido por catálogo do dia (`kind`+`label`+preço)
   em ≤3 toques — mesma ergonomia da publicação de oferta (OFR-01).
2. **Extrato da conta** — item/hora/origem (`source`)/subconta; ações:
   estornar (`charge.void` no limiar), ratear entre subcontas
   (`charge.correct` de `subfolio_ref`), transferir p/ agência (gerente),
   pré-fechar (extrato parcial na véspera).
3. **Checkout com acerto** — saldo, seletor de método do catálogo,
   **pagamento misto** (N `payment.*` até zerar), emissão do
   `folio_statement` (§10); `checkout` de madrugada/recepção fechada →
   `folio.close mode=unpaid`+reason ou `folio.transfer`.
4. **Cutoff do jantar** — contagem regressiva ao `cutoff_at`, covers
   `confirmed` por serviço, botão "imprimir comanda cozinha".

**Turista (Hub `/conta/<token>`):** cardápio do dia, "confirmar jantar
(até {cutoff}h)" com `covers`, extrato sanitizado do próprio folio e
estado do pedido — §9.

**Cozinha:** tela/impresso `kitchen_order` — covers confirmados por
serviço com `notes`, cortado no cutoff (§10).

## 9. Projeção pública `/conta/<token>`

Mesmo padrão de `/fila/<token>` (`queue-notification.md` §2–§3):

- **Token:** `account_token` opaco de alta entropia (≥124 bits, padrão
  `queue_token`), emitido no `folio.opened` **somente quando `kind=stay`**
  (conta `kind=agency` tem `account_token=null` e nenhuma projeção pública —
  §2), impresso no recibo de
  check-in (QR `https://jalapao.ipexdesenvolvimento.cloud/conta/<token>`
  via PRN-01) ou informado pelo operador. **Revoga no desfecho do folio**
  (`settled`/`closed_unpaid`/`transferred`) e expira no teto de 24h
  desde a emissão (LGPD-9, ata 2026-12-19). **Reemissão:** em estadia
  >24h (ou link perdido/vazado) o operador reemite pelo tablet
  (`FolioCommands.reissueAccountToken`, só folio `stay` `open` do seu
  place; agência/terminal recusam) — token novo revoga o anterior na
  troca do verificador, TTL de 24h desde a nova emissão
  (`account_token_issued_at`), claro só no retorno, uma vez; a mutação
  sobe pela outbox (offline, a revogação vale quando drenar). O Hub
  ancora o teto em `account_token_issued_at` mesmo que
  `account_token_expires_at` aponte mais longe; folio legado sem
  `issued_at` só vale até `opened_at + 24h` (inclusive token legado de
  7 dias), e `issued_at` presente mas inválido/futuro além de skew de
  5 min é fail-closed (`not_found` genérico, sem fallback). Migration
  `1798900000_lgpd9_conta_token_reissue` cria a coluna — aplicá-la em
  staging/produção é gate separado; até lá todo folio é legado no Hub.
  Servidor persiste verificador (hash), não o token —
  anti-enumerarção `N9` da matriz.
- **Lê (sanitizado):** `room_label`, itens do próprio folio
  (`label`/`qty`/`amount_cents`/`service_date`/subconta por rótulo
  `H-n`), saldo, `cardápio do dia` do empreendimento, botão "confirmar
  {service} até {cutoff}h" com `covers`, estado do `meal_order` próprio.
- **Escreve:** somente `order.place`/`order.cancel` do próprio folio,
  emitidos pelo Hub com `actor_id` de serviço público (`svc_hub_conta`),
  `source=tourist_qr`, `session_id=null` — escopo limitado por
  token+rota, mesma decisão de canal de `queue-notification.md`.
- **Nunca:** `folio_ref`, `reservation_ref`, `account_token`, `actor_id`,
  `device_id`, `session_id`, `guest_name`/`contact_phone` da reserva,
  dados de outros hóspedes/subcontas além dos rótulos do próprio folio,
  charges de outros folios, `notes` de terceiros, payment details além do
  resumo (`method label` + `amount`).
- Fallback não-negociável (seed §3.2): o lançamento pelo operador no
  tablet permanece o caminho principal — `/conta` é canal a mais, nunca
  o único.

## 10. Impressão — novos `document_kind`

Adendo ao enum `document_kind` de `payment-print-events.md` §3
(`receipt | queue_ticket | voucher`) — registro D3, §16:

| `document_kind` | Documento | Quando | Regras |
|---|---|---|---|
| `folio_statement` | **Extrato/conferência da conta** — item, hora, origem, subconta, totais por subconta, saldo e payments aplicados | Checkout e pré-fechamento na véspera | Documento operacional **não-fiscal** — legenda obrigatória `"DOCUMENTO OPERACIONAL — SEM VALOR FISCAL"` (`receipt.md` §1); numeração própria por `place_id` (`{label}-F-{seq:06d}`, mesma mecânica §3 de `receipt.md`); `reprint_count` auditado; `linked_ref=fol_*` |
| `kitchen_order` | **Comanda de cozinha** — covers `confirmed` por serviço (`item_label`, `covers`, `notes`, `room_label`) | No cutoff (`server_timestamp ≥ cutoff_at`) ou sob demanda do operador | Não é documento de venda — sem numeração fiscal, sem `verify_code`; `linked_ref=ord_*` (um job por pedido) ou `fol_*` (mapa consolidado do serviço); `reprint_count` auditado |

Falha física não bloqueia: o `print.failed` deixa folio, pedido e
checkout intactos — mesma invariante de `receipt.md` §6. A emissão é em
cascata pelo evento de origem (extrato solicitado no `folio.close`/
pré-fechamento → `print.requested`), nunca `print.request` como caminho
normal.

## 11. Integração com o fechamento diário (`daily-close.md`)

Adendo registrado (D3, §16) — a formalização dos kinds/fields segue a
próxima revisão de `daily-close.md`:

- **`totals.payments` cobre settlements sem mudança:** cobranças de folio
  entram no bloco por `method_ref`/`channel` quando `payment.settle`
  ocorre (`payment-print-events.md` D5 — declarado, não fiscal). Bloco
  novo `folios`: `{open_count, settled_count, closed_unpaid_count,
  transferred_count, posted_cents, voided_cents, unpaid_cents}` derivado
  de `folio.*`/`charge.*` na janela.
- **Findings novos** (mesma natureza determinística de `daily-close.md`
  §5):
  - `open_folio` — `charge.posted` na janela cujo folio não alcançou
    `settled`/`closed_unpaid`/`transferred` até o cursor (análogo a
    `open_payment` — conta viva pendente); `severity=warn`.
  - `folio_unpaid_exit` — estadia `concluida` na janela cujo folio
    permanece `open` com saldo > 0 **ou** fechou `closed_unpaid` na
    janela ("hóspede foi embora sem acertar" — o caso do checkout de
    madrugada); `severity=warn`.
- **`close_divergence.kind` novos:** `unrecorded_charge` (consumo real
  não lançado — declarado pela operação) e `folio_writeoff` (saldo de
  folio baixado sem cobrança — autoridade de gerente, materializa a
  perda declarada).

## 12. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/guest_folios/{folio_ref}` | Estado corrente + saldo derivado + `version` |
| `GET /v1/guest_folios?reservation_ref={res_*}` | Chave natural da estadia — reconciliação pós-restart antes de `folio.open`/`charge.post` |
| `GET /v1/guest_folios?place_id={p}&state=open` | Folios abertos do empreendimento — tela §8.1 e insumo do fechamento |
| `GET /v1/guest_folios?agency_ref={a}&period={p}` | Chave natural da conta agência |
| `GET /v1/folio_charges?folio_ref={f}` | Extrato da conta — série de lançamentos por folio |
| `GET /v1/folio_charges/{charge_ref}/events` | Série completa (posted/voided/transferred/corrected) — evidência de disputa |
| `GET /v1/meal_orders?place_id={p}&service_date={d}&service={s}` | Covers por serviço — o relatório da cozinha no cutoff |
| `GET /v1/meal_orders?folio_ref={f}` | Pedidos da estadia — projeção `/conta` |
| `GET /v1/payments?linked_ref={fol_*}` | Settlements do folio (consulta existente por `linked_ref`) |
| `GET /conta/{token}` (Hub público) | Projeção sanitizada §9 — escopo do token |

### 12.1 Sync-down multi-tablet (comportamento entregue, #320)

Registro de implementação, sem alteração desta spec: o tablet baixa
periodicamente (ciclo de pull de 20 s do local ativo) os folios
`open` de qualquer idade e os terminais atualizados nos últimos 35
dias do seu `place_id` (escopo SEC-3), mais os charges desses folios
e os atualizados na janela, e funde na projeção local sem reiniciar.
Estado nunca regride (terminal/voided remoto vence; cópia velha
`open`/`posted` não ressuscita), mutação local ainda na outbox não é
sobrescrita por remoto do mesmo estágio, e a op pendente que
ressuscitaria um folio encerrado ou charge voided é descartada.
Abertura duplicada offline da mesma estadia/agência converge para o
folio que o servidor aceitou: o duplicado é encerrado como
`transferred`, seus charges migram ao vigente sem perda nem
duplicidade e a op pendente do duplicado é descartada. Charge lançado
offline em folio que fechou no outro tablet é preservado (consumo
real não some); a divergência aparece no saldo do folio encerrado.
O `id` do record PocketBase é derivado do ref (`fol_*`/`chg_*`/
`ord_*` → 15 chars `[a-z0-9]`, único formato aceito pelo PocketBase
0.40.6); refs e chaves naturais desta spec não mudam.

## 13. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `folio.open` | `folio.close` | `folio.transfer` | `charge.post` | `charge.void` | `*.correct` | `order.place/confirm/fulfill` | `order.cancel` | leitura operacional |
|---|---|---|---|---|---|---|---|---|---|
| Operador | atr (check-in) | atr | não | atr | atr, até `void_limit_cents`, mesma sessão | não | atr | atr | seu atrativo |
| Gerente | emp | emp | emp | emp | emp (qualquer valor) | não | emp | emp | seu empreendimento |
| Coordenador | ter | ter | ter | ter | ter | sim | ter | ter | território |
| Turista (`/conta` token) | — | — | — | — | — | — | `order.place` próprio via Hub | `order.cancel` próprio | próprio folio sanitizado |
| `agencia_guia` | — | — | — | — | — | — | — | — | nenhuma (liquidação é da pousada, §5) |
| Pesquisador | — | — | — | — | — | — | — | — | agregados minimizados (§14) |
| Admin técnico | ter | ter | ter | ter | ter | sim | ter | ter | tudo + auditoria |

## 14. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `reason`,
`notes`, `account_token`) só no stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `folio.*`, `charge.*`, `order.*` completos + snapshots e consultas §12 | — |
| Turista (`/conta/<token>`) | Somente o próprio folio sanitizado (§9) + cardápio + estado do pedido | tudo o mais — incluindo refs internas e dados de outros hóspedes |
| Pesquisa | agregados por empreendimento/período: `kind` dos charges, faixas de valor, `covers` por serviço, taxa `closed_unpaid`, mix de métodos no settlement, `source` dos pedidos | `folio_ref`, `charge_ref`, `order_ref`, `reservation_ref`, `agency_ref`, `subfolio`, `notes`, `actor_id`, `device_id`, `account_token` |
| Pública (TV) | nada — conta de estadia não é conteúdo de atrativo | tudo |

## 15. Salvaguardas verificáveis (aceite FOL-01)

| # | Regra | Verificação |
|---|---|---|
| F1 | `folio` 1:1 com `res_*` no check-in — walk-in e reserva prévia abrem conta `kind=stay`; `kind=agency` abre por `(agency_ref, period)` | Caso de teste da máquina §7.1 + chaves naturais §2 |
| F2 | `charge.post` exige folio `open` + estadia `no_local` → `FOLIO_NOT_OPEN`/`STAY_NOT_IN_HOUSE` (409) | Teste de rejeição nos dois estados |
| F3 | Saldo = `Σ posted − Σ settled` derivado; pagamento misto (N payments) liquida o folio; `agency_invoice` deferred vai a lote | Teste de derivação + cenário misto |
| F4 | `meal_order` com cutoff configurável (default 16h BRT): `order.place` antes → `placed`; após → `ORDER_CUTOFF_PASSED`; `fulfill` gera `charge.posted` em cascata | Teste de borda do cutoff + cascata |
| F5 | `/conta/<token>` expõe **somente** o próprio folio sanitizado — sem PII, sem refs internas, sem dados de terceiros; token revoga no desfecho + TTL | Conferência campo a campo §9 + teste de enumeração (N9) |
| F6 | `document_kind` `folio_statement` imprime extrato não-fiscal com legenda; `kitchen_order` imprime covers por serviço; falha física não bloqueia fluxo | Fake adapter (PRN-01) + invariante de `print.failed` |
| F7 | `daily_close` emite `open_folio` (charge sem desfecho) e `folio_unpaid_exit` (estadia concluída devendo) — determinísticos | Casos de findings §11 |
| F8 | Offline: `charge.post`/`order.*`/`payment.*` na outbox reconciliam por refs de cliente (F4); retry = `duplicate`, nunca charge dobrado | Teste outbox + `idempotency_key` |
| F9 | `folio.transfer` migra charges ao folio agency com trilha (`charge.transferred`) — só gerente; estorno por `charge.void` respeita `void_limit_cents` | Teste de papel + série por `charge_ref` |
| F10 | Zero PII: `room_label`/`subfolio` gerados (nunca nome), `guest_name`/`contact_phone` fora do folio e de toda projeção pública | Revisão §2/§9 + matriz §2 |
| F11 | Horários UTC armazenados, exibidos BRT — cutoff 16h não vira 13h/19h; `service_date` civil BRT | Teste de conversão `tz.ts` |

## 16. Decisões e divergências registradas

| # | Registro | Encaminhamento |
|---|---|---|
| D1 | `reservation_event` canônico permanece GAP (taxonomia §5 — decisão humana #97/#117); RES-01 entregou a entidade `reservations` (`res_*`, ciclo `reserva→no_local→concluida`, `channel`, `table_label`) — este contrato ancora o folio nela sem inventar o tipo canônico | Dependência da linha satisfeita no nível operacional; `reservation_ref` resolve a estadia hoje e seguirá resolvendo quando `reservation.*` for decidido — registrar a divergência neste spec era exigido pelo protocolo |
| D2 | Settlement = `payment` existente com `linked_ref=fol_*`; **nenhum** comando `payment.*` novo; pagamento misto = N payments | `payment_print_events.md` §2 já prevê `linked_ref` opaco à transação de origem — `fol_*` entra no espaço de refs sem mudar o contrato de dinheiro |
| D3 | Adendos a contratos aprovados: `document_kind` + `folio_statement`/`kitchen_order` (§10), findings `open_folio`/`folio_unpaid_exit` e kinds `unrecorded_charge`/`folio_writeoff` (§11), tipos `guest_folio`/`folio_charge`/`meal_order` na taxonomia | Mesmo procedimento de `daily-close.md` D5 — adendo registrado aqui; formalização na próxima revisão dos contratos afetados e da taxonomia |
| D4 | `order.place` de `tourist_qr` não tem `session_id` — o canal público não abre sessão de monitoramento | `session_id` torna-se condicional (nulo em `tourist_qr`); vínculo de completude garantido pelo `folio_ref`→`session_id` de abertura; confirmar na revisão |
| D5 | `amount_cents` do charge é derivado (`qty × unit_amount_cents`), não declarado | Coerente com princípio 3 (nada de total digitado) e com `reprint_count` derivado de `payment-print-events.md` |
| D6 | Folio `closed_unpaid`/`settled`/`transferred` é terminal — sem reabertura | Espelha `payment` terminal e `daily_close.superseded`: erro de fechamento = correção na série + divergência declarada; reabertura de conta é feature futura se o campo pedir |
| D7 | `folio_statement` com numeração própria; `kitchen_order` sem | Extrato é documento de conferência com valor de evidência (auditoria como `receipt`); comanda é papel de produção interna — numeração adicionaria custo sem benefício |
| D8 | `credit_limit_cents` por folio/agência é config opcional; sem teto por default | A prática de limite de crédito existe (seed §4) mas o piloto não a exige — o campo nasce pronto, a política é do empreendimento |

## 17. Plano de validação (sem API ainda)

1. Revisão doc: links locais resolvidos; padrão dos contratos vizinhos;
   zero artefato executável novo; mudança exclusivamente documental.
2. Cobertura do aceite da linha: `guest_folio` 1:1 `res_*` (§2, §6.1);
   `kind=agency` em lote (§2, §5, §6.3); `folio_charge` com subfolio
   (§2.1, §3); settlement `payment` `linked_ref=fol_*` misto (§5);
   `meal_order` cutoff 16h BRT (§4, §6.7); `/conta/<token>` (§9);
   `folio_statement`+`kitchen_order` (§10); `open_folio`/
   `folio_unpaid_exit` (§11); `FOLIO_NOT_OPEN`/`STAY_NOT_IN_HOUSE`
   (§6.1–§6.7).
3. Salvaguardas §15 item a item (F1–F11) viram casos de teste na
   implementação.
4. Revisão cruzada: seed §SPEC-SEED M3-CONTA (entidades/comandos/telas/
   integrações/aceites 1–7), `payment-print-events.md` §2–§7 (ciclo de
   dinheiro, `linked_ref`, `document_kind`), `payment-methods-config.md`
   §3/§7 (`agency_invoice`), `daily-close.md` §4–§5 (totals/findings),
   `queue-notification.md` §2–§3 (token/sanitização), `receipt.md` §1–§3
   (não-fiscal, numeração), TIMEZONE_POLICY (BRT/UTC), matriz §2 (classes
   `operacional`/`pii`).

## 18. Fora de escopo

- Implementação de API, app, Hub, collections, migrations, `PrinterAdapter`
  físico — tarefas seguintes da fila.
- Tipificação canônica `reservation.*`/`reservation_event` — decisão
  humana registrada na taxonomia (D1).
- Ciclo de vida de `voucher`, emissão fiscal, gateway/PSP, conta/contábil
  da agência — `#manual`.
- Comanda à la carte por mesa, cardápio online completo, pagamento pelo
  `/conta` (turista não cobra — só encomenda e confere), rateio
  automático por pessoa (split é por subconta lançada pelo operador),
  faturamento/agendamento de cobrança à agência (a liquidação em lote é
  registrada, não cobrada), e app instalado do turista.
- Cartografia/DRP — domínio separado.
