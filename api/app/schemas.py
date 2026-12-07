import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

# Espelha docs/contracts/schema/command-envelope.schema.json (Draft 2020-12).
# Manter os patterns/restricoes alinhados ao JSON Schema — ele e a fonte de
# verdade do contrato.


class CommandRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    command: str = Field(pattern=r"^[a-z_]+\.[a-z_]+$")
    idempotency_key: uuid.UUID
    actor_id: str = Field(min_length=1)
    device_id: str = Field(min_length=1)
    occurred_at: datetime
    payload: dict[str, Any]


class CommandError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(pattern=r"^[A-Z_]+$")
    message: str
    details: Any = None


class CommandResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_id: uuid.UUID
    # Extensao minima sombra (GCP-3B): "accepted" so e emitido pelo caminho
    # backend="shadow" no POST — o comando foi enfileirado de forma duravel
    # no Pub/Sub e a confirmacao autoritativa (applied/duplicate) chega via
    # GET /v1/commands/{key} quando a funcao `ingest_idempotente` grava o
    # ledger. O schema publico docs/contracts/schema/command-envelope.schema.json
    # mantem enum [applied|duplicate|rejected]; alinhar o contrato e decisao
    # de contrato posterior, nao desta tarefa. O caminho postgres nunca emite
    # "accepted".
    status: Literal["applied", "duplicate", "rejected", "accepted"]
    server_timestamp: datetime
    entity: str = Field(min_length=1)
    entity_id: str = Field(min_length=1)
    version: int = Field(ge=1)
    error: CommandError | None
