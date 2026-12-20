# Contrato canônico — recibo operacional não-fiscal (senha/grupo)

- **Status:** `PROPOSED` — recorte do epic
  [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) (tarefa 6.1 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#85](https://github.com/rafaloct/jalapao-monitor-v2/issues/85).
- **Escopo:** a **entidade `receipt`** — o documento operacional não-fiscal
  emitido no atrativo — seus campos, numeração, comandos
  `receipt.issue`, `receipt.reprint`, `receipt.void` e `receipt.correct`, a
  trilha de reimpressão/cancelamento e o QR de conferência. Cobre
  **monitoramento turístico** apenas.
- **Depende de:** envelope aprovado em
  [`monitoring-session.md`](./monitoring-session.md) (#23, concluída) e
  registro de tipos em [`events/README.md`](./events/README.md) (#97).
  Mitigações de [`../security/THREAT_MODEL.md`](../security/THREAT_MODEL.md)
  §3.4 incorporadas. Nenhuma API implementada — este documento é
  especificação.
> **Nota de estado (2026-12-19):** esta spec segue `PROPOSED` — os
> comandos/campos abaixo descrevem o contrato proposto (servidor como
> fonte de numeração/`verify_code`). Separado disso, existe implementação
> local no tablet (`ReceiptIssuer` + renderer ESC/POS + fila física) que
> emite documentos operacionais offline com série local enquanto a API
> não assume esse papel; emissão local não equivale ao contrato de
> servidor aprovado, e nenhuma validação em impressora real foi feita
> nesta frente (provas são testes unitários/fake).
>
- **Exemplos:** [`examples/`](./examples/) `receipt-*.json` — identificadores
  **sintéticos**.
- **Schema executável:** [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

## 1. Comprovante operacional × documento fiscal

O `receipt` é um **documento de controle operacional** — prova de entrada na
fila, de consumo no atrativo ou de conferência pelo turista. **Não é um
documento fiscal**: não é NF-e/NFC-e, não substitui obrigação tributária, não
carrega campos fiscais (impostos, CFOP, assinatura SEFAZ) e não possui
validade fiscal perante o fisco.

Regras derivadas:

1. Todo `receipt` impresso carrega a legenda obrigatória
   **"DOCUMENTO OPERACIONAL — SEM VALOR FISCAL"**.
2. Emissão fiscal homologada e integração com ERP são decisão
   contábil/provedor — `#manual` registrado na decomposição §3; **fora de
   escopo** aqui e em qualquer comando deste contrato.
3. O verbo `void` anula o documento **operacionalmente**; não existe
   "cancelamento fiscal" neste contrato porque não há documento fiscal.

## 2. Entidade `receipt` — campos do documento

Recurso criado por `receipt.issue`; `entity` do envelope de resposta =
`"receipt"`. Classe de dados: **`operacional`** (matriz
[`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2) — nenhum
campo é `pii`: o papel leva o mínimo necessário (THREAT_MODEL §3.4-I).

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `receipt_id` | string (`rcp_*`) | sim (servidor) | ID opaco e imutável do documento; `entity_id` do envelope |
| `receipt_number` | string | sim (servidor) | Numeração humana legível — §3; atribuída pelo servidor, nunca reutilizada |
| `document_kind` | enum | sim | `queue_ticket` (senha de fila — sem venda) \| `receipt` (recibo de consumo). `voucher` é família separada (`voucher_event`, taxonomia §2.3 — GAP de #5) e não é emitido por este contrato |
| `state` | enum | sim | `issued` \| `voided` — §6 |
| `place_id` | string | sim | Atrativo emissor |
| `session_id` | string | sim | Sessão de monitoramento aberta que emitiu (vínculo de completude, taxonomia §4) |
| `linked_ref` | string | sim | Referência opaca à **transação confirmada de origem**: `visit_ref`/`group_ref` para `queue_ticket`; `payment_ref` para `receipt` com pagamento. Aceite do epic #6: toda impressão nasce de transação confirmada com ID auditável |
| `ticket_label` | string | condicional | Designação humana da senha/grupo impressa (ex.: `"F-042"`, `"GRUPO 7"`); obrigatória em `queue_ticket`. Gerada pelo sistema — **proibido** nome de turista/grupo (campo livre é `pii`, matriz §2) |
| `pax_qty` | integer ≥1 | sim | Quantidade de pessoas do grupo |
| `channel` | enum | sim | `walk_in` (avulso no local) \| `agency` (agência/guia) \| `online` (pré-venda/remoto) \| `courtesy` (cortesia — documento sem cobrança) |
| `payment` | object \| null | condicional | Presente somente quando há pagamento confirmado — §4.1; `null` em `queue_ticket` e cortesias |
| `verify_code` | string | sim (servidor) | Código opaco de conferência — §5 |
| `reprint_count` | integer ≥0 | sim (servidor) | `0` na emissão; cada `receipt.reprinted` incrementa — §6 |
| `issued_at` | RFC 3339 UTC | sim (servidor) | `server_timestamp` do evento `receipt.issued` — única fonte de tempo |
| `issued_at_brt` | string | sim (servidor) | Mesmo instante renderizado `America/Sao_Paulo` (`YYYY-MM-DD HH:mm`, [política de timezone](../TIMEZONE_POLICY.md)) — o papel exibe **as duas** linhas (UTC + BRT) |
| `voided_at` / `void_reason` | RFC 3339 UTC / string | quando `voided` | Preenchidos pelo evento `receipt.voided` — §4.3 |

### 2.1 Objeto `payment` (quando presente)

| Campo | Tipo | Regra |
|---|---|---|
| `payment_ref` | string | Referência opaca ao `payment_event` confirmado (`payment.settled`) — detalhamento da família é a tarefa 6.2 |
| `method_ref` | string | Referência ao método configurável do catálogo do empreendimento (tarefa 6.5) — nunca texto livre nem dados de cartão/conta |
| `amount_cents` | integer ≥0 | Valor em centavos |
| `currency` | string | Fixo `"BRL"` neste contrato |

Dados sensíveis de pagamento (PAN, chaves, tokens de provedor) **nunca**
entram no documento nem no evento — `payment_ref`/`method_ref` são opacos.

## 3. Numeração

- `receipt_number` = `{series_label}-{seq:06d}`, ex.: `FVD-S-000042`,
  `FVD-R-000123`.
- **Série** = escopo de contagem por `place_id` + `document_kind`
  (`series_label` é rótulo de configuração do atrativo; a estrutura é fixa,
  os rótulos não são contrato). Senhas e recibos contam em séries
  **independentes** dentro do mesmo atrativo.
- `seq` é inteiro monotônico atribuído **somente pelo servidor** no evento
  `receipt.issued`; o cliente nunca propõe número.
- **Nunca reutilizado.** `receipt.voided` preserva o número na série — o
  "buraco" visível na sequência é evidência de auditoria, não defeito.
- Falha de impressão não consome número novo: reimpressão usa o mesmo
  `receipt_id`/`receipt_number` (§4.2).
- Gaps causados por crash/restart do servidor são tolerados e detectáveis
  pela trilha de eventos; a unicidade e a ordem são a invariante, não a
  contiguidade.

## 4. Comandos (envelope de `monitoring-session.md` §1–§3)

### 4.1 `receipt.issue` — emitir documento

```json
"payload": {
  "place_id": "plc_synth01",
  "session_id": "ses_synth01",
  "document_kind": "receipt",
  "linked_ref": "pay_synth42",
  "pax_qty": 4,
  "channel": "walk_in",
  "ticket_label": "F-042",
  "payment": {
    "payment_ref": "pay_synth42",
    "method_ref": "pm_pix",
    "amount_cents": 12000,
    "currency": "BRL"
  },
  "source": "app_tablet"
}
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `session_id` está `open` e pertence ao `device_id` do comando; `place_id` ativo e autorizado ao ator (matriz §5); `linked_ref` existe e está **confirmado** (pagamento `settled` / entrada de fila registrada); para `queue_ticket`, `payment` deve ser `null` |
| Chave natural | `linked_ref` → **no máximo um `receipt` ativo por transação de origem** — segunda emissão para o mesmo `linked_ref` rejeita com `RECEIPT_ALREADY_ISSUED` (409) trazendo o `entity_id` vigente |
| Transição | cria `receipt(state=issued)` com `receipt_number`, `verify_code`, `issued_at(_brt)` atribuídos pelo servidor; emite `receipt.issued` e dispara o primeiro job de impressão (família `print_event`, tarefa 6.2) |
| Impressão × documento | O documento existe a partir de `receipt.issued` **independente** do job físico: falha de impressão (`print.failed`) não desfaz o documento nem a transação (THREAT_MODEL §3.4-D) — o operador usa `receipt.reprint` |
| Conflitos | `RECEIPT_ALREADY_ISSUED` (409); `SESSION_NOT_OPEN` (409); `PLACE_INACTIVE` (409); `FORBIDDEN_PLACE` (403); `LINKED_REF_NOT_CONFIRMED` (409) — origem inexistente ou ainda não confirmada |

### 4.2 `receipt.reprint` — reimpressão auditada

Toda reimpressão é evento — o operador não "só imprime de novo".

```json
"payload": { "receipt_id": "rcp_synth01", "reason": "papel atolado na primeira impressao" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `receipt_id` existe, `state=issued`, pertence a `place_id` autorizado ao ator; `reason` obrigatório |
| Transição | mantém `state=issued`, incrementa `reprint_count`, emite `receipt.reprinted` (a cada reimpressão corresponde um `print.reprinted` do job físico, tarefa 6.2) |
| Papel | a reimpressão renderiza o **mesmo** `receipt_number` + `verify_code` e a marca `REIMPRESSÃO #n` |
| Conflitos | `RECEIPT_NOT_FOUND` (404); `RECEIPT_VOIDED` (409) — documento anulado não reimprime; `FORBIDDEN_PLACE` (403) |

### 4.3 `receipt.void` — cancelamento/anulação

Anulação é **evento compensatório**, nunca remoção: o documento e sua
numeração permanecem na série (regra 1 da taxonomia §1).

```json
"payload": { "receipt_id": "rcp_synth01", "reason": "erro operacional: pax informado 4, correto 2; pagamento estornado" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `receipt_id` existe, `state=issued`, escopo autorizado; `reason` obrigatório (texto operacional curto — `pii`-adjacente como os demais campos livres, matriz §2) |
| Pagamento vinculado | se `payment.payment_ref` existe, o pagamento precisa estar `refunded\|voided` **antes** da anulação do documento — senão `PAYMENT_STILL_SETTLED` (409); a ordem dinheiro→papel evita recibo válido sem lastro |
| Transição | `issued → voided` (terminal), grava `voided_at`/`void_reason`, emite `receipt.voided`; `verify_code` passa a responder "anulado" (§5) |
| Efeito no fluxo | anular `queue_ticket` **não** remove o grupo da fila — a saída é evento `queue.left`/correção da origem; anular `receipt` não estorna pagamento — o estorno é `payment.refunded` (6.2) |
| Conflitos | `RECEIPT_NOT_FOUND` (404); `RECEIPT_ALREADY_VOIDED` (409); `PAYMENT_STILL_SETTLED` (409); `FORBIDDEN_PLACE` (403) |

### 4.4 `receipt.correct` — correção auditável

Nenhum evento é apagado (padrão `session.correct`, `monitoring-session.md`
§6). Correção de **campos do documento** (`pax_qty`, `channel`,
`ticket_label`) gera `receipt.corrected` com `supersedes_event_id`:

```json
"payload": { "supersedes_event_id": "evt_synth51", "field": "pax_qty", "value": 2, "reason": "pax digitado errado" }
```

| Aspecto | Regra |
|---|---|
| Pré-condição | `supersedes_event_id` existe e é corrigível; ator com papel corretor (§9); documento `issued` (documento `voided` não se corrige — errar na anulação gera novo documento ou reversão por decisão humana) |
| Não corrigíveis | `receipt_number`, `verify_code`, `linked_ref`, `payment.*` — identidade e lastro do documento são imutáveis; erro neles = `void` + nova emissão |
| Efeito | `receipt.corrected` gravado com `version` incrementado; próxima impressão/reimpressão já sai corrigida — cópias em papel anteriores **não** são alteradas e permanecem evidência |

## 5. Código/QR de conferência

Mitigação THREAT_MODEL §3.4-T: o conteúdo do papel é conferível contra o
registro do servidor.

- `verify_code`: string opaca de alta entropia, **sem** dados sequenciais ou
  PII (anti-enumeração, mesmo princípio de `voucher_ref` na taxonomia §2.3).
- Payload do QR impresso: `JMV2-RCP1:<verify_code>` — self-contained,
  versionado (`RCP1` = revisão do formato), resolúvel offline por leitor
  genérico e pela consulta pública §7 quando online.
- A conferência pública responde a projeção mínima (§8): `document_kind`,
  nome público do `place_id`, `issued_at_brt`, `state` (`valido|anulado`).
  Documento anulado aparece **anulado** — nunca "não encontrado".

## 6. Trilha de reimpressão e cancelamento

Máquina de estados do documento:

```
            receipt.issue                receipt.reprint (n≥1, auditado)
 (transação      │                            ┌──────────────┐
  confirmada)    ▼                            ▼              │
               issued ──────────────────→ reprint_count = n ─┘
                 │
                 │ receipt.void (motivo obrigatório)
                 ▼
               voided  (terminal — número preservado, reimpressão rejeitada,
                        verify_code responde "anulado")
```

Invariantes da trilha:

1. Série de eventos imutável — `issued`, `reprinted` (×n), `voided`,
   `corrected` consultáveis por `receipt_id`.
2. `reprint_count` do documento = nº de eventos `receipt.reprinted`
   aplicados; divergência é sinal de perda de evento (spec de qualidade 11.3).
3. Cancelamento nunca apaga: nem o evento, nem o `receipt_number`, nem o
   `verify_code`.
4. Nenhuma transição depende do job físico de impressão — `print.failed`
   deixa o documento `issued` e reimprimível.

## 7. Consultas de resultado (obrigatórias para F3/F4)

| Consulta | Uso |
|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry na mesma sessão de memória (F3) |
| `GET /v1/receipts?linked_ref={ref}` | Chave natural — reconciliação pós-restart (F4) antes de reemitir |
| `GET /v1/receipts/{receipt_id}` | Estado corrente: `state`, `reprint_count`, `version` |
| `GET /v1/receipts/verify/{verify_code}` | Conferência pública — projeção mínima §8 |

## 8. Projeções por audiência

Envelope completo (`actor_id`, `device_id`, `idempotency_key`, `reason`)
só no stream **operacional**:

| Audiência | Recebe | Exclui |
|---|---|---|
| Operacional | `receipt.issued/reprinted/voided/corrected` completos + snapshot | — |
| Turista (conferência `verify_code`) | `document_kind`, nome público do atrativo, `issued_at_brt`, `state` | `receipt_id`, `linked_ref`, `payment.*`, `actor_id`, `device_id`, `reason`, `reprint_count` |
| Display/TV | nada — recibo não entra em projeção pública agregada | tudo |
| Pesquisa | contagens agregadas por atrativo/dia, `channel`, `method_ref`, faixas de `pax_qty` e `amount_cents` | `receipt_id`, `verify_code`, `linked_ref`, motivos |

## 9. Autorização (resumo; matriz completa em `../security/ACCESS_MATRIX.md`)

| Papel | `receipt.issue` | `receipt.reprint` | `receipt.void` | `receipt.correct` | leitura operacional |
|---|---|---|---|---|---|
| Operador | atr, sessão própria | atr | atr, **mesma sessão** | não | seu atrativo |
| Gerente | emp | emp | emp | não | seu empreendimento |
| Coordenador | — | ter | ter | sim | território |
| Admin técnico | — | — | — | sim | tudo + auditoria |

Turista: nenhum comando; apenas a consulta `verify` do próprio documento
(projeção §8). Agência/guia: não emite `receipt` — produz a transação de
origem (`reservation`/`agency_arrival`) que fundamenta a emissão pelo
operador.

## 10. Relação com `payment_event` e `print_event` (tarefa 6.2)

Este contrato ancora a família de documento; as famílias vizinhas da
taxonomia #97 detalham:

| Família | Fronteira |
|---|---|
| `payment_event` (6.2) | Ciclo do dinheiro: `authorized/settled/refunded/voided`. `receipt` **referencia** via `payment.payment_ref`; nunca contém estado de pagamento próprio |
| `print_event` (6.2) | Job físico na impressora: `requested/completed/failed/reprinted` com `printer_ref`, `document_kind`, `linked_ref=receipt_id`, `reprint_count`. Todo `print.*` nasce de `receipt`/`voucher` existente |
| `voucher_event` (7.3 + gap §5 da taxonomia) | Documento de auto-serviço do turista — família separada, não emitida aqui |

**Registro de divergência/adendo à taxonomia:** `events/README.md` (#97)
registrou `payment_event` e `print_event` para o epic #6 mas não listou a
entidade `receipt`. Este contrato a introduz como recurso `entity="receipt"`
com eventos `receipt.issued/reprinted/voided/corrected` — alvo natural de
`linked_ref` de `print_event` e `payment_event`. A formalização do tipo na
taxonomia fica para a revisão da #85 — mesmo procedimento dos gaps §5
(`reservation_event`, `agency_arrival`).

## 11. Plano de validação automatizada (sem API ainda)

1. Exemplos `examples/receipt-*.json` validam contra
   `schema/command-envelope.schema.json` (requests e respostas) — verificação
   executada nesta entrega e reexecutável em CI quando o job de contratos for
   adicionado.
2. Aceites que viram teste da API: chave natural `linked_ref` única,
   `receipt_number` imutável e nunca reutilizado, `RECEIPT_VOIDED` na
   reimpressão de anulado, `PAYMENT_STILL_SETTLED` antes da anulação,
   projeção `verify` sem campos operacionais.
3. Revisão cruzada: THREAT_MODEL §3.4 (QR de conferência, reprint auditado,
   payload mínimo), matriz §2/§5 (classes e papéis), política de timezone
   (dupla exibição UTC+BRT).

## 12. Fora de escopo

- Detalhamento de `payment_event`, `print_event` (6.2), `PrinterAdapter`
  (6.3), fechamento diário (6.4), catálogo de métodos (6.5), consulta pública
  de voucher (7.3).
- Emissão fiscal, gateway de pagamento real, integração ERP — decisão
  contábil/provedor, `#manual`.
- Implementação de API, store, driver de impressora ou qualquer código.
- Alteração das collections PocketBase legadas — mapeamento legado→canônico é
  trabalho de migração com escopo próprio.
- Cartografia/DRP — domínio separado.
