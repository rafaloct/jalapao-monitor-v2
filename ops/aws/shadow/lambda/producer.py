"""Produtor do pipeline sombra — envio de envelopes ao SQS FIFO.

Spec AWS-IDEM-01: `MessageGroupId = "{tenant_id}#{place_id}#{device_id}"`.

Detalhe do ajuste vs. §3.2 do plano (tenant#place): o sufixo `#device_id`
evita head-of-line blocking em atrativo de pico — a ordem estrita que
importa e a causal do outbox de cada tablet (chegada → entrada → saida →
ajuste do MESMO device), e tablets diferentes do mesmo atrativo passam a
processar em paralelo.

`MessageDeduplicationId = {idempotency_key}` continua como primeira
linha de dedup (janela nativa de 5 min); o IdempotencyLedger no DynamoDB
cobre replays tardios (ingest_idempotente.py).

Uso: esta funcao e o ponto de integracao do producer que o AWS-3 ligar
(API Gateway → SQS direto ou Lambda produtora). Enquanto AWS-3 estiver
bloqueado (#manual, IAM), o modulo existe apenas como codigo testado.
"""

from __future__ import annotations

import json
from typing import Any


def message_group_id(tenant_id: str, place_id: str, device_id: str) -> str:
    """Grupo de ordenacao causal por tablet dentro do atrativo."""
    return f"{tenant_id}#{place_id}#{device_id}"


def send_to_fifo(
    client: Any,
    queue_url: str,
    envelope: dict[str, Any],
    *,
    tenant_id: str,
    place_id: str | None = None,
) -> dict[str, Any]:
    """Publica um command-envelope no FIFO de ingestao sombra.

    `tenant_id` e `place_id` vao como messageAttributes (o envelope publico
    e additionalProperties:false — o fio interno carrega o contexto fora
    dele). `place_id` default: payload.place_id do envelope.
    """
    place = place_id or str(envelope.get("payload", {}).get("place_id") or "unknown")
    return client.send_message(
        QueueUrl=queue_url,
        MessageBody=json.dumps(envelope, ensure_ascii=False),
        MessageGroupId=message_group_id(
            tenant_id, place, envelope["device_id"]
        ),
        MessageDeduplicationId=str(envelope["idempotency_key"]),
        MessageAttributes={
            "tenant_id": {"DataType": "String", "StringValue": tenant_id},
            "place_id": {"DataType": "String", "StringValue": place},
        },
    )
