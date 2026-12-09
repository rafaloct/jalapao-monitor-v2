import datetime as dt

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


class Base(DeclarativeBase):
    pass


class PaymentAccount(Base):
    """Vínculo OAuth mp-connect: place → conta MP do contratante.

    Tokens Fernet-encrypted em repouso. Opt-in por contratante (D5):
    o place só cobra via MP depois de conectar aqui.
    """

    __tablename__ = "payment_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    place_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    mp_user_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)  # test users excedem int32
    access_token_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    refresh_token_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    token_expires_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    consent_terms_version: Mapped[str] = mapped_column(String(32), default="v1")
    status: Mapped[str] = mapped_column(String(24), default="keys_only")  # keys_only|active|disconnected
    ticket_priv_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    ticket_pub: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )


class OauthState(Base):
    """State one-time do fluxo OAuth (PAY-2) — consumido exatamente uma vez."""

    __tablename__ = "oauth_states"

    id: Mapped[int] = mapped_column(primary_key=True)
    state: Mapped[str] = mapped_column(String(96), unique=True, index=True)
    place_id: Mapped[str] = mapped_column(String(64), index=True)
    consent_terms_version: Mapped[str] = mapped_column(String(32), default="v1")
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    consumed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )


class PaymentOrder(Base):
    __tablename__ = "payment_orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_ref: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    place_id: Mapped[str] = mapped_column(String(64), index=True)
    module: Mapped[str] = mapped_column(String(24))  # cardapio|diaria|ticket|generico
    method: Mapped[str] = mapped_column(String(16))  # mp_link|external
    product: Mapped[str] = mapped_column(String(80), default="entrada")
    description: Mapped[str] = mapped_column(String(160), default="")
    amount_cents: Mapped[int] = mapped_column(Integer)
    fee_cents: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(
        String(24), default="awaiting", index=True
    )  # awaiting|paid|external_confirmed|cancelled|refunded
    mp_payment_id: Mapped[str | None] = mapped_column(
        String(32), nullable=True, index=True
    )
    pix_qr_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    pix_qr_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    external_reference: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class PaymentEvent(Base):
    """Trilha append-only de webhooks MP (auditoria)."""

    __tablename__ = "payment_events"
    __table_args__ = (
        UniqueConstraint("topic", "mp_id", "event_key", name="uq_event_mp_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_orders.id"), nullable=True
    )
    topic: Mapped[str] = mapped_column(String(32))
    mp_id: Mapped[str] = mapped_column(String(64))
    event_key: Mapped[str] = mapped_column(String(96), default="")
    raw_hmac_sha256: Mapped[str | None] = mapped_column(String(128), nullable=True)
    received_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )


class Ticket(Base):
    __tablename__ = "tickets"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    place_id: Mapped[str] = mapped_column(String(64), index=True)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_orders.id"), nullable=True
    )
    product: Mapped[str] = mapped_column(String(80), default="entrada")
    payload: Mapped[str] = mapped_column(Text)  # JLPAY1:...
    signature: Mapped[str] = mapped_column(String(128))
    valid_until: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    used_by_device: Mapped[str | None] = mapped_column(String(64), nullable=True)
    issued_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
