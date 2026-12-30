"""Extrato transparente por cobranca (#160).

Decompoe cada pedido em bruto, tarifa do Mercado Pago, taxa TrioVia e liquido
do atrativo, dizendo quem paga cada parcela. So descreve o que o pay-api ja
faz; base de calculo, NF e chargeback seguem [CONFIRMAR contador]
(docs/payments/PLANO-PAGAMENTOS-SPLIT.md §7).

Regra de honestidade: valor desconhecido e None, nunca zero.
"""
import datetime as dt
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from . import models

# Checkout acumulado TrioVia (#160, decisao Rafael 2026-12-20): taxa por prazo
# de repasse SUBSTITUI o 1% liquido (nao soma). bps: 7d=2,5% 15d=1,75% 30d=1%.
PAYOUT_TERM_BPS = {7: 250, 15: 175, 30: 100}

SETTLED = ("paid", "external_confirmed")


def platform_fee_cents(amount_cents: int, bps: int) -> int:
    """Taxa da plataforma em centavos — aritmetica inteira, half-up."""
    return (amount_cents * bps + 5_000) // 10_000


def aware(d: dt.datetime | None) -> dt.datetime | None:
    return d.replace(tzinfo=dt.UTC) if d is not None and d.tzinfo is None else d


def mp_fee_from_payment(payment: dict) -> int | None:
    """Tarifa do proprio Mercado Pago, em centavos, lida de `fee_details`.

    Ignora `application_fee` (e a taxa TrioVia, ja registrada no pedido).
    Sem linha de tarifa na resposta devolve None: nao presume tarifa zero.
    """
    total: Decimal | None = None
    for d in payment.get("fee_details") or []:
        if not isinstance(d, dict) or d.get("type") != "mercadopago_fee":
            continue
        try:
            value = Decimal(str(d.get("amount")))
        except InvalidOperation:
            return None
        if not value.is_finite() or value < 0:
            return None
        total = (total or Decimal(0)) + value
    if total is None:
        return None
    return int((total * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def order_line(o: models.PaymentOrder, now: dt.datetime) -> dict:
    """Linha do extrato de um pedido liquidado ou estornado."""
    platform_fee = o.platform_fee_cents or 0
    mp_fee: int | None
    if o.method == "external":
        mp_fee, mp_fee_payer = 0, None
    elif o.method == "triovia_checkout":
        # Cobranca na conta coletora: a tarifa sai da TrioVia, nao do repasse.
        mp_fee, mp_fee_payer = o.mp_fee_cents, "triovia"
    else:
        mp_fee, mp_fee_payer = o.mp_fee_cents, "atrativo"

    refunded = o.status == "refunded"
    mp_fee_place = mp_fee if mp_fee_payer == "atrativo" else 0
    if refunded:
        net: int | None = 0
        platform_fee = 0
        to_reconcile = 0
    else:
        net = None if mp_fee_place is None else o.amount_cents - platform_fee - mp_fee_place
        to_reconcile = max(platform_fee - o.fee_cents, 0) if o.method == "mp_link" else 0

    due = aware(o.payout_due_at)
    payout = None
    if o.method == "triovia_checkout":
        if refunded:
            state = "to_return" if o.payout_status == "refund_after_payout" else "cancelled"
        elif o.payout_status == "paid_out":
            state = "paid_out"
        else:
            state = "overdue" if due and due <= now else "scheduled"
        paid_out_at = aware(o.payout_paid_at)
        payout = {
            "state": state,
            "term_days": o.payout_term_days or 0,
            "due_at": due.isoformat() if due else None,
            "paid_at": paid_out_at.isoformat() if paid_out_at else None,
            # Liquido ja transferido que o atrativo teria a devolver.
            "to_return_cents": (
                o.amount_cents - (o.platform_fee_cents or 0) if state == "to_return" else 0
            ),
        }

    created = aware(o.created_at)
    return {
        "order_ref": o.order_ref,
        "created_at": created.isoformat() if created else None,
        "method": o.method,
        "status": o.status,
        "gross_cents": o.amount_cents,
        "mp_fee_cents": mp_fee,
        "mp_fee_payer": mp_fee_payer,
        "platform_fee_bps": o.platform_fee_bps or 0,
        "platform_fee_cents": platform_fee,
        "platform_fee_to_reconcile_cents": to_reconcile,
        "net_cents": net,
        "payout": payout,
    }


def totals(lines: list[dict]) -> dict:
    settled = [x for x in lines if x["status"] in SETTLED]
    unknown = [x for x in settled if x["net_cents"] is None]
    return {
        "count": len(settled),
        "gross_cents": sum(x["gross_cents"] for x in settled),
        "platform_fee_cents": sum(x["platform_fee_cents"] for x in settled),
        "platform_fee_to_reconcile_cents": sum(
            x["platform_fee_to_reconcile_cents"] for x in settled
        ),
        # So a tarifa que sai do bolso do atrativo.
        "mp_fee_place_cents": sum(
            x["mp_fee_cents"] or 0 for x in settled if x["mp_fee_payer"] == "atrativo"
        ),
        "net_cents": sum(x["net_cents"] or 0 for x in settled),
        # Cobrancas fora de net_cents porque o MP nao informou a tarifa.
        "net_unknown_count": len(unknown),
        "net_unknown_gross_cents": sum(x["gross_cents"] for x in unknown),
        "refunded_count": sum(1 for x in lines if x["status"] == "refunded"),
        "refunded_gross_cents": sum(
            x["gross_cents"] for x in lines if x["status"] == "refunded"
        ),
    }


def open_payouts(lines: list[dict]) -> dict:
    """Saldo de repasses em aberto. Recebe TODO o historico, nao so o periodo:
    repasse vencido nao pode sumir porque o mes virou."""
    out: dict = {
        "overdue_count": 0, "overdue_net_cents": 0, "oldest_due_at": None,
        "scheduled_count": 0, "scheduled_net_cents": 0, "next_due_at": None,
        "to_return_cents": 0,
    }
    for x in lines:
        p = x["payout"]
        if not p:
            continue
        out["to_return_cents"] += p["to_return_cents"]
        if p["state"] not in ("overdue", "scheduled"):
            continue
        out[f"{p['state']}_count"] += 1
        out[f"{p['state']}_net_cents"] += x["net_cents"]
        key = "oldest_due_at" if p["state"] == "overdue" else "next_due_at"
        if p["due_at"] and (out[key] is None or p["due_at"] < out[key]):
            out[key] = p["due_at"]
    return out
