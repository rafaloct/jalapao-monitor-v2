"""Processador idempotente da ingestao Fase 1 Sombra (AWS-IDEM-01).

Segunda linha de deduplicacao — alem da janela de 5 minutos do SQS FIFO
(`MessageDeduplicationId`): `IdempotencyLedger` no DynamoDB com TTL
configuravel entre 7 e 30 dias e validacao explicita de `expiration` na
leitura (o sweep do TTL do DynamoDB pode levar ate 48h — um item vencido
pode ainda estar fisicamente presente).

Escrita atomica via TransactWriteItems, na mesma transacao:
  1. Put da chave no ledger (condicao: inexistente OU `expiration` vencida)
  2. Put do evento na trilha append-only (condicao: item inexistente)
  3. Update do contador sequencial da entidade (condicao otimista de versao)
  4. Update ADD +1 no agregado diario com write sharding

Replay tardio (>5 min, fora da janela nativa do FIFO) → a condicao do
ledger falha, a transacao inteira cancela (evento, contador e agregado
nao sao gravados) → a resposta original gravada no item do ledger e
devolvida como `duplicate` SEM duplicar contagem.

Mesma chave com payload adulterado → fingerprint divergente →
PayloadFingerprintMismatch, mapeado a HTTP 422 na camada de entrada
(IETF Idempotency-Key draft-09).
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger(__name__)

# Spec AWS-IDEM-01: expires_after_seconds entre 7 e 30 dias.
MIN_TTL_SECONDS = 7 * 24 * 3600
MAX_TTL_SECONDS = 30 * 24 * 3600
DEFAULT_TTL_SECONDS = MAX_TTL_SECONDS

# Write sharding das chaves de agregacao diaria (spec AWS-IDEM-01): o
# contador do dia por atrativo e dividido em N shards para absorver picos
# de escrita (particao quente em atrativo de pico); a leitura soma os shards.
DEFAULT_SHARD_COUNT = 8

# Corridas otimistas no contador sequencial da entidade (versao do evento)
# sao resolvidas com releitura + nova tentativa, com teto de seguranca.
MAX_WRITE_ATTEMPTS = 3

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
    """Transacao cancelada por causa nao dedutivel (retries esgotados)."""


def payload_fingerprint(payload: dict[str, Any]) -> str:
    """SHA-256 do payload em JSON canonico.

    PARIDADE obrigatoria com api/app/fingerprint.py: sort_keys +
    separadores compactos + ensure_ascii=False. A chave de dedup e a
    mesma nos dois lados — qualquer mudanca aqui precisa ser espelhada.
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


