"""Orders de pagamento (PAY-3) — PIX com application_fee + modo external + ledger."""
import datetime as dt
import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp
from ..config import get_settings
from ..db import get_session

router = APIRouter(prefix="/orders", tags=["orders"])
log = logging.getLogger("payapi.orders")

ALLOWED_MODULES = {"cardapio", "diaria", "ticket", "generico"}
ALLOWED_METHODS = {"mp_link", "external"}


class OrderIn(BaseModel):
    place_id: str = Field(min_length=1, max_length=64)
    module: str = Field(pattern="^(cardapio|diaria|ticket|generico)$")
    method: str = Field(pattern="^(mp_link|external)$", default="mp_link")
    description: str = Field(default="", max_length=160)
    amount_cents: int = Field(gt=0)
    product: str = Field(default="entrada", max_length=80)


def _out(o: models.PaymentOrder) -> dict:
    return {
        "order_ref": o.order_ref,
        "place_id": o.place_id,
        "module": o.module,
        "method": o.method,
        "product": o.product,
        "description": o.description,
        "amount_cents": o.amount_cents,
        "fee_cents": o.fee_cents,
        "status": o.status,
        "mp_payment_id": o.mp_payment_id,
        "pix_qr_code": o.pix_qr_code,
        "pix_qr_base64": o.pix_qr_base64,
        "external_reference": o.external_reference,
        "created_at": o.created_at.isoformat() if o.created_at else None,
        "updated_at": o.updated_at.isoformat() if o.updated_at else None,
    }


@router.post("", status_code=201)
async def create_order(
    body: OrderIn, session: AsyncSession = Depends(get_session)
):
    ref = f"ord_{secrets.token_hex(8)}"
    s = get_settings()
    fee = (
        round(body.amount_cents * s.fee_percent)
        if body.method == "mp_link" and s.mp_split_enabled
        else 0
    )

    order = models.PaymentOrder(
        order_ref=ref,
        place_id=body.place_id,
        module=body.module,
        method=body.method,
        product=body.product,
        description=body.description or body.product,
        amount_cents=body.amount_cents,
        fee_cents=fee,
        external_reference=ref,
    )

    if body.method == "external":
        order.status = "awaiting"  # confirmacao manual pelo contratante
        session.add(order)
        await session.commit()
        return _out(order)

    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == body.place_id,
                models.PaymentAccount.status == "active",
            )
        )
    ).scalar_one_or_none()
    if not acct or not acct.access_token_enc:
        raise HTTPException(
            409,
            "place sem conta MP conectada — use method=external ou conecte "
            "via /oauth/connect",
        )

    seller_token = crypto.decrypt(s.fernet_key, acct.access_token_enc)
    try:
        payment = await mp.create_pix_payment(
            seller_access_token=seller_token,
            amount_cents=body.amount_cents,
            description=body.description or body.product,
            external_reference=ref,
            fee_cents=fee,
        )
    except mp.MpError as e:
        fee_rejected = fee > 0 and "application_fee" in e.body
        if not fee_rejected:
            raise HTTPException(502, f"Mercado Pago: {e}") from e
        # Modo degradado (conta sem marketplace): retenta sem split na fonte.
        # A rejeicao 400 nao cria pagamento; idempotency-key distinta evita
        # colisao com a tentativa original no cache de idempotencia do MP.
        log.warning(
            "application_fee rejeitado pelo MP (conta sem marketplace?) — "
            "order %s criada sem split; fee reconciliado a parte",
            ref,
        )
        fee = 0
        order.fee_cents = 0
        try:
            payment = await mp.create_pix_payment(
                seller_access_token=seller_token,
                amount_cents=body.amount_cents,
                description=body.description or body.product,
                external_reference=ref,
                fee_cents=0,
                idempotency_key=f"{ref}-nf",
            )
        except mp.MpError as e2:
            raise HTTPException(502, f"Mercado Pago: {e2}") from e2

    order.mp_payment_id = str(payment.get("id"))
    poi = (payment.get("point_of_interaction") or {}).get("transaction_data") or {}
    order.pix_qr_code = poi.get("qr_code")
    order.pix_qr_base64 = poi.get("qr_code_base64")
    order.status = "awaiting"
    session.add(order)
    await session.commit()
    return _out(order)


