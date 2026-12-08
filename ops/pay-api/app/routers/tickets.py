"""Tickets TLP1 (PAY-4) — emissão vinculada a order paga + verificação."""
import datetime as dt

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, tickets as tlib
from ..config import get_settings
from ..db import get_session

router = APIRouter(prefix="/tickets", tags=["tickets"])


async def _place_keys(place_id: str, session: AsyncSession):
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == place_id
            )
        )
    ).scalar_one_or_none()
    if not acct or not acct.ticket_priv_enc or not acct.ticket_pub:
        return None, None
    s = get_settings()
    return crypto.decrypt(s.fernet_key, acct.ticket_priv_enc), acct.ticket_pub


class IssueIn(BaseModel):
    place_id: str
    order_ref: str | None = None  # se informado, exige order paga
    product: str = Field(default="entrada", max_length=80)
    valid_hours: int | None = None


@router.post("/issue", status_code=201)
async def issue_ticket(body: IssueIn, session: AsyncSession = Depends(get_session)):
    priv, _pub = await _place_keys(body.place_id, session)
    if not priv:
        raise HTTPException(409, "place sem chave de ticket — conecte via /oauth/connect")

    order = None
    if body.order_ref:
        order = (
            await session.execute(
                select(models.PaymentOrder).where(
                    models.PaymentOrder.order_ref == body.order_ref
                )
            )
        ).scalar_one_or_none()
        if not order:
            raise HTTPException(404, "order nao encontrada")
        if order.status not in {"paid", "external_confirmed"}:
            raise HTTPException(409, f"order {order.status} — ticket so apos pago")

    t = tlib.issue(body.place_id, body.product, priv, body.valid_hours)
    row = models.Ticket(
        ticket_id=t["ticket_id"],
        place_id=body.place_id,
        order_id=order.id if order else None,
        product=body.product,
        payload=t["payload"],
        signature=t["signature"],
        valid_until=t["valid_until"],
    )
    session.add(row)
    await session.commit()
    return {
        "ticket_id": t["ticket_id"],
        "payload": t["payload"],
        "signature": t["signature"],
        "valid_until": t["valid_until"].isoformat(),
        "pubkey": _pub,
    }


class VerifyIn(BaseModel):
    payload: str
    signature: str
    device_id: str = Field(default="", max_length=64)
    mark_used: bool = False


@router.post("/verify")
async def verify_ticket(body: VerifyIn, session: AsyncSession = Depends(get_session)):
    parsed = tlib.parse_payload(body.payload)
    if not parsed:
        return {"valid": False, "reason": "not_jlpay1"}

    _priv, pub = await _place_keys(parsed["place_id"], session)
    if not pub:
        return {"valid": False, "reason": "unknown_place"}

    ok, reason = tlib.verify(body.payload, body.signature, pub)
    if not ok:
        return {"valid": False, "reason": reason}

    row = (
        await session.execute(
            select(models.Ticket).where(
                models.Ticket.ticket_id == parsed["ticket_id"]
            )
        )
    ).scalar_one_or_none()
    if row:
        if row.used_at:
            return {"valid": False, "reason": "already_used"}
        # Ticket de order paga que virou refunded nao pode ser usado
        if row.order_id:
            order = await session.get(models.PaymentOrder, row.order_id)
            if order and order.status == "refunded":
                return {"valid": False, "reason": "order_refunded"}
        if body.mark_used:
            row.used_at = dt.datetime.now(dt.UTC)
            row.used_by_device = body.device_id or None
            await session.commit()

    return {"valid": True, "ticket_id": parsed["ticket_id"], "product": parsed["product"]}
