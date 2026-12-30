"""Orders de pagamento (PAY-3/PAY-9) — PIX com application_fee + modo external + ledger.

Itens por categoria de ingresso (PAY-9): o servidor calcula o total a partir
dos itens e congela o preco unitario no pedido. Pagamento nunca condiciona a
entrada (Dec. 099/2026 art. 11 §2) — este servico so registra cobrancas.
"""
import datetime as dt
import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp, settlement
from ..config import get_settings
from ..db import get_session
from ..settlement import PAYOUT_TERM_BPS, platform_fee_cents
from ..settlement import aware as _aware

router = APIRouter(prefix="/orders", tags=["orders"])
log = logging.getLogger("payapi.orders")

ALLOWED_MODULES = {"cardapio", "diaria", "ticket", "generico"}
ALLOWED_METHODS = {"mp_link", "external", "triovia_checkout"}
TICKET_CATEGORIES = ("inteira", "meia", "isento", "pacote")
MAX_ITEMS = 20


class OrderItemIn(BaseModel):
    """Item por categoria de ingresso (PAY-9). Preco por pessoa em centavos."""

    product: str = Field(min_length=1, max_length=80)
    category: str = Field(
        default="inteira", pattern="^(inteira|meia|isento|pacote)$"
    )
    unit_cents: int = Field(ge=0, le=10_000_000)
    qty: int = Field(ge=1, le=500)

    @model_validator(mode="after")
    def _isento_sem_valor(self) -> "OrderItemIn":
        if self.category == "isento" and self.unit_cents != 0:
            raise ValueError("item isento deve ter unit_cents = 0")
        return self


class OrderIn(BaseModel):
    """Pedido de cobranca.

    Dois formatos aceitos:
    - antigo (APKs ja instalados): `amount_cents` + `product`;
    - por categoria (PAY-9): `items` — o servidor calcula `amount_cents`
      a partir dos itens e ignora o total enviado pelo cliente.
    """

    place_id: str = Field(min_length=1, max_length=64)
    module: str = Field(pattern="^(cardapio|diaria|ticket|generico)$")
    method: str = Field(pattern="^(mp_link|external|triovia_checkout)$", default="mp_link")
    payout_term_days: int | None = Field(default=None)
    description: str = Field(default="", max_length=160)
    amount_cents: int | None = Field(default=None, gt=0)
    product: str = Field(default="entrada", max_length=80)
    items: list[OrderItemIn] | None = Field(default=None, max_length=MAX_ITEMS)

    @model_validator(mode="after")
    def _items_ou_valor(self) -> "OrderIn":
        if self.items is None and self.amount_cents is None:
            raise ValueError("informe items ou amount_cents")
        if self.items is not None and not self.items:
            raise ValueError("items vazio")
        if self.method == "triovia_checkout":
            if self.payout_term_days not in PAYOUT_TERM_BPS:
                raise ValueError("triovia_checkout exige payout_term_days 7, 15 ou 30")
        elif self.payout_term_days is not None:
            raise ValueError("payout_term_days so para triovia_checkout")
        return self


def _safe_label(text: str) -> str:
    """Produto entra no payload TLP1 (`:` separa campos, `|` a assinatura)."""
    return text.replace(":", "-").replace("|", "/").strip()


def summarize_items(items: list[OrderItemIn], limit: int = 80) -> str:
    """Resumo legivel e seguro para o payload do ticket: `2x Inteira + 1x Meia`."""
    text = " + ".join(f"{i.qty}x {_safe_label(i.product)}" for i in items)
    return text if len(text) <= limit else text[: limit - 3] + "..."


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
        "platform_fee_bps": o.platform_fee_bps or 0,
        "platform_fee_cents": o.platform_fee_cents or 0,
        # Pedidos antigos (so amount_cents) devolvem lista vazia.
        "items": [
            {
                "product": it.product,
                "category": it.category,
                "unit_cents": it.unit_cents,
                "qty": it.qty,
                "subtotal_cents": it.subtotal_cents,
            }
            for it in o.items
        ],
        "status": o.status,
        "mp_payment_id": o.mp_payment_id,
        "pix_qr_code": o.pix_qr_code,
        "pix_qr_base64": o.pix_qr_base64,
        "external_reference": o.external_reference,
        "payout_term_days": o.payout_term_days or 0,
        "payout_status": o.payout_status or "",
        "payout_net_cents": (o.amount_cents - (o.platform_fee_cents or 0)) if o.method == "triovia_checkout" else None,
        "paid_at": o.paid_at.isoformat() if o.paid_at else None,
        "payout_due_at": o.payout_due_at.isoformat() if o.payout_due_at else None,
        "payout_paid_at": o.payout_paid_at.isoformat() if o.payout_paid_at else None,
        "created_at": o.created_at.isoformat() if o.created_at else None,
        "updated_at": o.updated_at.isoformat() if o.updated_at else None,
    }


