import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, DateTime, Index, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Event(Base):
    """Serie imutavel de eventos (scaffold).

    Cada linha e a confirmacao persistida de um comando aceito no envelope de
    docs/contracts/schema/command-envelope.schema.json. Eventos nunca sao
    editados nem apagados — correcoes sao eventos compensatorios (regra 1 da
    taxonomia, docs/contracts/events/README.md §1). Comandos rejeitados nao
    gravam evento.
    """

    __tablename__ = "events"
    __table_args__ = (
        # Dedup do contrato: actor_id + device_id + idempotency_key
        # (monitoring-session.md §3). A constraint e o mecanismo real de
        # dedup sob concorrencia — IntegrityError vira resposta "duplicate".
        UniqueConstraint(
            "actor_id", "device_id", "idempotency_key", name="uq_events_dedup"
        ),
        Index("ix_events_entity", "entity", "entity_id"),
    )

    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, default=uuid.uuid4
    )
    schema_version: Mapped[str] = mapped_column(String(32))
    command: Mapped[str] = mapped_column(String(128), index=True)
    actor_id: Mapped[str] = mapped_column(String(128))
    device_id: Mapped[str] = mapped_column(String(128))
    idempotency_key: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    server_timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    entity: Mapped[str] = mapped_column(String(64))
    entity_id: Mapped[str] = mapped_column(String(128))
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="applied")
    payload: Mapped[dict] = mapped_column(
        JSON().with_variant(JSONB, "postgresql")
    )
    # SHA-256 do payload canonico (app/fingerprint.py): mesma chave de
    # dedup com payload divergente vira 422, nao `duplicate` (IETF
    # Idempotency-Key draft-09; paridade com o ledger sombra AWS-IDEM-01).
    payload_fingerprint: Mapped[str] = mapped_column(String(64))