@router.get("")
async def list_orders(
    place_id: str = Query(min_length=1, max_length=64),
    module: str | None = Query(default=None),
    status: str | None = Query(default=None),
    method: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    stmt = select(models.PaymentOrder).where(
        models.PaymentOrder.place_id == place_id
    )
    if module:
        stmt = stmt.where(models.PaymentOrder.module == module)
    if status:
        stmt = stmt.where(models.PaymentOrder.status == status)
    if method:
        stmt = stmt.where(models.PaymentOrder.method == method)
    stmt = stmt.order_by(models.PaymentOrder.created_at.desc()).offset(offset).limit(limit)
    rows = (await session.execute(stmt)).scalars().all()
    return {"place_id": place_id, "count": len(rows), "items": [_out(r) for r in rows]}


@router.get("/ledger")
async def ledger(
    place_id: str = Query(min_length=1, max_length=64),
    since: dt.datetime | None = Query(default=None),
    until: dt.datetime | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
):
    """Extrato consolidado p/ Hub e daily_closes (taxa 1% apenas sobre MP paid)."""
    stmt = select(models.PaymentOrder).where(
        models.PaymentOrder.place_id == place_id
    )
    if since:
        stmt = stmt.where(models.PaymentOrder.created_at >= since)
    if until:
        stmt = stmt.where(models.PaymentOrder.created_at <= until)
    rows = (await session.execute(stmt)).scalars().all()

    mp_gross = 0
    external_gross = 0
    fee_total = 0
    paid_count = 0
    ext_count = 0
    refunded_count = 0
    by_module: dict[str, dict[str, int]] = {}

    for o in rows:
        bucket = by_module.setdefault(
            o.module, {"count": 0, "gross_cents": 0, "fee_cents": 0}
        )
        if o.status == "paid":
            paid_count += 1
            mp_gross += o.amount_cents
            fee_total += o.fee_cents
            bucket["count"] += 1
            bucket["gross_cents"] += o.amount_cents
            bucket["fee_cents"] += o.fee_cents
        elif o.status == "external_confirmed":
            ext_count += 1
            external_gross += o.amount_cents
            bucket["count"] += 1
            bucket["gross_cents"] += o.amount_cents
        elif o.status == "refunded":
            refunded_count += 1

    return {
        "place_id": place_id,
        "total_orders": len(rows),
        "paid_count": paid_count,
        "external_confirmed_count": ext_count,
        "refunded_count": refunded_count,
        "mp_gross_cents": mp_gross,
        "external_gross_cents": external_gross,
        "total_gross_cents": mp_gross + external_gross,
        "fee_cents_total": fee_total,
        "by_module": by_module,
    }


@router.get("/{order_ref}")
async def get_order(order_ref: str, session: AsyncSession = Depends(get_session)):
    o = (
        await session.execute(
            select(models.PaymentOrder).where(
                models.PaymentOrder.order_ref == order_ref
            )
        )
    ).scalar_one_or_none()
    if not o:
        raise HTTPException(404, "order nao encontrada")
    return _out(o)


class ConfirmIn(BaseModel):
    confirmed_by: str = Field(default="", max_length=64)


@router.post("/{order_ref}/confirm-external")
async def confirm_external(
    order_ref: str,
    body: ConfirmIn,
    session: AsyncSession = Depends(get_session),
):
    """Confirmação manual do caminho external — o ato humano do contratante."""
    o = (
        await session.execute(
            select(models.PaymentOrder).where(
                models.PaymentOrder.order_ref == order_ref
            )
        )
    ).scalar_one_or_none()
    if not o:
        raise HTTPException(404, "order nao encontrada")
    if o.method != "external":
        raise HTTPException(409, "order nao e do metodo external")
    if o.status not in {"awaiting"}:
        raise HTTPException(409, f"order ja {o.status}")
    o.status = "external_confirmed"
    await session.commit()
    return _out(o)


@router.post("/{order_ref}/cancel")
async def cancel_order(
    order_ref: str,
    session: AsyncSession = Depends(get_session),
):
    o = (
        await session.execute(
            select(models.PaymentOrder).where(
                models.PaymentOrder.order_ref == order_ref
            )
        )
    ).scalar_one_or_none()
    if not o:
        raise HTTPException(404, "order nao encontrada")
    if o.status != "awaiting":
        raise HTTPException(409, f"order {o.status} nao pode ser cancelada")
    o.status = "cancelled"
    await session.commit()
    return _out(o)
