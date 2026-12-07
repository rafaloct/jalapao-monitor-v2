"""Backend "shadow" — produtor FastAPI do pipeline Fase 1 Sombra GCP (GCP-3B).

Ativo somente com `JALAPAO_API_BACKEND=shadow`. O POST publica o envelope do
comando no Pub/Sub `jalapao-ingest` para a Cloud Function gen2
`ingest_idempotente` (ops/gcp/shadow/function/) processar; o GET le a
confirmacao gravada por ela no ledger Firestore.

Contrato do fio (espelha ops/gcp/shadow/function/producer.py +
ingest_idempotente.handle_push):

- `message.data` = envelope canonico do comando em JSON UTF-8 (o push do
  Pub/Sub faz o base64); `tenant_id`/`place_id` viajam em
  `message.attributes` — o envelope publico e additionalProperties:false,
  o contexto nao pode ir no body. `actor_id`/`device_id` tambem vao como
  atributos para observabilidade (a funcao os ignora; le apenas tenant_id).
- `ordering_key = "{tenant_id}#{place_id}"` (spec GCP §1 — ordem por
  atrativo, nao FIFO nem dedup nativa; a dedup mora toda no ledger).

Derivacao de `place_id`: `payload["place_id"]` ou `"unknown"` — copia fiel
da derivacao que a propria funcao faz em `ingest()`, assim o escopo da
ordering key coincide sempre com a particao gravada em `events`/`DAGG`.
Cobre `entity=="place"` porque o ref canonico de `place.*` e justamente
`place_id` (app/targets.py).

Semantica do POST (decisao documentada): o enum do contrato
(`applied|duplicate|rejected`, command-envelope.schema.json) nao tem um
status "em fila" — e `applied` seria desonesto (confirma `pendente ->
confirmado` no cliente, §3 do monitoring-session, antes do evento existir).
Por isso o schema pydantic foi estendido minimamente com `"accepted"`,
emitido so neste caminho: enfileiramento duravel confirmado pelo ack do
Pub/Sub (`future.result()`); `event_id`/`entity_id` usam o UUID nulo quando
ainda nao conhecidos (mesma convencao de `rejected` no contrato) — a
confirmacao autoritativa chega via GET apos a funcao gravar o ledger.

Dedup pre-publish: antes de publicar, o lookup (ver abaixo) e consultado.
Ledger presente + fingerprint igual → a confirmacao gravada e devolvida
como `duplicate` (espelha a semantica da funcao); fingerprint divergente →
`PayloadFingerprintMismatch` → HTTP 422 (IETF Idempotency-Key draft-09 —
mesmo mapeamento do caminho postgres). Lookup presente sem doc no ledger =
publish anterior ainda em voo → republica (a dedup real e do ledger na
funcao) e devolve `accepted`.

Read model do GET — por que um doc de lookup auxiliar: o doc do ledger e
`TENANT#t#IDEMP#actor#device#key` e os campos persistidos pela funcao
(`pk`, `payload_fingerprint`, `response`, `event_id`, `created_at`,
`expiration`) nao incluem actor/device nem a chave isolada — nenhum
`.where` resolve a doc id a partir so da idempotency_key (a chave e o
SUFIXO de `pk`, sem suporte a sufixo no Firestore). Por isso o publish
grava um doc auxiliar deterministico `TENANT#t#LOOKUP#{key}` na colecao
`settings.firestore_lookup_collection` com actor/device/place — leitura
O(1) em duas batidas, sem indice composto. Consequencias documentadas:
a GET so resolve chaves publicadas por ESTA API (producao direta ao
topico nao tem lookup); e a confirmacao fica indisponivel (404) depois
que a TTL policy do Firestore varrer o doc do ledger — o ledger e a
unica linha de dedup do pipeline, a trilha append-only nao e consultada
aqui (escopo GCP-3B).

Clientes injetaveis: `get_publisher_client`/`get_firestore_client` sao
factories de modulo com import lazy do SDK Google (extra `shadow`) e
memoizacao; os testes passam fakes duck-typed via kwargs
(`publisher=`/`firestore=`) ou monkeypatch das factories — mesmo estilo
de ops/gcp/shadow/function/test_ingest_idempotente.py.
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from ..config import Settings, get_settings
from ..fingerprint import payload_fingerprint
from ..schemas import CommandError, CommandRequest, CommandResponse
from ..targets import resolve_target
from . import commands as base

logger = logging.getLogger(__name__)

# Timeout do ack do publish: resposta "accepted" so sai depois do
# enfileiramento duravel confirmado pelo Pub/Sub.
PUBLISH_ACK_TIMEOUT_SECONDS = 30

_publisher_client: Any = None
_firestore_client: Any = None


# ---------------------------------------------------------------------------
# factories injetaveis (import lazy — SDKs vivem no extra `shadow`)
# ---------------------------------------------------------------------------


def get_publisher_client(_settings: Settings) -> Any:
    """PublisherClient do Pub/Sub com message ordering habilitado.

    `ordering_key` exige `PublisherOptions(enable_message_ordering=True)` —
    sem isso o SDK rejeita o publish. Memoizado: o client mantem pool de
    threads/batch interno.
    """
    global _publisher_client
    if _publisher_client is None:
        from google.cloud import pubsub_v1  # lazy — extra `shadow`

        _publisher_client = pubsub_v1.PublisherClient(
            publisher_options=pubsub_v1.types.PublisherOptions(
                enable_message_ordering=True
            )
        )
    return _publisher_client


def get_firestore_client(settings: Settings) -> Any:
    """Cliente Firestore Native do projeto configurado (memoizado)."""
    global _firestore_client
    if _firestore_client is None:
        from google.cloud import firestore  # lazy — extra `shadow`

        _firestore_client = firestore.Client(
            project=settings.gcp_project or None
        )
    return _firestore_client


# ---------------------------------------------------------------------------
# doc ids — paridade com IdempotencyLedger (ops/gcp/shadow/function)
# ---------------------------------------------------------------------------


def ledger_doc_id(tenant_id: str, actor_id: str, device_id: str, key: str) -> str:
    """Espelha IdempotencyLedger.ledger_pk — NAO divergir."""
    return f"TENANT#{tenant_id}#IDEMP#{actor_id}#{device_id}#{key}"


def lookup_doc_id(tenant_id: str, key: str) -> str:
    """Doc auxiliar deterministico da API: chave -> actor/device."""
    return f"TENANT#{tenant_id}#LOOKUP#{key}"


# ---------------------------------------------------------------------------
# leitura do ledger
# ---------------------------------------------------------------------------


def _read_ledger_doc(
    fs: Any,
    settings: Settings,
    tenant_id: str,
    actor_id: str,
    device_id: str,
    key: str,
) -> dict[str, Any] | None:
    ref = fs.collection(settings.firestore_ledger_collection).document(
        ledger_doc_id(tenant_id, actor_id, device_id, key)
    )
    snap = ref.get()
    return snap.to_dict() if snap.exists else None


def _read_lookup(
    fs: Any, settings: Settings, tenant_id: str, key: str
) -> dict[str, Any] | None:
    ref = fs.collection(settings.firestore_lookup_collection).document(
        lookup_doc_id(tenant_id, key)
    )
    snap = ref.get()
    return snap.to_dict() if snap.exists else None


def _require_gcp_project(settings: Settings) -> None:
    if not settings.gcp_project:
        raise RuntimeError(
            "backend=shadow exige JALAPAO_API_GCP_PROJECT configurado"
        )


# ---------------------------------------------------------------------------
# POST — valida, dedup pre-publish, publica, devolve `accepted`
# ---------------------------------------------------------------------------


def apply_command(
    req: CommandRequest,
    tenant_id: str,
    settings: Settings | None = None,
    *,
    publisher: Any = None,
    firestore: Any = None,
) -> CommandResponse:
    """Aceita o comando para processamento assincrono (shadow producer)."""
    settings = settings or get_settings()
    _require_gcp_project(settings)

    entity, entity_id = resolve_target(req.command, req.payload)

    if req.schema_version.split(".", 1)[0] not in base.SUPPORTED_SCHEMA_MAJORS:
        return base._rejected(
            entity,
            entity_id,
            CommandError(
                code="SCHEMA_VERSION_UNSUPPORTED",
                message=(
                    f"schema_version {req.schema_version} nao suportada "
                    "por este servico"
                ),
                details={"supported_majors": sorted(base.SUPPORTED_SCHEMA_MAJORS)},
            ),
        )

    key = str(req.idempotency_key)
    fingerprint = payload_fingerprint(req.payload)
    fs = firestore or get_firestore_client(settings)

    # Dedup pre-publish: se a chave ja foi confirmada, reproduz o veredito
    # sem republicar (paridade com a checagem que a funcao faria).
    lookup = _read_lookup(fs, settings, tenant_id, key)
    if lookup is not None:
        ledger_doc = _read_ledger_doc(
            fs,
            settings,
            tenant_id,
            lookup["actor_id"],
            lookup["device_id"],
            key,
        )
        if ledger_doc is not None:
            if ledger_doc["payload_fingerprint"] != fingerprint:
                raise base.PayloadFingerprintMismatch(req.idempotency_key)
            stored = json.loads(ledger_doc["response"])
            return CommandResponse(**{**stored, "status": "duplicate"})
        # Lookup sem doc no ledger = publish anterior ainda em voo (ou
        # DLQ): republicar e seguro — a dedup definitiva e do ledger.

    # place_id: mesma derivacao da funcao consumidora — o escopo da
    # ordering key coincide com a particao gravada em events/DAGG.
    place_id = str(req.payload.get("place_id") or "unknown")
    topic_path = (
        f"projects/{settings.gcp_project}/topics/{settings.pubsub_topic}"
    )
    envelope = req.model_dump(mode="json")

    pub = publisher or get_publisher_client(settings)
    future = pub.publish(
        topic_path,
        json.dumps(envelope, ensure_ascii=False).encode("utf-8"),
        ordering_key=f"{tenant_id}#{place_id}",
        tenant_id=tenant_id,
        place_id=place_id,
        actor_id=req.actor_id,
        device_id=req.device_id,
    )
    message_id = future.result(timeout=PUBLISH_ACK_TIMEOUT_SECONDS)
    logger.info(
        "shadow publish ok topic=%s message_id=%s key=%s tenant=%s place=%s",
        topic_path,
        message_id,
        key,
        tenant_id,
        place_id,
    )

    # Lookup auxiliar DEPOIS do ack: "lookup sem publish" nunca existe — o
    # pior caso e publish sem lookup (cliente repete o POST; a dedup do
    # ledger cobre a republicacao).
    fs.collection(settings.firestore_lookup_collection).document(
        lookup_doc_id(tenant_id, key)
    ).set(
        {
            "idempotency_key": key,
            "tenant_id": tenant_id,
            "actor_id": req.actor_id,
            "device_id": req.device_id,
            "place_id": place_id,
            "command": req.command,
            "pubsub_message_id": str(message_id),
            "published_at": datetime.now(UTC),
        }
    )

    return CommandResponse(
        event_id=base.NULL_EVENT_ID,
        status="accepted",
        server_timestamp=datetime.now(UTC),
        entity=entity,
        entity_id=entity_id or str(base.NULL_EVENT_ID),
        version=1,
        error=None,
    )


# ---------------------------------------------------------------------------
# GET — replay da confirmacao gravada pela funcao no ledger
# ---------------------------------------------------------------------------


def command_result(
    idempotency_key: uuid.UUID,
    tenant_id: str,
    settings: Settings | None = None,
    *,
    firestore: Any = None,
) -> CommandResponse | None:
    """Devolve a confirmacao do ledger ou None (404) se ainda nao gravada."""
    settings = settings or get_settings()
    _require_gcp_project(settings)
    fs = firestore or get_firestore_client(settings)
    key = str(idempotency_key)

    lookup = _read_lookup(fs, settings, tenant_id, key)
    if lookup is None:
        return None
    ledger_doc = _read_ledger_doc(
        fs,
        settings,
        tenant_id,
        lookup["actor_id"],
        lookup["device_id"],
        key,
    )
    if ledger_doc is None:
        return None
    stored = json.loads(ledger_doc["response"])
    return CommandResponse(**stored)
