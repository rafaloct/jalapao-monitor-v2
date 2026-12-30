"""Webhook MP (PAY-3) — valida x-signature, fetch-by-id, idempotente.

Nunca confia só no body: sempre busca o payment via API com o token do
seller antes de transitar o status (spec §6).
Deduplicação usa (topic, mp_id, event_key) para que entregas repetidas
da mesma notificação sejam ignoradas, mas transições posteriores do mesmo
payment (pending -> approved -> refunded) continuem sendo aplicadas.
"""
import hashlib
import hmac as hmac_mod
import datetime as dt
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp, settlement, tickets as tlib
from ..config import get_settings
from ..db import get_session

router = APIRouter(tags=["webhooks"])
logger = logging.getLogger("jalapao_pay_api.webhooks")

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

# Transicoes monotonicas (#160): webhook fora de ordem nao regride nem
# ressuscita order. `paid` so avanca p/ `refunded`; `refunded` e terminal
# (um `approved` tardio nao pode reabrir repasse ja cancelado por estorno).
# `cancelled` local ainda aceita liquidacao tardia (`paid`/`refunded`): o
# dinheiro que entrou de verdade tem de aparecer no ledger.
ALLOWED_TRANSITIONS = {
    "awaiting": {"paid", "cancelled", "refunded"},
    "paid": {"refunded"},
    "cancelled": {"paid", "refunded"},
    "refunded": set(),
    "external_confirmed": set(),
}


def _valid_signature(request: Request, data_id: str) -> bool:
    """x-signature: ts=<ts>,v1=<hmac-sha256 do manifest> — doc MP webhooks."""
    s = get_settings()
    if not s.mp_webhook_secret.strip():
        # So chega aqui na transicao explicita (handler recusa 503 antes,
        # salvo PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET=true): valida via fetch-by-id.
        return True
    sig = request.headers.get("x-signature", "")
    parts = dict(p.split("=", 1) for p in sig.split(",") if "=" in p)
    ts, v1 = parts.get("ts"), parts.get("v1")
    if not ts or not v1:
        return False
    req_id = request.headers.get("x-request-id", "")
    manifest = f"id:{data_id.lower()};request-id:{req_id};ts:{ts};"
    digest = hmac_mod.new(
        s.mp_webhook_secret.strip().encode(), manifest.encode(), hashlib.sha256
    ).hexdigest()
    return hmac_mod.compare_digest(digest, v1)


