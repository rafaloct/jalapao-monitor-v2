"""Tickets TLP1 (PAY-4) — emissão vinculada a order paga + verificação.

Nao-exclusividade (spec §1.1): qualquer place pode provisionar par Ed25519
e emitir tickets comerciais TLP1 sem conectar Mercado Pago (modo external).
"""
import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, tickets as tlib
from ..config import get_settings
from ..db import get_session

from ..auth import require_device_key

router = APIRouter(prefix="/tickets", tags=["tickets"])


async def _get_place_keys(place_id: str, session: AsyncSession):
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


async def _ensure_place_keys(place_id: str, session: AsyncSession) -> tuple[str, str]:
    """Garante par Ed25519 p/ o place sem exigir OAuth MP (nao-exclusivo)."""
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == place_id
            )
        )
    ).scalar_one_or_none()
    s = get_settings()
    if acct and acct.ticket_priv_enc and acct.ticket_pub:
        return crypto.decrypt(s.fernet_key, acct.ticket_priv_enc), acct.ticket_pub

    priv, pub = crypto.generate_place_keypair()
    if not acct:
        acct = models.PaymentAccount(place_id=place_id, status="keys_only")
    acct.ticket_priv_enc = crypto.encrypt(s.fernet_key, priv)
    acct.ticket_pub = pub
    session.add(acct)
    await session.flush()
    return priv, pub


@router.post("/places/{place_id}/keys", dependencies=[Depends(require_device_key)])
async def ensure_keys(place_id: str, session: AsyncSession = Depends(get_session)):
    """Provisiona (idempotente) par Ed25519 para sincronizar places.ticket_pubkey."""
    _priv, pub = await _ensure_place_keys(place_id, session)
    await session.commit()
    return {"place_id": place_id, "ticket_pub": pub}


@router.get("/places/{place_id}/pubkey")
async def get_pubkey(place_id: str, session: AsyncSession = Depends(get_session)):
    _priv, pub = await _get_place_keys(place_id, session)
    if not pub:
        raise HTTPException(404, "place sem chave publica de ticket")
    return {"place_id": place_id, "ticket_pub": pub}


def _ticket_out(row: models.Ticket, pub: str) -> dict:
    return {
        "ticket_id": row.ticket_id,
        "place_id": row.place_id,
        "product": row.product,
        "payload": row.payload,
        "signature": row.signature,
        "qr_text": tlib.format_qr_text(row.payload, row.signature),
        "valid_until": row.valid_until.isoformat(),
        "used_at": row.used_at.isoformat() if row.used_at else None,
        "used_by_device": row.used_by_device,
        "pubkey": pub,
        "disclaimer": tlib.COMMERCIAL_DISCLAIMER,
    }


class IssueIn(BaseModel):
    place_id: str = Field(min_length=1, max_length=64)
    order_ref: str | None = None  # se informado, exige order paga/external_confirmed
    product: str = Field(default="entrada", max_length=80)
    valid_hours: int | None = Field(default=None, ge=1, le=720)


@router.post("/issue", status_code=201, dependencies=[Depends(require_device_key)])
async def issue_ticket(body: IssueIn, session: AsyncSession = Depends(get_session)):
    priv, pub = await _ensure_place_keys(body.place_id, session)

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
        if order.place_id != body.place_id:
            raise HTTPException(409, "order pertence a outro place")
        if order.status not in {"paid", "external_confirmed"}:
            raise HTTPException(409, f"order {order.status} — ticket so apos pago")

        existing = (
            await session.execute(
                select(models.Ticket).where(models.Ticket.order_id == order.id)
            )
        ).scalar_one_or_none()
        if existing:
            return _ticket_out(existing, pub)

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
    return _ticket_out(row, pub)


@router.get("", dependencies=[Depends(require_device_key)])
async def list_tickets(
    place_id: str = Query(min_length=1, max_length=64),
    order_ref: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
):
    _priv, pub = await _get_place_keys(place_id, session)
    stmt = select(models.Ticket).where(models.Ticket.place_id == place_id)
    if order_ref:
        order = (
            await session.execute(
                select(models.PaymentOrder).where(
                    models.PaymentOrder.order_ref == order_ref
                )
            )
        ).scalar_one_or_none()
        if not order:
            return {"place_id": place_id, "count": 0, "items": []}
        stmt = stmt.where(models.Ticket.order_id == order.id)
    rows = (
        await session.execute(
            stmt.order_by(models.Ticket.issued_at.desc()).limit(limit)
        )
    ).scalars().all()
    return {
        "place_id": place_id,
        "count": len(rows),
        "items": [_ticket_out(r, pub or "") for r in rows],
    }


class VerifyIn(BaseModel):
    payload: str = ""
    signature: str = ""
    qr_text: str | None = None
    device_id: str = Field(default="", max_length=64)
    mark_used: bool = False


@router.post("/verify", dependencies=[Depends(require_device_key)])
async def verify_ticket(body: VerifyIn, session: AsyncSession = Depends(get_session)):
    payload, signature = body.payload, body.signature
    if body.qr_text and not payload:
        parsed_qr = tlib.parse_qr_text(body.qr_text)
        if not parsed_qr:
            return {"valid": False, "reason": "not_jlpay1"}
        payload, signature = parsed_qr

    parsed = tlib.parse_payload(payload)
    if not parsed:
        return {"valid": False, "reason": "not_jlpay1"}

    _priv, pub = await _get_place_keys(parsed["place_id"], session)
    if not pub:
        return {"valid": False, "reason": "unknown_place"}

    ok, reason = tlib.verify(payload, signature, pub)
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

    return {
        "valid": True,
        "ticket_id": parsed["ticket_id"],
        "place_id": parsed["place_id"],
        "product": parsed["product"],
        "disclaimer": tlib.COMMERCIAL_DISCLAIMER,
    }
