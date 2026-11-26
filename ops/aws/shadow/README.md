# ops/aws/shadow — Ingestão idempotente Fase 1 Sombra (AWS-IDEM-01)

Segunda linha de deduplicação do pipeline sombra em `sa-east-1`. A janela
nativa de dedup do SQS FIFO (`MessageDeduplicationId`) dura **5 minutos** —
insuficiente para tablets offline por horas/dias no Jalapão. O
`IdempotencyLedger` no DynamoDB cobre replays tardios com TTL configurável
de **7–30 dias** (`idempotency_ttl_seconds`, default 30d) e validação
explícita de `expiration` na leitura (o sweep do TTL pode levar até 48h).

## Escopo deste módulo vs. AWS-3

| Componente | Dono | Status |
|---|---|---|
| Tabelas `jalapao-idempotency-ledger`, `jalapao-shadow-events`, `jalapao-shadow-aggregates` | **este módulo** | IaC versionado (não aplicado — IAM) |
| Lambda `jalapao-ingest-idempotente` (código + recurso TF) | **este módulo** | código testado via moto; deploy pendente |
| SQS FIFO `jalapao-ingest.fifo` + DLQ, API Gateway, event source mapping | **AWS-3** | `#manual` — IAM ausente (ver FILA) |
| Permissões DynamoDB/SQS na role `jalapao-lambda-exec` | decisão humana | pendente (ver nota no `main.tf`) |

Aplicar este módulo exige `AWS_PROFILE=jalapao-aws` com permissões de
DynamoDB/Lambda — hoje ausentes (mesmo bloqueio do AWS-3). O código é
validado localmente com `moto` antes do provisionamento.

## Semântica de escrita (TransactWriteItems, mesma transação)

1. **Put no ledger** — condição `attribute_not_exists(pk) OR expiration < :now`.
   Item: `payload_fingerprint` (SHA-256 do payload canônico), `response`
   gravada para replay, `created_at`, `expiration`.
2. **Put do evento** — trilha append-only `pk=TENANT#t#PLACE#p`,
   `sk=EVT#{occurred_at}#{actor}#{device}#{key}` (dedup no mesmo escopo do
   contrato: actor+device+key), condição `attribute_not_exists(pk)`.
3. **Update do sequencial da entidade** (`ESEQ#`) — concorrência otimista
   `seq = :old → :new`; colisão cancela a tx e re-tenta (teto 3).
4. **ADD +1 no agregado diário** (`DAGG#t#place#dia#S##`) — write sharding:
   contador do dia dividido em `aggregate_shard_count` shards
   (determinístico por `idempotency_key`); a leitura soma os shards.

Qualquer condição falha → `TransactionCanceledException` → nada é gravado:

- chave presente e válida + fingerprint igual → devolve a resposta gravada
  como **`duplicate`** (replay tardio, sem duplicar contagem);
- fingerprint divergente → **`PayloadFingerprintMismatch` → HTTP 422** na
  camada de entrada (IETF Idempotency-Key draft-09); no consumer SQS é
  veneno terminal — não volta à fila;
- item `expiration` vencido → tratado como chave nova (retry);
- evento presente com ledger varrido (TTL) → `duplicate` reconstruído da
  trilha;
- corrida de versão → releitura do sequencial e nova tentativa.

## Producer (MessageGroupId)

`lambda/producer.py::send_to_fifo` publica o envelope com:

- `MessageGroupId = "{tenant_id}#{place_id}#{device_id}"` — ordem causal do
  outbox por tablet; paralelismo entre devices do mesmo atrativo (ajuste da
  spec sobre o `tenant#place` do §3.2: evita head-of-line blocking em pico);
- `MessageDeduplicationId = {idempotency_key}` — primeira linha (5 min);
- `tenant_id`/`place_id` como messageAttributes (o envelope público é
  `additionalProperties: false` — o contexto viaja fora do body).

## Paridade de fingerprint

`payload_fingerprint` = SHA-256 de `json.dumps(payload, sort_keys=True,
separators=(",",":"), ensure_ascii=False)` — implementação **idêntica**
em `api/app/fingerprint.py` (API v1 FastAPI). A chave de dedup é a mesma
nos dois lados; qualquer mudança precisa ser espelhada.

## Testes

```bash
cd ops/aws/shadow/lambda
pytest test_ingest_idempotente.py   # moto: dynamodb + sqs fifo
```

Cobertura: apply grava evento+chave+agregado; replay tardio → `duplicate`
com mesmo `event_id` e contagem inalterada; payload adulterado → exceção
422 e nada gravado; item `expiration` vencido → novo apply; escopo de dedup
actor+device+key; `MessageGroupId`; isolamento de veneno no handler.
