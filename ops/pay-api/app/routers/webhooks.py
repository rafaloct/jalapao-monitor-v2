"""Webhook MP (PAY-3) — valida x-signature, fetch-by-id, idempotente.

Nunca confia só no body: sempre busca o payment via API com o token do
seller antes de transitar o status (spec §6).
"""
import hashlib
import hmac as hmac_mod

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp
from ..config import get_settings
from ..db import get_session

router = APIRouter(tags=["webhooks"])

STATUS_MAP = {
    "approved": "paid",
    "authorized": "awaiting",
    "in_process": "awaiting",
    "pending": "awaiting",
    "rejected": "cancelled",
    "cancelled": "cancelled",
    "refunded": "refunded",
    "charged_back": "refunded",
}


def _valid_signature(request: Request, data_id: str) -> bool:
    """x-signature: ts=<ts>,v1=<hmac-sha256 do manifest> — doc MP webhooks."""
    s = get_settings()
    if not s.mp_webhook_secret:
        return True  # secret ausente (#manual) — valida so via fetch-by-id
    sig = request.headers.get("x-signature", "")
    parts = dict(p.split("=", 1) for p in sig.split(",") if "=" in p)
    ts, v1 = parts.get("ts"), parts.get("v1")
    if not ts or not v1:
        return False
    req_id = request.headers.get("x-request-id", "")
    manifest = f"id:{data_id};request-id:{req_id};ts:{ts};"
    digest = hmac_mod.new(
        s.mp_webhook_secret.encode(), manifest.encode(), hashlib.sha256
    ).hexdigest()
    return hmac_mod.compare_digest(digest, v1)


@router.post("/webhooks/mp")
async def mp_webhook(request: Request, session: AsyncSession = Depends(get_session)):
    data_id = request.query_params.get("data.id", "")
    topic = request.query_params.get("type", request.query_params.get("topic", ""))
    if not data_id:
        try:
            body = await request.json()
            data_id = str((body.get("data") or {}).get("id", ""))
            topic = topic or body.get("type", "")
        except Exception:
            pass
    if not data_id:
        return {"status": "ignored", "reason": "no_data_id"}

    if not _valid_signature(request, data_id):
        return {"status": "rejected", "reason": "bad_signature"}

    # Idempotência do evento
    exists = (
        await session.execute(
            select(models.PaymentEvent).where(
                models.PaymentEvent.topic == topic,
                models.PaymentEvent.mp_id == data_id,
            )
        )
    ).scalar_one_or_none()
    if exists:
        return {"status": "duplicate"}

    if topic not in {"payment", "order"}:
        session.add(
            models.PaymentEvent(topic=topic or "unknown", mp_id=data_id)
        )
        await session.commit()
        return {"status": "recorded", "topic": topic}

    order = (
        await session.execute(
            select(models.PaymentOrder).where(
                models.PaymentOrder.mp_payment_id == str(data_id)
            )
        )
    ).scalar_one_or_none()
    if not order:
        session.add(models.PaymentEvent(topic=topic, mp_id=data_id))
        await session.commit()
        return {"status": "orphan"}

    # Fonte da verdade: fetch do payment com token do seller
    s = get_settings()
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == order.place_id
            )
        )
    ).scalar_one_or_none()
    if not acct or not acct.access_token_enc:
        session.add(
            models.PaymentEvent(topic=topic, mp_id=data_id, order_id=order.id)
        )
        await session.commit()
        return {"status": "no_seller_token"}

    seller_token = crypto.decrypt(s.fernet_key, acct.access_token_enc)
    try:
        payment = await mp.get_payment(seller_token, str(data_id))
    except mp.MpError:
        return {"status": "fetch_failed"}

    new_status = STATUS_MAP.get(payment.get("status", ""), order.status)
    if new_status != order.status:
        order.status = new_status

    session.add(
        models.PaymentEvent(
            topic=topic,
            mp_id=data_id,
            order_id=order.id,
            raw_hmac_sha256=hashlib.sha256(
                (await request.body()).hex().encode()
            ).hexdigest()[:64],
        )
    )
    await session.commit()
    return {"status": "applied", "order_status": order.status}
