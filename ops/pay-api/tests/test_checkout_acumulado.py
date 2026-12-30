"""Checkout acumulado TrioVia (#160): prazos 7/15/30, taxa substitui 1%."""
import datetime as dt
import hashlib
import hmac

from app import db, models, mp
from app.config import get_settings


def _sign(data_id, req_id, ts="1700000000"):
    secret = get_settings().mp_webhook_secret
    manifest = f"id:{data_id};request-id:{req_id};ts:{ts};"
    v1 = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return {"x-signature": f"ts={ts},v1={v1}", "x-request-id": req_id}


async def _create(client, monkeypatch, term, amount=10000, pid="111"):
    monkeypatch.setenv("PAYAPI_TRIOVIA_COLLECTOR_TOKEN", "collector-sintetico")
    get_settings.cache_clear()
    captured = {}

    async def fake_create(**kw):
        captured.update(kw)
        return {"id": int(pid), "status": "pending",
                "point_of_interaction": {"transaction_data": {"qr_code": "000201PIX", "qr_code_base64": "iVBORw0KGgo="}}}

    monkeypatch.setattr(mp, "create_pix_payment", fake_create)
    r = await client.post("/orders", json={
        "place_id": "ferv_sem_mp", "module": "ticket",
        "method": "triovia_checkout", "payout_term_days": term,
        "amount_cents": amount})
    assert r.status_code == 201, r.text
    return r.json(), captured


async def test_taxas_por_prazo_substituem_1pct(client, monkeypatch):
    # R$100: 7d=2,5% ->250; 15d=1,75%->175; 30d=1%->100 (nao soma 1% extra)
    for term, fee, pid in [(7, 250, "101"), (15, 175, "102"), (30, 100, "103")]:
        o, captured = await _create(client, monkeypatch, term, pid=pid)
        assert o["platform_fee_cents"] == fee
        assert o["payout_net_cents"] == 10000 - fee
        assert o["fee_cents"] == 0 and captured["fee_cents"] == 0  # sem application_fee
        assert captured["seller_access_token"] == "collector-sintetico"


async def test_prazo_invalido_e_sem_token_fail_closed(client, monkeypatch):
    monkeypatch.setenv("PAYAPI_TRIOVIA_COLLECTOR_TOKEN", "collector-sintetico")
    get_settings.cache_clear()
    r = await client.post("/orders", json={"place_id": "x", "module": "ticket",
        "method": "triovia_checkout", "payout_term_days": 10, "amount_cents": 1000})
    assert r.status_code == 422
    monkeypatch.setenv("PAYAPI_TRIOVIA_COLLECTOR_TOKEN", "")
    get_settings.cache_clear()
    r = await client.post("/orders", json={"place_id": "x", "module": "ticket",
        "method": "triovia_checkout", "payout_term_days": 7, "amount_cents": 1000})
    assert r.status_code == 503


async def test_webhook_paid_agenda_repasse_ledger_e_estorno(client, monkeypatch):
    o, _ = await _create(client, monkeypatch, 15, pid="201")
    status = {"status": "approved"}

    async def fake_get(tok, pid):
        assert tok == "collector-sintetico"
        return status

    monkeypatch.setattr(mp, "get_payment", fake_get)
    w = await client.post("/webhooks/mp?type=payment&data.id=201",
                          headers=_sign("201", "r1"), json={"data": {"id": "201"}})
    assert w.json()["order_status"] == "paid"
    got = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got["payout_status"] == "pending"
    due = dt.datetime.fromisoformat(got["payout_due_at"])
    paid = dt.datetime.fromisoformat(got["paid_at"])
    assert (due - paid).days == 15

    led = (await client.get("/orders/ledger", params={"place_id": "ferv_sem_mp"})).json()
    assert led["payout_by_term"]["15"]["net_cents"] == 9825
    assert led["payout_pending_net_cents"] == 9825
    assert led["payout_due_net_cents"] == 0

    # repasse antes do vencimento recusado
    assert (await client.post(f"/orders/{o['order_ref']}/mark-payout-paid")).status_code == 409

    # estorno cancela repasse e zera ledger
    status["status"] = "refunded"
    w2 = await client.post("/webhooks/mp?type=payment&data.id=201",
                           headers=_sign("201", "r2"), json={"data": {"id": "201"}})
    assert w2.json()["order_status"] == "refunded"
    got2 = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got2["payout_status"] == "cancelled_refund"
    led2 = (await client.get("/orders/ledger", params={"place_id": "ferv_sem_mp"})).json()
    assert led2["payout_pending_net_cents"] == 0
    assert led2["payout_refunded_cents"] == 10000


