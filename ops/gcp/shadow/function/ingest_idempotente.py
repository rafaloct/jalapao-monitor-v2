"""Processador idempotente da ingestao Fase 1 Sombra — port GCP (GCP-IAC-01).

Port de `ops/aws/shadow/lambda/ingest_idempotente.py` (AWS-IDEM-01):
DynamoDB TransactWriteItems -> transacao Firestore Native. Como o Pub/Sub
nao tem a dedup nativa de 5 minutos do SQS FIFO (`MessageDeduplicationId`),
este ledger e a UNICA linha de deduplicacao — suficiente porque cobre
replays tardios de horas/dias (TTL configuravel 7-30d) com validacao
explicita de `expiration` na leitura, dentro da propria transacao.

Escrita atomica na mesma transacao (Firestore exige reads antes de writes):
  1. Ledger: doc `TENANT#t#IDEMP#actor#device#key` na colecao do ledger —
     campo `expiration` como Timestamp (habilita TTL policy do Firestore)
     + validacao explicita na leitura (o sweep do TTL e eventual).
  2. Evento: trilha append-only, doc `TENANT#t#PLACE#p#EVT#occ#actor#dev#key`
     via `transaction.create` (nunca reescreve — correcoes sao eventos
     compensatorios, §3.3.1).
  3. Sequencial da entidade: doc `ESEQ#t#entity#entity_id` (versao otimista).
  4. Agregado diario: doc `DAGG#t#place#dia#S##` com Increment(1) atomico —
     write sharding identico ao AWS (a leitura soma os shards).

Replay tardio → doc do ledger presente e valido → a resposta original
gravada nele e devolvida como `duplicate` SEM regravar nada. Replay apos
o sweep do TTL do ledger com evento presente → `duplicate` reconstruido
da trilha. Payload adulterado com a mesma chave → fingerprint divergente
→ `PayloadFingerprintMismatch` → HTTP 422 na camada de entrada (IETF
Idempotency-Key draft-09); no push do Pub/Sub e veneno terminal — ack sem
retry (retry nao cura adulteracao).
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

try:  # SDK real na Cloud Function; os testes injetam um fake duck-typed.
    from google.api_core import exceptions as _gax
    from google.cloud import firestore as _firestore
except ImportError:  # pragma: no cover - ambiente sem SDK (pytest local)
    _firestore = None  # type: ignore[assignment]
    _gax = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

# Spec AWS-IDEM-01 (mantida no port): expires_after_seconds entre 7 e 30 dias.
MIN_TTL_SECONDS = 7 * 24 * 3600
MAX_TTL_SECONDS = 30 * 24 * 3600
DEFAULT_TTL_SECONDS = MAX_TTL_SECONDS

# Write sharding das chaves de agregacao diaria (spec AWS-IDEM-01): o
# contador do dia por atrativo e dividido em N shards para absorver picos
# de escrita (doc quente em atrativo de pico); a leitura soma os shards.
DEFAULT_SHARD_COUNT = 8

# Corridas de transacao (contencao otimista do Firestore: Aborted/
# FailedPrecondition) sao resolvidas com nova tentativa, com teto de
# seguranca — mesma semantica do MAX_WRITE_ATTEMPTS do port AWS.
MAX_WRITE_ATTEMPTS = 3

_RETRYABLE_TX_CODES: tuple[type[Exception], ...] = (
    tuple(
        code
        for code in (
            getattr(_gax, "Aborted", None),
            getattr(_gax, "FailedPrecondition", None),
        )
        if code is not None
    )
    if _gax is not None
    else ()
)


class _Increment:
    """Sentinela de incremento atomico quando o SDK nao esta instalado.

    Em runtime real usamos `firestore.Increment` (transform server-side).
    O fake dos testes resolve qualquer objeto com atributo `.value`.
    """

    def __init__(self, value: int) -> None:
        self.value = value


Increment = getattr(_firestore, "Increment", _Increment) if _firestore else _Increment

# prefixo do comando -> (entidade canonica, refs candidatas no payload).
# PARIDADE com api/app/targets.py — mesma fonte: contratos docs/contracts/.
COMMAND_TARGETS: dict[str, tuple[str, tuple[str, ...]]] = {
    "session": ("monitoring_session", ("session_id",)),
    "queue": ("queue_entry", ("group_ref",)),
    "visit": ("visit", ("visit_ref",)),
    "reservation": ("reservation", ("reservation_ref", "reservation_id")),
    "payment": ("payment", ("payment_ref",)),
    "print": ("print_job", ("print_ref", "job_ref")),
    "receipt": ("receipt", ("receipt_id", "receipt_ref")),
    "voucher": ("voucher", ("voucher_ref",)),
    "incident": ("incident", ("incident_ref",)),
    "observation": ("environmental_observation", ("observation_ref",)),
    "snapshot": ("media_snapshot", ("snapshot_ref",)),
    "decision": ("decision_log", ("decision_ref",)),
    "agency_arrival": ("agency_arrival", ("arrival_ref", "agency_ref")),
    "place": ("place", ("place_id",)),
    "device": ("device", ("device_ref", "device_id")),
    "actor": ("actor", ("actor_ref", "actor_id")),
}


class PayloadFingerprintMismatch(Exception):
    """Mesma idempotency_key reutilizada com payload diferente → HTTP 422."""


class IngestWriteConflict(Exception):
    """Transacao abortada por contencao persistente (retries esgotados)."""


def payload_fingerprint(payload: dict[str, Any]) -> str:
    """SHA-256 do payload em JSON canonico.

    PARIDADE obrigatoria com api/app/fingerprint.py e com o port AWS:
    sort_keys + separadores compactos + ensure_ascii=False. A chave de
    dedup e a mesma nos dois lados — qualquer mudanca precisa ser espelhada.
    """
    canonical = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def resolve_target(command: str, payload: dict[str, Any]) -> tuple[str, str | None]:
    """Espelha api/app/targets.py: (entidade, entity_id do payload ou None)."""
    prefix = command.split(".", 1)[0]
    entity, ref_fields = COMMAND_TARGETS.get(prefix, (prefix, ()))
    for field in (*ref_fields, "entity_id"):
        value = payload.get(field)
        if value:
            return entity, str(value)
    return entity, None


def _tx_get_one(tx: Any, ref: Any) -> Any:
    """Normaliza `tx.get(ref)` para um snapshot unico.

    O cliente real do Firestore devolve um GENERATOR de DocumentSnapshots
    (a assinatura aceita N refs); o FakeTransaction dos testes devolve o
    snapshot direto. Detectado em producao no smoke test GCP-3
    (`AttributeError: 'generator' object has no attribute 'exists'`).
    """
    snap = tx.get(ref)
    if not hasattr(snap, "exists"):
        snap = next(iter(snap))
    return snap


def _iso_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _as_dt(value: Any) -> datetime:
    """Normaliza Timestamp do Firestore/datetime/epoch para datetime UTC."""
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, UTC)
    # DatetimeWithNanoseconds e outros tipos do SDK expoem timestamp_pb/timestamp
    if hasattr(value, "timestamp"):
        return datetime.fromtimestamp(value.timestamp(), UTC)
    raise TypeError(f"tipo de timestamp nao suportado: {type(value)!r}")


class IdempotencyLedger:
    """Ledger de deduplicacao duravel para a ingestao sombra (Firestore).

    - `ledger_collection`:    doc id = TENANT#{t}#IDEMP#{actor}#{device}#{key}
    - `events_collection`:    doc id = {pk}#{sk}, com
                              pk = TENANT#{t}#PLACE#{place},
                              sk = EVT#{occurred_at}#{actor}#{device}#{key}
                              (o escopo do dedup e o do contrato: actor+device+key)
    - `aggregates_collection`: doc id = DAGG#{t}#{place}#{day}#S{shard}
                              ou ESEQ#{t}#{entity}#{entity_id}
    """

    def __init__(
        self,
        *,
        client: Any = None,
        ledger_collection: str,
        events_collection: str,
        aggregates_collection: str,
        ttl_seconds: int = DEFAULT_TTL_SECONDS,
        shard_count: int = DEFAULT_SHARD_COUNT,
        clock: Any = None,
    ) -> None:
        if not MIN_TTL_SECONDS <= ttl_seconds <= MAX_TTL_SECONDS:
            raise ValueError(
                f"ttl_seconds={ttl_seconds} fora da faixa da spec "
                f"AWS-IDEM-01 ({MIN_TTL_SECONDS}-{MAX_TTL_SECONDS}s, 7-30d)"
            )
        if shard_count < 1:
            raise ValueError("shard_count precisa ser >= 1")
        if client is None:
            if _firestore is None:
                raise RuntimeError(
                    "google-cloud-firestore nao instalado e nenhum client "
                    "injetado — impossivel construir o ledger"
                )
            client = _firestore.Client()
        self.client = client
        self.ledger_collection = ledger_collection
        self.events_collection = events_collection
        self.aggregates_collection = aggregates_collection
        self.ttl_seconds = ttl_seconds
        self.shard_count = shard_count
        self._clock = clock or time.time

    # -- chaves / documentos -------------------------------------------------

    @staticmethod
    def ledger_pk(tenant_id: str, actor_id: str, device_id: str, key: str) -> str:
        return f"TENANT#{tenant_id}#IDEMP#{actor_id}#{device_id}#{key}"

    @staticmethod
    def event_pk(tenant_id: str, place_id: str) -> str:
        return f"TENANT#{tenant_id}#PLACE#{place_id}"

    @staticmethod
    def event_sk(occurred_at: str, actor: str, device: str, key: str) -> str:
        return f"EVT#{occurred_at}#{actor}#{device}#{key}"

    @classmethod
    def event_doc_id(
        cls,
        tenant_id: str,
        place_id: str,
        occurred_at: str,
        actor: str,
        device: str,
        key: str,
    ) -> str:
        pk = cls.event_pk(tenant_id, place_id)
        sk = cls.event_sk(occurred_at, actor, device, key)
        return f"{pk}#{sk}"

    def aggregate_pk(self, tenant_id: str, place_id: str, day: str, key: str) -> str:
        # Shard deterministico por idempotency_key: replays do mesmo comando
        # cairiam no mesmo shard (a transacao devolve duplicate antes disso).
        shard = uuid.UUID(key).int % self.shard_count
        return f"DAGG#{tenant_id}#{place_id}#{day}#S{shard:02d}"

    @staticmethod
    def entity_seq_pk(tenant_id: str, entity: str, entity_id: str) -> str:
        return f"ESEQ#{tenant_id}#{entity}#{entity_id}"

    def _doc(self, collection: str, doc_id: str) -> Any:
        return self.client.collection(collection).document(doc_id)

    # -- caminho principal ----------------------------------------------------

    def ingest(self, envelope: dict[str, Any], *, tenant_id: str) -> dict[str, Any]:
        """Aplica o envelope de forma idempotente. Retorna a confirmacao."""
        key = str(envelope["idempotency_key"])
        actor = envelope["actor_id"]
        device = envelope["device_id"]
        payload = envelope["payload"]
        occurred_at = envelope["occurred_at"]
        fingerprint = payload_fingerprint(payload)
        place_id = str(payload.get("place_id") or "unknown")
        entity, entity_id = resolve_target(envelope["command"], payload)
        entity_id = entity_id or str(uuid.uuid4())

        for _attempt in range(MAX_WRITE_ATTEMPTS):
            transaction = self.client.transaction()
            try:
                # O cliente real do Firestore NAO inicia a tx em __enter__
                # (o context manager vem de WriteBatch e so commita) —
                # _begin()/_commit()/_rollback() explicitos, mesma
                # interface exposta pelo FakeTransaction dos testes.
                transaction._begin()
                result = self._ingest_tx(
                    transaction,
                    envelope=envelope,
                    tenant_id=tenant_id,
                    key=key,
                    actor=actor,
                    device=device,
                    occurred_at=occurred_at,
                    place_id=place_id,
                    entity=entity,
                    entity_id=entity_id,
                    fingerprint=fingerprint,
                )
                transaction._commit()
                return result
            except PayloadFingerprintMismatch:
                if transaction.in_progress:
                    transaction._rollback()
                raise
            except _RETRYABLE_TX_CODES:
                if transaction.in_progress:
                    transaction._rollback()
                continue  # contencao otimista: nova tentativa
        raise IngestWriteConflict(
            f"ingest abortado apos {MAX_WRITE_ATTEMPTS} tentativas "
            f"(contencao persistente) para key={key}"
        )

    def _ingest_tx(
        self,
        tx: Any,
        *,
        envelope: dict[str, Any],
        tenant_id: str,
        key: str,
        actor: str,
        device: str,
        occurred_at: str,
        place_id: str,
        entity: str,
        entity_id: str,
        fingerprint: str,
    ) -> dict[str, Any]:
        """Corpo da transacao: dedup → reads → writes atomicos.

        O Firestore exige que todas as leituras precedam as escritas; a
        propria transacao garante consistencia de snapshot — os documentos
        lidos nao podem mudar sem abortar (equivalente as condicoes do
        TransactWriteItems, com a leitura dentro da tx em vez de post-hoc).
        """
        now_dt = datetime.fromtimestamp(int(self._clock()), UTC)
        expire_dt = now_dt + timedelta(seconds=self.ttl_seconds)

        ledger_ref = self._doc(
            self.ledger_collection, self.ledger_pk(tenant_id, actor, device, key)
        )
        event_ref = self._doc(
            self.events_collection,
            self.event_doc_id(
                tenant_id, place_id, occurred_at, actor, device, key
            ),
        )
        seq_ref = self._doc(
            self.aggregates_collection,
            self.entity_seq_pk(tenant_id, entity, entity_id),
        )
        agg_ref = self._doc(
            self.aggregates_collection,
            self.aggregate_pk(tenant_id, place_id, occurred_at[:10], key),
        )

        # -- reads (todos antes dos writes) -----------------------------------
        ledger_snap = _tx_get_one(tx, ledger_ref)
        if ledger_snap.exists:
            data = ledger_snap.to_dict()
            # Validacao explicita de expiration na leitura: doc vencido cujo
            # TTL ainda nao varreu nao vale como dedup — cai para "novo".
            if _as_dt(data["expiration"]) > now_dt:
                if data["payload_fingerprint"] != fingerprint:
                    raise PayloadFingerprintMismatch(
                        f"idempotency_key {key} reutilizada com payload "
                        f"divergente (actor={actor}, device={device})"
                    )
                stored = json.loads(data["response"])
                return {**stored, "status": "duplicate"}

        # Ledger ausente OU expirado: se o evento ja existe (replay apos
        # sweep do TTL do ledger), e dedup legitimo — reconstruir a
        # confirmacao a partir da trilha, sem regravar.
        event_snap = _tx_get_one(tx, event_ref)
        if event_snap.exists:
            ev = event_snap.to_dict()
            if ev["payload_fingerprint"] != fingerprint:
                raise PayloadFingerprintMismatch(
                    f"idempotency_key {key} reutilizada com payload "
                    "divergente (ledger varrido, evento presente)"
                )
            return {
                "event_id": ev["event_id"],
                "status": "duplicate",
                "server_timestamp": ev["server_timestamp"],
                "entity": ev["entity"],
                "entity_id": ev["entity_id"],
                "version": int(ev["version"]),
                "error": None,
            }

        seq_snap = _tx_get_one(tx, seq_ref)
        seq = int(seq_snap.to_dict()["seq"]) if seq_snap.exists else 0
        version = seq + 1
        event_id = str(uuid.uuid4())
        response = {
            "event_id": event_id,
            "status": "applied",
            "server_timestamp": _iso_now(),
            "entity": entity,
            "entity_id": entity_id,
            "version": version,
            "error": None,
        }

        # -- writes atomicos --------------------------------------------------
        tx.set(
            ledger_ref,
            {
                "pk": self.ledger_pk(tenant_id, actor, device, key),
                "payload_fingerprint": fingerprint,
                "response": json.dumps(response),
                "event_id": event_id,
                "created_at": now_dt,
                # Timestamp: habilita a TTL policy do Firestore sobre o
                # campo (google_firestore_field.ttl_config no shadow/main.tf)
                "expiration": expire_dt,
            },
        )
        # Trilha append-only: create-only — nunca reescreve (§3.3.1).
        tx.create(
            event_ref,
            {
                "pk": self.event_pk(tenant_id, place_id),
                "sk": self.event_sk(occurred_at, actor, device, key),
                "event_id": event_id,
                "schema_version": str(envelope["schema_version"]),
                "command": envelope["command"],
                "actor_id": actor,
                "device_id": device,
                "idempotency_key": key,
                "occurred_at": occurred_at,
                "server_timestamp": response["server_timestamp"],
                "entity": entity,
                "entity_id": entity_id,
                "version": version,
                "payload_fingerprint": fingerprint,
                "payload": json.dumps(envelope["payload"], ensure_ascii=False),
            },
        )
        # Contador sequencial da entidade (versao do evento): leitura dentro
        # da tx + escrita — a contencao aborta e retenta, igual ao otimista.
        tx.set(seq_ref, {"seq": version})
        # Agregacao diaria com write sharding — Increment atomico so roda
        # quando o evento e de fato novo (mesma transacao).
        tx.set(agg_ref, {"event_count": Increment(1)}, merge=True)
        return response


_LEDGER: IdempotencyLedger | None = None


def _ledger_from_env() -> IdempotencyLedger:
    global _LEDGER
    if _LEDGER is None:
        _LEDGER = IdempotencyLedger(
            ledger_collection=os.environ.get(
                "LEDGER_COLLECTION", "idempotency_ledger"
            ),
            events_collection=os.environ.get("EVENTS_COLLECTION", "events"),
            aggregates_collection=os.environ.get(
                "AGGREGATES_COLLECTION", "aggregates"
            ),
            ttl_seconds=int(
                os.environ.get("IDEMPOTENCY_TTL_SECONDS", DEFAULT_TTL_SECONDS)
            ),
            shard_count=int(
                os.environ.get("AGGREGATE_SHARDS", DEFAULT_SHARD_COUNT)
            ),
        )
    return _LEDGER


def _decode_message(message: dict[str, Any]) -> dict[str, Any] | None:
    """Decodifica `message.data` (base64 ou dict) do envelope de push Pub/Sub.

    Retorna None quando nao e JSON valido (veneno terminal).
    """
    raw = message.get("data")
    if raw is None:
        return None
    if isinstance(raw, dict):
        return raw  # data ja desserializado (ex.: teste/invocacao direta)
    try:
        if isinstance(raw, str):
            raw = base64.b64decode(raw)
        return json.loads(raw)
    except (ValueError, TypeError):
        return None


_REQUIRED_KEYS = (
    "idempotency_key",
    "actor_id",
    "device_id",
    "occurred_at",
    "command",
    "schema_version",
    "payload",
)


def handle_push(
    body: dict[str, Any], *, ledger: IdempotencyLedger | None = None
) -> tuple[dict[str, Any], int]:
    """Processa o envelope HTTP de uma subscription push do Pub/Sub.

    Formato do fio (producer.py): `message.data` = envelope canonico em
    base64; `tenant_id`/`place_id` via `message.attributes` (o envelope
    publico e additionalProperties:false — o contexto viaja fora do body).

    Resposta HTTP para o push: 2xx = ack; 5xx = nack → retry ate
    `max_delivery_attempts=5` → DLQ `jalapao-ingest-dlq`. Veneno terminal
    (JSON invalido, envelope malformado ou fingerprint divergente — o 422
    da camada de entrada) recebe ack sem retry.
    """
    ledger = ledger or _ledger_from_env()
    message = (body or {}).get("message") or {}
    envelope = _decode_message(message)
    if (
        envelope is None
        or any(k not in envelope for k in _REQUIRED_KEYS)
        or not isinstance(envelope.get("payload"), dict)
    ):
        logger.error(
            "descartando mensagem invalida: %s", message.get("messageId")
        )
        return {"status": "discarded"}, 200
    tenant_id = (message.get("attributes") or {}).get("tenant_id", "jalapao")
    try:
        result = ledger.ingest(envelope, tenant_id=tenant_id)
        logger.info(
            "ingest %s event_id=%s key=%s",
            result["status"],
            result["event_id"],
            envelope.get("idempotency_key"),
        )
        return result, 200
    except PayloadFingerprintMismatch as exc:
        logger.error("rejeicao terminal 422: %s", exc)
        return {"status": "rejected", "error": "fingerprint_mismatch"}, 200
    except Exception:
        logger.exception(
            "falha transitoria no message %s", message.get("messageId")
        )
        return {"status": "error"}, 500
