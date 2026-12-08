"""Orders de pagamento (PAY-3) — PIX com application_fee + modo external."""
import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp
from ..config import get_settings
from ..db import get_session

router = APIRouter(prefix="/orders", tags=["orders"])

ALLOWED_MODULES = {"cardapio", "diaria", "ticket", "generico"}
ALLOWED_METHODS = {"mp_link", "external"}


class OrderIn(BaseModel):
    place_id: str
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
        "amount_cents": o.amount_cents,
        "fee_cents": o.fee_cents,
        "status": o.status,
        "mp_payment_id": o.mp_payment_id,
        "pix_qr_code": o.pix_qr_code,
        "pix_qr_base64": o.pix_qr_base64,
        "external_reference": o.external_reference,
    }


@router.post("", status_code=201)
async def create_order(
    body: OrderIn, session: AsyncSession = Depends(get_session)
):
    ref = f"ord_{secrets.token_hex(8)}"
    s = get_settings()
    fee = round(body.amount_cents * s.fee_percent) if body.method == "mp_link" else 0

    order = models.PaymentOrder(
        order_ref=ref,
        place_id=body.place_id,
        module=body.module,
        method=body.method,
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
    if not acct:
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
        raise HTTPException(502, f"Mercado Pago: {e}") from e

    order.mp_payment_id = str(payment.get("id"))
    poi = (payment.get("point_of_interaction") or {}).get("transaction_data") or {}
    order.pix_qr_code = poi.get("qr_code")
    order.pix_qr_base64 = poi.get("qr_code_base64")
    order.status = "awaiting"
    session.add(order)
    await session.commit()
    return _out(order)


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