@router.post("/webhooks/mp")
async def mp_webhook(request: Request, session: AsyncSession = Depends(get_session)):
    # Fail-closed: sem secret nao da para validar x-signature; recusar 503
    # (MP reentrega) em vez de aceitar webhook nao assinado. Transicao so
    # com PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET=true explicito (default false).
    settings = get_settings()
    if not settings.mp_webhook_secret.strip():
        if not settings.allow_empty_webhook_secret:
            logger.error(
                "PAYAPI_MP_WEBHOOK_SECRET vazia: webhook recusado (fail-closed 503)"
            )
            raise HTTPException(503, "PAYAPI_MP_WEBHOOK_SECRET não configurada")
        logger.warning(
            "PAYAPI_MP_WEBHOOK_SECRET vazia e "
            "PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET=true: webhook sem assinatura "
            "(transição explícita)"
        )
    raw_body = await request.body()
    body_json: dict = {}
    if raw_body:
        try:
            body_json = await request.json()
        except Exception:
            body_json = {}

    data_id = request.query_params.get("data.id", "") or str(
        (body_json.get("data") or {}).get("id", "")
    )
    topic = (
        request.query_params.get("type")
        or request.query_params.get("topic")
        or body_json.get("type", "")
    )
    action = body_json.get("action", "")
    req_id = request.headers.get("x-request-id", "")
    if not data_id:
        return {"status": "ignored", "reason": "no_data_id"}

    if not _valid_signature(request, data_id):
        raise HTTPException(401, "bad_signature")

    # Chave do evento: x-request-id identifica entrega unica; sem ele usa action
    event_key = (req_id or action or "default")[:96]

    exists = (
        await session.execute(
            select(models.PaymentEvent).where(
                models.PaymentEvent.topic == (topic or "unknown"),
                models.PaymentEvent.mp_id == data_id,
                models.PaymentEvent.event_key == event_key,
            )
        )
    ).scalar_one_or_none()
    if exists:
        return {"status": "duplicate"}

    body_sha = hashlib.sha256(raw_body).hexdigest()[:64]

    if topic not in {"payment", "order"}:
        session.add(
            models.PaymentEvent(
                topic=topic or "unknown",
                mp_id=data_id,
                event_key=event_key,
                raw_hmac_sha256=body_sha,
            )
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
        session.add(
            models.PaymentEvent(
                topic=topic,
                mp_id=data_id,
                event_key=event_key,
                raw_hmac_sha256=body_sha,
            )
        )
        await session.commit()
        return {"status": "orphan"}

    # Fonte da verdade: fetch com token do seller ou coletor TrioVia (#160)
    s = get_settings()
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == order.place_id
            )
        )
    ).scalar_one_or_none()
    if order.method == "triovia_checkout":
        if not s.triovia_collector_token.strip():
            session.add(models.PaymentEvent(topic=topic, mp_id=data_id, event_key=event_key, order_id=order.id, raw_hmac_sha256=body_sha))
            await session.commit()
            return {"status": "no_collector_token"}
        seller_token = s.triovia_collector_token.strip()
    elif not acct or not acct.access_token_enc:
        session.add(models.PaymentEvent(topic=topic, mp_id=data_id, event_key=event_key, order_id=order.id, raw_hmac_sha256=body_sha))
        await session.commit()
        return {"status": "no_seller_token"}
    else:
        seller_token = crypto.decrypt(s.fernet_key, acct.access_token_enc)

    try:
        payment = await mp.get_payment(seller_token, str(data_id))
    except mp.MpError:
        return {"status": "fetch_failed"}

    mp_fee = settlement.mp_fee_from_payment(payment)
    if mp_fee is not None:
        order.mp_fee_cents = mp_fee

    new_status = STATUS_MAP.get(payment.get("status", ""), order.status)
    if new_status != order.status and new_status not in ALLOWED_TRANSITIONS.get(
        order.status, set()
    ):
        logger.warning(
            "webhook MP %s: transicao %s -> %s recusada (fora de ordem); "
            "order %s mantida",
            data_id,
            order.status,
            new_status,
            order.order_ref,
        )
        session.add(
            models.PaymentEvent(
                topic=topic,
                mp_id=data_id,
                event_key=event_key,
                order_id=order.id,
                raw_hmac_sha256=body_sha,
            )
        )
        await session.commit()
        return {"status": "ignored_transition", "order_status": order.status}
    if new_status != order.status:
        order.status = new_status
        now = dt.datetime.now(dt.UTC)
        if new_status == "paid" and order.paid_at is None:
            order.paid_at = now
            if order.method == "triovia_checkout":
                order.payout_status = "pending"
                order.payout_due_at = now + dt.timedelta(days=order.payout_term_days or 30)
        if new_status == "refunded" and order.method == "triovia_checkout":
            order.payout_status = "refund_after_payout" if order.payout_status == "paid_out" else "cancelled_refund"

    issued_ticket_id: str | None = None
    if order.status == "paid" and order.module == "ticket" and acct and acct.ticket_priv_enc:
        existing_ticket = (
            await session.execute(
                select(models.Ticket).where(models.Ticket.order_id == order.id)
            )
        ).scalar_one_or_none()
        if not existing_ticket:
            priv = crypto.decrypt(s.fernet_key, acct.ticket_priv_enc)
            t = tlib.issue(order.place_id, order.product or "entrada", priv)
            session.add(
                models.Ticket(
                    ticket_id=t["ticket_id"],
                    place_id=order.place_id,
                    order_id=order.id,
                    product=order.product or "entrada",
                    payload=t["payload"],
                    signature=t["signature"],
                    valid_until=t["valid_until"],
                )
            )
            issued_ticket_id = t["ticket_id"]

    session.add(
        models.PaymentEvent(
            topic=topic,
            mp_id=data_id,
            event_key=event_key,
            order_id=order.id,
            raw_hmac_sha256=body_sha,
        )
    )
    await session.commit()
    res = {"status": "applied", "order_status": order.status}
    if issued_ticket_id:
        res["ticket_id"] = issued_ticket_id
    return res
