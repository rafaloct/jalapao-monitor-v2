import datetime as dt

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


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
    # Split na fonte efetivamente enviado ao MP (application_fee). Zero no
    # modo degradado (conta sem marketplace) e no metodo external.
    fee_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Taxa da plataforma devida pelo uso do checkout (mp_link), registrada
    # sempre — mesmo quando o split na fonte nao acontece (reconciliacao a
    # parte). Nao inclui a taxa do proprio Mercado Pago. Colunas adicionadas
    # depois do create_all original: db.upgrade_schema garante em bancos
    # existentes.
    platform_fee_bps: Mapped[int] = mapped_column(Integer, default=0)
    platform_fee_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Tarifa do proprio Mercado Pago informada em fee_details. NULL = o MP
    # nao informou (ou pedido anterior a coluna); nunca tratar como zero.
    mp_fee_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), default="awaiting", index=True
    )  # awaiting|paid|external_confirmed|cancelled|refunded
    mp_payment_id: Mapped[str | None] = mapped_column(
        String(32), nullable=True, index=True
    )
    pix_qr_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    pix_qr_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    external_reference: Mapped[str | None] = mapped_column(String(128), nullable=True)
    # Checkout acumulado TrioVia (#160): prazo repasse 7/15/30d, taxa por prazo
    # substitui 1% (platform_fee_bps=250/175/100). payout_status:
    # ''|pending|paid_out|cancelled_refund|refund_after_payout
    payout_term_days: Mapped[int] = mapped_column(Integer, default=0)
    payout_status: Mapped[str] = mapped_column(String(24), default="")
    paid_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    payout_due_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    payout_paid_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
    items: Mapped[list["PaymentOrderItem"]] = relationship(
        back_populates="order",
        lazy="selectin",
        cascade="all, delete-orphan",
        order_by="PaymentOrderItem.id",
    )


class PaymentOrderItem(Base):
    """Itens do pedido por categoria de ingresso (PAY-9).

    Preco unitario congelado no momento da venda: mudancas posteriores no
    catalogo (PocketBase `ticket_products`) nao alteram pedidos ja criados.
    Pedidos antigos (formato so `amount_cents`) nao tem itens.
    """

    __tablename__ = "payment_order_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("payment_orders.id"), index=True
    )
    product: Mapped[str] = mapped_column(String(80))
    category: Mapped[str] = mapped_column(String(16), default="inteira")
    unit_cents: Mapped[int] = mapped_column(Integer)
    qty: Mapped[int] = mapped_column(Integer)
    subtotal_cents: Mapped[int] = mapped_column(Integer)
    order: Mapped[PaymentOrder] = relationship(back_populates="items")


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