@router.post("", status_code=201)
async def create_order(
    body: OrderIn, session: AsyncSession = Depends(get_session)
):
    ref = f"ord_{secrets.token_hex(8)}"
    s = get_settings()

    items: list[models.PaymentOrderItem] = []
    product = body.product
    description = body.description
    if body.items is not None:
        # Total calculado no servidor a partir dos itens; preco congelado.
        amount = sum(i.unit_cents * i.qty for i in body.items)
        if amount <= 0:
            raise HTTPException(
                422,
                "itens sem valor (so isentos/gratuitos) — nenhum pedido e "
                "criado; a entrada ja esta registrada",
            )
        if body.amount_cents is not None and body.amount_cents != amount:
            log.warning(
                "order %s: amount_cents do cliente (%s) difere dos itens (%s) "
                "— vale o calculo do servidor",
                ref,
                body.amount_cents,
                amount,
            )
        items = [
            models.PaymentOrderItem(
                product=i.product,
                category=i.category,
                unit_cents=i.unit_cents,
                qty=i.qty,
                subtotal_cents=i.unit_cents * i.qty,
            )
            for i in body.items
        ]
        product = summarize_items(body.items)
        description = description or summarize_items(body.items, limit=160)
    else:
        amount = body.amount_cents or 0

    # Taxa da plataforma (PAYAPI_PLATFORM_FEE_BPS, 100 = 1%) so para quem usa
    # o checkout do app (mp_link), alem da taxa do proprio Mercado Pago.
    # `external` = dinheiro/PIX manual/maquininha do operador: taxa zero.
    if body.method == "triovia_checkout":
        bps = PAYOUT_TERM_BPS[body.payout_term_days]
    elif body.method == "mp_link":
        bps = s.platform_fee_bps
    else:
        bps = 0
    platform_fee = platform_fee_cents(amount, bps)
    # Split na fonte so mp_link; checkout acumulado cobra na conta TrioVia
    # (sem application_fee) e repassa liquido no prazo.
    fee = platform_fee if (s.mp_split_enabled and body.method == "mp_link") else 0

    order = models.PaymentOrder(
        order_ref=ref,
        place_id=body.place_id,
        module=body.module,
        method=body.method,
        product=product,
        description=description or product,
        amount_cents=amount,
        fee_cents=fee,
        platform_fee_bps=bps,
        platform_fee_cents=platform_fee,
        payout_term_days=body.payout_term_days or 0,
        external_reference=ref,
        items=items,
    )

    if body.method == "external":
        order.status = "awaiting"  # confirmacao manual pelo contratante
        session.add(order)
        await session.commit()
        return _out(order)

    if body.method == "triovia_checkout":
        if not s.triovia_collector_token.strip():
            raise HTTPException(503, "checkout acumulado TrioVia nao configurado (PAYAPI_TRIOVIA_COLLECTOR_TOKEN)")
        seller_token = s.triovia_collector_token.strip()
    else:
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
                "place sem conta MP conectada — use method=triovia_checkout, "
                "external ou conecte via /oauth/connect",
            )
        seller_token = crypto.decrypt(s.fernet_key, acct.access_token_enc)
    try:
        payment = await mp.create_pix_payment(
            seller_access_token=seller_token,
            amount_cents=amount,
            description=order.description,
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
        # A taxa da plataforma segue registrada em platform_fee_cents.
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
                amount_cents=amount,
                description=order.description,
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
    platform_fee_total = 0
    platform_fee_pending = 0
    paid_count = 0
    ext_count = 0
    refunded_count = 0
    by_module: dict[str, dict[str, int]] = {}
    by_category: dict[str, dict[str, int]] = {}

    for o in rows:
        bucket = by_module.setdefault(
            o.module, {"count": 0, "gross_cents": 0, "fee_cents": 0}
        )
        if o.status == "paid":
            paid_count += 1
            mp_gross += o.amount_cents
            fee_total += o.fee_cents
            platform_fee_total += o.platform_fee_cents or 0
            if o.method == "mp_link":
                platform_fee_pending += max((o.platform_fee_cents or 0) - o.fee_cents, 0)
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
        if o.status in ("paid", "external_confirmed"):
            for it in o.items:
                cat = by_category.setdefault(
                    it.category, {"qty": 0, "gross_cents": 0}
                )
                cat["qty"] += it.qty
                cat["gross_cents"] += it.subtotal_cents

    now = dt.datetime.now(dt.UTC)
    payout_by_term: dict[str, dict[str, int]] = {}
    payout_pending_net = payout_due_net = payout_paid_out_net = payout_refunded = 0
    for o in rows:
        if o.method != "triovia_checkout":
            continue
        net = o.amount_cents - (o.platform_fee_cents or 0)
        b = payout_by_term.setdefault(str(o.payout_term_days), {"count":0,"gross_cents":0,"fee_cents":0,"net_cents":0,"pending_net_cents":0,"due_net_cents":0,"paid_out_net_cents":0})
        if o.status == "refunded":
            payout_refunded += o.amount_cents
            continue
        if o.status != "paid":
            continue
        b["count"] += 1; b["gross_cents"] += o.amount_cents
        b["fee_cents"] += o.platform_fee_cents or 0; b["net_cents"] += net
        if o.payout_status == "paid_out":
            b["paid_out_net_cents"] += net; payout_paid_out_net += net
        elif o.payout_due_at and _aware(o.payout_due_at) <= now:
            b["due_net_cents"] += net; payout_due_net += net
        else:
            b["pending_net_cents"] += net; payout_pending_net += net
    return {
        "payout_by_term": payout_by_term,
        "payout_pending_net_cents": payout_pending_net,
        "payout_due_net_cents": payout_due_net,
        "payout_paid_out_net_cents": payout_paid_out_net,
        "payout_refunded_cents": payout_refunded,
        "place_id": place_id,
        "total_orders": len(rows),
        "paid_count": paid_count,
        "external_confirmed_count": ext_count,
        "refunded_count": refunded_count,
        "mp_gross_cents": mp_gross,
        "external_gross_cents": external_gross,
        "total_gross_cents": mp_gross + external_gross,
        "fee_cents_total": fee_total,
        # Taxa da plataforma devida, com ou sem split na fonte. A reconciliar
        # so existe em mp_link sem split: no checkout acumulado a taxa ja sai
        # do repasse e nao pode ser cobrada de novo.
        "platform_fee_cents_total": platform_fee_total,
        "platform_fee_pending_cents": platform_fee_pending,
        "by_module": by_module,
        "by_category": by_category,
    }


@router.get("/statement")
async def statement(
    place_id: str = Query(min_length=1, max_length=64),
    since: dt.datetime | None = Query(default=None),
    until: dt.datetime | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    session: AsyncSession = Depends(get_session),
):
    """Extrato transparente do atrativo: bruto -> tarifas -> liquido -> repasse.

    `totals` cobre o periodo inteiro mesmo quando `lines` e truncada;
    `open_payouts` ignora o periodo e olha todo o historico.
    """
    P = models.PaymentOrder
    base = select(P).where(P.place_id == place_id)
    stmt = base.where(P.status.in_((*settlement.SETTLED, "refunded")))
    if since:
        stmt = stmt.where(P.created_at >= since)
    if until:
        stmt = stmt.where(P.created_at <= until)
    now = dt.datetime.now(dt.UTC)
    rows = (await session.execute(stmt.order_by(P.created_at.desc(), P.id.desc()))).scalars()
    lines = [settlement.order_line(o, now) for o in rows]
    open_rows = (
        await session.execute(
            base.where(
                P.method == "triovia_checkout",
                P.payout_status.in_(("pending", "refund_after_payout")),
            )
        )
    ).scalars()
    return {
        "place_id": place_id,
        "rules": {
            "external_bps": 0,
            "mp_link_bps": get_settings().platform_fee_bps,
            "payout_term_bps": {str(k): v for k, v in PAYOUT_TERM_BPS.items()},
            "fee_base": "gross",
            "payout_starts_at": "payment_confirmed",
            "payout_days": "calendar",
        },
        "totals": settlement.totals(lines),
        "open_payouts": settlement.open_payouts(
            [settlement.order_line(o, now) for o in open_rows]
        ),
        "lines": lines[:limit],
        "truncated": len(lines) > limit,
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


@router.post("/{order_ref}/mark-payout-paid")
async def mark_payout_paid(order_ref: str, session: AsyncSession = Depends(get_session)):
    """Registra repasse feito (transferencia externa/manual; nao move dinheiro)."""
    o = (await session.execute(select(models.PaymentOrder).where(models.PaymentOrder.order_ref == order_ref))).scalar_one_or_none()
    if not o:
        raise HTTPException(404, "order nao encontrada")
    if o.method != "triovia_checkout" or o.status != "paid":
        raise HTTPException(409, "repasse so para triovia_checkout pago")
    if o.payout_status == "paid_out":
        raise HTTPException(409, "repasse ja registrado")
    # Fail-closed (#160): so repassa quem esta `pending` com vencimento
    # agendado. Linha legada sem payout_due_at ou com repasse cancelado por
    # estorno (cancelled_refund/refund_after_payout) nunca vira paid_out.
    if o.payout_status != "pending" or o.payout_due_at is None:
        raise HTTPException(
            409, f"repasse nao esta pendente agendado ({o.payout_status or 'sem status'})"
        )
    now = dt.datetime.now(dt.UTC)
    if _aware(o.payout_due_at) > now:
        raise HTTPException(409, f"repasse vence em {o.payout_due_at.isoformat()}")
    o.payout_status = "paid_out"
    o.payout_paid_at = now
    await session.commit()
    return _out(o)
