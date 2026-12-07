"""Produtor do pipeline sombra — publicacao de envelopes no Pub/Sub.

Spec GCP (docs/architecture/GCP-SOUTHAMERICA-EAST1.md §1): o Pub/Sub
`jalapao-ingest` usa `ordering_key = "{tenant_id}#{place_id}"` — ordem por
chave, nao FIFO estrito nem dedup nativa. A dedup mora toda no ledger
Firestore (ingest_idempotente.py).

DELTA vs. o producer AWS: `MessageGroupId` era `tenant#place#device`
(ajuste anti head-of-line blocking da spec). A spec GCP fixa
`ordering_key = tenant_id#place_id` — escopo mais largo, ordenacao estrita
por atrativo. Validar em carga real se tablets concorrentes do mesmo
atrativo geram latencia de head-of-line; o ajuste documentado no README
AWS permanece opcao se a spec for revisada.

Uso: ponto de integracao do producer que o GCP-3 liga (Cloud Run
`jalapao-ingest-api` → publish). Enquanto GCP-3 estiver bloqueado
(#manual), este modulo existe apenas como codigo testado.
"""

from __future__ import annotations

import json
from typing import Any


def ordering_key(tenant_id: str, place_id: str) -> str:
    """Chave de ordenacao por atrativo dentro do tenant (spec GCP)."""
    return f"{tenant_id}#{place_id}"


def publish_envelope(
    publisher: Any,
    topic_path: str,
    envelope: dict[str, Any],
    *,
    tenant_id: str,
    place_id: str | None = None,
) -> Any:
    """Publica um command-envelope no topico de ingestao sombra.

    `tenant_id` e `place_id` vao como message attributes (o envelope
    publico e additionalProperties:false — o fio interno carrega o
    contexto fora dele). `place_id` default: payload.place_id do envelope.

    Retorna o future do `PublisherClient.publish` real (`.result()` →
    message_id) — no fake dos testes, um objeto com `.result()` igual.
    """
    place = place_id or str(envelope.get("payload", {}).get("place_id") or "unknown")
    return publisher.publish(
        topic_path,
        json.dumps(envelope, ensure_ascii=False).encode("utf-8"),
        ordering_key=ordering_key(tenant_id, place),
        tenant_id=tenant_id,
        place_id=place,
    )