async def test_repasse_vencido_marca_pago(client, monkeypatch):
    o, _ = await _create(client, monkeypatch, 7, pid="301")
    async with db.SessionLocal() as s:
        from sqlalchemy import select
        row = (await s.execute(select(models.PaymentOrder).where(
            models.PaymentOrder.order_ref == o["order_ref"]))).scalar_one()
        row.status = "paid"
        row.payout_status = "pending"
        row.paid_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=8)
        row.payout_due_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=1)
        await s.commit()
    led = (await client.get("/orders/ledger", params={"place_id": "ferv_sem_mp"})).json()
    assert led["payout_due_net_cents"] == 9750
    r = await client.post(f"/orders/{o['order_ref']}/mark-payout-paid")
    assert r.status_code == 200 and r.json()["payout_status"] == "paid_out"
    assert (await client.post(f"/orders/{o['order_ref']}/mark-payout-paid")).status_code == 409


async def test_webhook_fora_de_ordem_nao_regride_nem_ressuscita(client, monkeypatch):
    """#160: paid -> pending tardio e refunded -> approved tardio sao ignorados."""
    o, _ = await _create(client, monkeypatch, 7, pid="401")
    status = {"status": "approved"}

    async def fake_get(tok, pid):
        return status

    monkeypatch.setattr(mp, "get_payment", fake_get)

    async def hook(req):
        return await client.post(
            "/webhooks/mp?type=payment&data.id=401",
            headers=_sign("401", req), json={"data": {"id": "401"}})

    assert (await hook("w1")).json()["order_status"] == "paid"
    # Notificacao antiga (pending) entregue depois do approved: nao regride.
    status["status"] = "pending"
    w = await hook("w2")
    assert w.json() == {"status": "ignored_transition", "order_status": "paid"}
    got = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got["status"] == "paid" and got["payout_status"] == "pending"

    # Estorno cancela o repasse; approved tardio nao ressuscita a order.
    status["status"] = "refunded"
    assert (await hook("w3")).json()["order_status"] == "refunded"
    status["status"] = "approved"
    w = await hook("w4")
    assert w.json() == {"status": "ignored_transition", "order_status": "refunded"}
    got = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got["status"] == "refunded"
    assert got["payout_status"] == "cancelled_refund"
    # E o repasse cancelado nao pode ser marcado pago.
    r = await client.post(f"/orders/{o['order_ref']}/mark-payout-paid")
    assert r.status_code == 409


async def test_mark_payout_paid_fail_closed_sem_agendamento(client, monkeypatch):
    """#160: paid legado sem payout_status/due nao vira paid_out."""
    o, _ = await _create(client, monkeypatch, 7, pid="402")
    async with db.SessionLocal() as s:
        from sqlalchemy import select
        row = (await s.execute(select(models.PaymentOrder).where(
            models.PaymentOrder.order_ref == o["order_ref"]))).scalar_one()
        row.status = "paid"
        row.payout_status = ""
        row.paid_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=30)
        row.payout_due_at = None
        await s.commit()
    r = await client.post(f"/orders/{o['order_ref']}/mark-payout-paid")
    assert r.status_code == 409
    got = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got["payout_status"] == "" and got["payout_paid_at"] is None
