# ops/gcp/shadow — Ingestão idempotente Fase 1 Sombra (GCP-IAC-01)

Port de `ops/aws/shadow/` para GCP `southamerica-east1` conforme
`docs/architecture/GCP-SOUTHAMERICA-EAST1.md` §1. **Diferença central de
semântica:** o Pub/Sub **não** tem a janela nativa de dedup de 5 minutos
do SQS FIFO (`MessageDeduplicationId`) — o `IdempotencyLedger` no
Firestore é a **única** linha de deduplicação e por isso cobre replays
tardios com TTL configurável de **7–30 dias** (`idempotency_ttl_seconds`,
default 30d) e validação explícita de `expiration` na leitura dentro da
própria transação (o sweep do TTL do Firestore é eventual).

## Escopo deste módulo vs. GCP-3

| Componente | Dono | Status |
|---|---|---|
| Firestore Native + PITR (`(default)`, `southamerica-east1`) + TTL `expiration` + Security Rules append-only | **este módulo** | IaC versionado (não aplicado — GCP-3 `#manual`) |
| Pub/Sub `jalapao-ingest` + DLQ `jalapao-ingest-dlq` (`max_delivery_attempts=5`) + push subscription ordenada | **este módulo** | IaC versionado |
| Cloud Function gen2 `jalapao-ingest-idempotente` (código + recurso TF) | **este módulo** | código testado via fake; deploy pendente |
| Cloud Run `jalapao-ingest-api` (producer FastAPI → `publish_envelope`) | **GCP-3** | `#manual` — apply pendente |
| Identity Platform + Hub staging (GCP-4), dual-write (GCP-5), alarmes (GCP-6) | fila | `#manual` |

Aplicar este módulo depende só de `terraform apply` (linha `GCP-3`,
`#manual`): `gcloud auth` do mantenedor, projeto dedicado
`jalapao-monitor-v2`, billing `mentosca` e APIs já estão resolvidos
(GCP-0/GCP-AUTH, 2026-12-07 — ver spec §3). O código é validado localmente
com fakes
duck-typed antes do provisionamento (ver Testes).

## Semântica de escrita (transação Firestore, reads antes de writes)

1. **Read do ledger** — doc `TENANT#t#IDEMP#actor#device#key`:
   - presente e `expiration` válida + fingerprint igual → devolve a
     resposta gravada como **`duplicate`** (nada regravado);
   - fingerprint divergente → **`PayloadFingerprintMismatch` → HTTP 422**
     na camada de entrada (IETF Idempotency-Key draft-09); no push é
     veneno terminal — ack 200, não vai a DLQ;
   - `expiration` vencida → tratada como chave nova.
2. **Read do evento** — trilha append-only
   `events/TENANT#t#PLACE#p#EVT#{occurred_at}#{actor}#{device}#{key}`
   (dedup no mesmo escopo do contrato: actor+device+key). Ledger varrido
   pelo TTL com evento presente → `duplicate` reconstruído da trilha.
3. **Read do sequencial da entidade** (`ESEQ#`) — concorrência otimista
   nativa da transação; contenção aborta e re-tenta (teto 3).
4. **Writes atômicos:** `set` no ledger (response gravada para replay),
   `create` no evento (append-only — nunca reescreve), `set` no
   sequencial, `Increment(1)` no agregado diário `DAGG#t#place#dia#S##`
   (write sharding determinístico por `idempotency_key`; a leitura soma
   os `aggregate_shard_count` shards).

## Producer (ordering_key)

`function/producer.py::publish_envelope` publica o envelope com:

- `ordering_key = "{tenant_id}#{place_id}"` — spec GCP §1 (delta vs. o
  `tenant#place#device` do producer AWS: escopo de ordenação por
  atrativo, não por tablet — validar head-of-line em carga real);
- `tenant_id`/`place_id` como message attributes (o envelope público é
  `additionalProperties: false` — o contexto viaja fora do body);
- body = envelope canônico JSON em `message.data` (base64 no fio push).

## Push subscription × event trigger

A function é **HTTP** invocada por push subscription
(`push_config` + OIDC `sa-ingest`) — modelo escolhido porque o event
trigger Eventarc cria subscription própria sem `dead_letter_policy`/
`enable_message_ordering` declaráveis. Ack: 2xx → ack; 5xx → nack →
retry (backoff 10–120s) → DLQ após `max_delivery_attempts=5`. Veneno
terminal (JSON inválido, envelope malformado, fingerprint divergente)
recebe ack 200 — retry não cura adulteração.

## Paridade de fingerprint

`payload_fingerprint` = SHA-256 de `json.dumps(payload, sort_keys=True,
separators=(",",":"), ensure_ascii=False)` — implementação **idêntica**
em `api/app/fingerprint.py` (API v1 FastAPI) e no port AWS. A chave de
dedup é a mesma nos três lados; qualquer mudança precisa ser espelhada.

## Testes

```bash
cd ops/gcp/shadow/function
pytest test_ingest_idempotente.py
cd ../../foundation/function
pytest test_monitor_delta.py
```

Sem emulador/SDK: `FakeFirestoreClient`/`FakeTransaction` implementam o
subconjunto duck-typed usado pelo módulo (`collection().document()`,
`transaction()` context manager com commit no `__exit__`, `tx.get`/
`set`/`create`, sentinela `Increment`). Cobertura: apply grava
evento+chave+agregado; replay tardio → `duplicate` com mesmo `event_id`
e contagem inalterada; payload adulterado → exceção 422 e nada gravado;
item `expiration` vencido → novo apply; ledger varrido + evento
presente → `duplicate` da trilha; escopo de dedup actor+device+key;
`ordering_key`; veneno/nack no `handle_push`.
