"""Fingerprint canonico do payload para dedup por idempotency_key.

PARIDADE obrigatoria com ops/aws/shadow/lambda/ingest_idempotente.py
(pipeline sombra AWS-IDEM-01): SHA-256 do JSON com sort_keys, separadores
compactos e ensure_ascii=False. A chave de dedup e a mesma nos dois
lados — qualquer mudanca aqui precisa ser espelhada.
"""

import hashlib
import json
from typing import Any


def payload_fingerprint(payload: dict[str, Any]) -> str:
    canonical = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