def _iso_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class IdempotencyLedger:
    """Ledger de deduplicacao duravel para a ingestao sombra.

    - `ledger_table`:     pk = TENANT#{t}#IDEMP#{actor}#{device}#{key}
    - `events_table`:     pk = TENANT#{t}#PLACE#{place}
                          sk = EVT#{occurred_at}#{actor}#{device}#{key}
                          (o escopo do dedup e o do contrato: actor+device+key)
    - `aggregates_table`: pk = DAGG#{t}#{place}#{day}#S{shard}
                          ou ESEQ#{t}#{entity}#{entity_id}
    """

    def __init__(
        self,
        *,
        client: Any = None,
        ledger_table: str,
        events_table: str,
        aggregates_table: str,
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
        self.client = client or boto3.client("dynamodb")
        self.ledger_table = ledger_table
        self.events_table = events_table
        self.aggregates_table = aggregates_table
        self.ttl_seconds = ttl_seconds
        self.shard_count = shard_count
        self._clock = clock or time.time

    # -- chaves ------------------------------------------------------------

    @staticmethod
    def ledger_pk(tenant_id: str, actor_id: str, device_id: str, key: str) -> str:
        return f"TENANT#{tenant_id}#IDEMP#{actor_id}#{device_id}#{key}"

    @staticmethod
    def event_pk(tenant_id: str, place_id: str) -> str:
        return f"TENANT#{tenant_id}#PLACE#{place_id}"

    @staticmethod
    def event_sk(occurred_at: str, actor: str, device: str, key: str) -> str:
        return f"EVT#{occurred_at}#{actor}#{device}#{key}"

    def aggregate_pk(self, tenant_id: str, place_id: str, day: str, key: str) -> str:
        # Shard deterministico por idempotency_key: replays do mesmo comando
        # cairiam no mesmo shard (a transacao cancela antes de chegar aqui).
        shard = uuid.UUID(key).int % self.shard_count
        return f"DAGG#{tenant_id}#{place_id}#{day}#S{shard:02d}"

    @staticmethod
    def entity_seq_pk(tenant_id: str, entity: str, entity_id: str) -> str:
        return f"ESEQ#{tenant_id}#{entity}#{entity_id}"

    # -- caminho principal ---------------------------------------------------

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
            version = self._entity_seq(tenant_id, entity, entity_id) + 1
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
            try:
                self.client.transact_write_items(
                    TransactItems=self._tx_items(
                        tenant_id=tenant_id,
                        key=key,
                        actor=actor,
                        device=device,
                        occurred_at=occurred_at,
                        place_id=place_id,
                        envelope=envelope,
                        event_id=event_id,
                        entity=entity,
                        entity_id=entity_id,
                        version=version,
                        fingerprint=fingerprint,
                        response=response,
                    )
                )
            except ClientError as exc:
                if exc.response["Error"]["Code"] != "TransactionCanceledException":
                    raise
                outcome = self._resolve_cancel(
                    envelope,
                    tenant_id=tenant_id,
                    fingerprint=fingerprint,
                )
                if outcome is not None:
                    return outcome
                continue  # corrida de versao de entidade: rele e tenta de novo
            return response
        raise IngestWriteConflict(
            f"ingest abortado apos {MAX_WRITE_ATTEMPTS} tentativas "
            f"(corrida de versao persistente) para key={key}"
        )

    def _tx_items(
        self,
        *,
        tenant_id: str,
        key: str,
        actor: str,
        device: str,
        occurred_at: str,
        place_id: str,
        envelope: dict[str, Any],
        event_id: str,
        entity: str,
        entity_id: str,
        version: int,
        fingerprint: str,
        response: dict[str, Any],
    ) -> list[dict[str, Any]]:
        now = int(self._clock())
        expiration = now + self.ttl_seconds
        ledger_pk = self.ledger_pk(tenant_id, actor, device, key)
        event_pk = self.event_pk(tenant_id, place_id)
        event_sk = self.event_sk(occurred_at, actor, device, key)
        seq_pk = self.entity_seq_pk(tenant_id, entity, entity_id)
        agg_pk = self.aggregate_pk(
            tenant_id, place_id, occurred_at[:10], key
        )
        return [
            {
                # 1. Chave de idempotencia: nova OU expirada (validacao
                # explicita — o sweep do TTL pode levar ate 48h).
                "Put": {
                    "TableName": self.ledger_table,
                    "Item": {
                        "pk": {"S": ledger_pk},
                        "payload_fingerprint": {"S": fingerprint},
                        "response": {"S": json.dumps(response)},
                        "event_id": {"S": event_id},
                        "created_at": {"N": str(now)},
                        "expiration": {"N": str(expiration)},
                    },
                    "ConditionExpression": (
                        "attribute_not_exists(pk) OR #exp < :now"
                    ),
                    "ExpressionAttributeNames": {"#exp": "expiration"},
                    "ExpressionAttributeValues": {
                        ":now": {"N": str(now)},
                    },
                }
            },
            {
                # 2. Trilha append-only: Put condicional (§3.3.1 — eventos
                # nunca se reescrevem; correcoes sao eventos compensatorios).
                "Put": {
                    "TableName": self.events_table,
                    "Item": {
                        "pk": {"S": event_pk},
                        "sk": {"S": event_sk},
                        "event_id": {"S": event_id},
                        "schema_version": {
                            "S": str(envelope["schema_version"])
                        },
                        "command": {"S": envelope["command"]},
                        "actor_id": {"S": actor},
                        "device_id": {"S": device},
                        "idempotency_key": {"S": key},
                        "occurred_at": {"S": occurred_at},
                        "server_timestamp": {
                            "S": response["server_timestamp"]
                        },
                        "entity": {"S": entity},
                        "entity_id": {"S": entity_id},
                        "version": {"N": str(version)},
                        "payload_fingerprint": {"S": fingerprint},
                        "payload": {
                            "S": json.dumps(
                                envelope["payload"], ensure_ascii=False
                            )
                        },
                    },
                    "ConditionExpression": "attribute_not_exists(pk)",
                }
            },
            {
                # 3. Contador sequencial da entidade (versao do evento) —
                # concorrencia otimista: falha se outro writer avancou.
                "Update": {
                    "TableName": self.aggregates_table,
                    "Key": {"pk": {"S": seq_pk}},
                    "UpdateExpression": "SET seq = :new",
                    "ConditionExpression": (
                        "attribute_not_exists(seq) OR seq = :old"
                    ),
                    "ExpressionAttributeValues": {
                        ":new": {"N": str(version)},
                        ":old": {"N": str(version - 1)},
                    },
                }
            },
            {
                # 4. Agregacao diaria com write sharding — so incrementa
                # quando o evento e de fato novo (mesma transacao).
                "Update": {
                    "TableName": self.aggregates_table,
                    "Key": {"pk": {"S": agg_pk}},
                    "UpdateExpression": "ADD event_count :one",
                    "ExpressionAttributeValues": {
                        ":one": {"N": "1"},
                    },
                }
            },
        ]

    def _entity_seq(self, tenant_id: str, entity: str, entity_id: str) -> int:
        item = self.client.get_item(
            TableName=self.aggregates_table,
            Key={"pk": {"S": self.entity_seq_pk(tenant_id, entity, entity_id)}},
            ConsistentRead=True,
        ).get("Item")
        return int(item["seq"]["N"]) if item else 0

    def _resolve_cancel(
        self,
        envelope: dict[str, Any],
        *,
        tenant_id: str,
        fingerprint: str,
    ) -> dict[str, Any] | None:
        """Decide o que fazer com TransactionCanceledException.

        Retorna a resposta a devolver (duplicate/422 via excecao) ou None
        para tentar de novo (corrida de versao de entidade).
        """
        now = int(self._clock())
        key = str(envelope["idempotency_key"])
        pk = self.ledger_pk(
            tenant_id, envelope["actor_id"], envelope["device_id"], key
        )
        item = self.client.get_item(
            TableName=self.ledger_table,
            Key={"pk": {"S": pk}},
            ConsistentRead=True,
        ).get("Item")

        live_item = item is not None and int(item["expiration"]["N"]) > now
        if live_item:
            if item["payload_fingerprint"]["S"] != fingerprint:
                raise PayloadFingerprintMismatch(
                    f"idempotency_key {key} reutilizada com payload "
                    f"divergente (actor={envelope['actor_id']}, "
                    f"device={envelope['device_id']})"
                )
            stored = json.loads(item["response"]["S"])  # type: ignore[index]
            return {**stored, "status": "duplicate"}

        # Sem item no ledger: o cancelamento veio de outra condicao.
        # Se o evento ja existe (replay apos sweep do TTL do ledger),
        # e dedup legitimo — reconstruir a confirmacao a partir da trilha.
        payload = envelope["payload"]
        place_id = str(payload.get("place_id") or "unknown")
        event = self.client.get_item(
            TableName=self.events_table,
            Key={
                "pk": {
                    "S": self.event_pk(tenant_id, place_id),
                },
                "sk": {
                    "S": self.event_sk(
                        envelope["occurred_at"],
                        envelope["actor_id"],
                        envelope["device_id"],
                        key,
                    ),
                },
            },
            ConsistentRead=True,
        ).get("Item")
        if event is not None:
            if event["payload_fingerprint"]["S"] != fingerprint:
                raise PayloadFingerprintMismatch(
                    f"idempotency_key {key} reutilizada com payload "
                    "divergente (ledger varrido, evento presente)"
                )
            return {
                "event_id": event["event_id"]["S"],
                "status": "duplicate",
                "server_timestamp": event["server_timestamp"]["S"],
                "entity": event["entity"]["S"],
                "entity_id": event["entity_id"]["S"],
                "version": int(event["version"]["N"]),
                "error": None,
            }

        return None  # corrida de versao de entidade → retry


def _ledger_from_env() -> IdempotencyLedger:
    return IdempotencyLedger(
        client=boto3.client(
            "dynamodb", region_name=os.environ.get("AWS_REGION", "sa-east-1")
        ),
        ledger_table=os.environ["LEDGER_TABLE"],
        events_table=os.environ["EVENTS_TABLE"],
        aggregates_table=os.environ["AGGREGATES_TABLE"],
        ttl_seconds=int(
            os.environ.get("IDEMPOTENCY_TTL_SECONDS", DEFAULT_TTL_SECONDS)
        ),
        shard_count=int(os.environ.get("AGGREGATE_SHARDS", DEFAULT_SHARD_COUNT)),
    )


def _record_envelope(record: dict[str, Any]) -> dict[str, Any] | None:
    """Extrai (envelope, tenant_id) de um record SQS do pipeline sombra.

    Formato do fio (producer.py): body = envelope canonico; tenant_id e
    place_id via messageAttributes (o envelope publico e extra-forbid).
    Retorna None quando o body nao e JSON valido (veneno terminal).
    """
    try:
        envelope = json.loads(record["body"])
    except (json.JSONDecodeError, KeyError):
        return None
    attrs = record.get("messageAttributes", {})
    tenant_id = attrs.get("tenant_id", {}).get("stringValue", "jalapao")
    return envelope, tenant_id


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Consumidor do SQS FIFO jalapao-ingest.fifo (event source mapping).

    Veneno terminal (JSON invalido ou fingerprint divergente — o 422 da
    camada de entrada) NAO volta para a fila: retry nao cura adulteracao.
    Falhas transitorias (throttling, rede) vao para batchItemFailures e
    seguem para redrive/DLQ com maxReceiveCount=5.
    """
    ledger = _ledger_from_env()
    failures: list[dict[str, str]] = []
    records = event.get("Records", [])
    stop_index: int | None = None
    for index, record in enumerate(records):
        parsed = _record_envelope(record)
        if parsed is None:
            logger.error(
                "descartando record com body nao-JSON: %s",
                record.get("messageId"),
            )
            continue
        envelope, tenant_id = parsed
        try:
            result = ledger.ingest(envelope, tenant_id=tenant_id)
            logger.info(
                "ingest %s event_id=%s key=%s",
                result["status"],
                result["event_id"],
                envelope.get("idempotency_key"),
            )
        except PayloadFingerprintMismatch as exc:
            logger.error("rejeicao terminal 422: %s", exc)
        except Exception:
            logger.exception(
                "falha transitoria no record %s", record.get("messageId")
            )
            failures.append({"itemIdentifier": record["messageId"]})
            # FIFO: não commitar records posteriores antes do retry deste.
            # Em partial batch response, records não listados são deletados
            # como sucesso — por isso todos os não processados precisam entrar
            # explicitamente em batchItemFailures.
            stop_index = index
            break
    if stop_index is not None:
        seen = {item["itemIdentifier"] for item in failures}
        for pending in records[stop_index + 1 :]:
            message_id = pending.get("messageId")
            if message_id and message_id not in seen:
                failures.append({"itemIdentifier": message_id})
    return {"batchItemFailures": failures}
