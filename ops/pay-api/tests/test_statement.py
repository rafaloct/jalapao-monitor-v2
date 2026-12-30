"""Extrato transparente (#160): external, seller proprio e acumulado."""
import datetime as dt

import pytest
from sqlalchemy import create_engine, inspect, text

from app import custo_total, db, models, mp, settlement
from tests.test_checkout_acumulado import _create, _sign

NOW = dt.datetime.now(dt.UTC)


async def _seed(**kw):
    base = dict(place_id="ferv_a", module="ticket", amount_cents=10000, status="paid")
    async with db.SessionLocal() as s:
        s.add(models.PaymentOrder(**{**base, **kw}))
        await s.commit()


async def _statement(client, **params):
    r = await client.get("/orders/statement", params={"place_id": "ferv_a", **params})
    assert r.status_code == 200, r.text
    return r.json()


async def test_external_nao_paga_taxa_nenhuma(client):
    await _seed(order_ref="e1", method="external", status="external_confirmed")
    st = await _statement(client)
    line = st["lines"][0]
    assert (line["platform_fee_cents"], line["mp_fee_cents"], line["net_cents"]) == (0, 0, 10000)
    assert line["payout"] is None
    assert st["rules"]["external_bps"] == 0


async def test_seller_proprio_com_split_sem_split_e_tarifa_desconhecida(client):
    link = dict(method="mp_link", platform_fee_bps=100, platform_fee_cents=100)
    await _seed(order_ref="s1", fee_cents=100, mp_fee_cents=99, **link)
    await _seed(order_ref="s2", fee_cents=0, mp_fee_cents=99, **link)
    await _seed(order_ref="s3", fee_cents=100, mp_fee_cents=None, **link)
    st = await _statement(client)
    by = {x["order_ref"]: x for x in st["lines"]}
    assert by["s1"]["net_cents"] == 9801 and by["s1"]["mp_fee_payer"] == "atrativo"
    assert by["s1"]["platform_fee_to_reconcile_cents"] == 0
    assert by["s2"]["platform_fee_to_reconcile_cents"] == 100
    assert by["s3"]["net_cents"] is None  # desconhecido nunca vira zero
    t = st["totals"]
    assert (t["net_cents"], t["net_unknown_count"], t["net_unknown_gross_cents"]) == (19602, 1, 10000)


async def test_acumulado_tarifa_mp_sai_da_triovia_e_taxa_nao_e_cobrada_de_novo(client, monkeypatch):
    o, _ = await _create(client, monkeypatch, 7, pid="901")

    async def fake_get(tok, pid):
        return {"status": "approved", "fee_details": [
            {"type": "mercadopago_fee", "amount": 0.99, "fee_payer": "collector"}]}

    monkeypatch.setattr(mp, "get_payment", fake_get)
    await client.post("/webhooks/mp?type=payment&data.id=901",
                      headers=_sign("901", "r1"), json={"data": {"id": "901"}})
    params = {"place_id": o["place_id"]}
    st = (await client.get("/orders/statement", params=params)).json()
    line = st["lines"][0]
    assert (line["mp_fee_cents"], line["mp_fee_payer"]) == (99, "triovia")
    assert line["net_cents"] == 9750 == o["payout_net_cents"]
    assert line["payout"]["state"] == "scheduled"
    assert st["open_payouts"]["scheduled_net_cents"] == 9750
    led = (await client.get("/orders/ledger", params=params)).json()
    assert led["platform_fee_cents_total"] == 250
    assert led["platform_fee_pending_cents"] == 0


async def test_repasse_vencido_continua_visivel_fora_do_periodo(client):
    acc = dict(method="triovia_checkout", platform_fee_bps=250, platform_fee_cents=250, payout_term_days=7)
    old = NOW - dt.timedelta(days=60)
    await _seed(order_ref="v1", payout_status="pending", created_at=old,
                payout_due_at=old + dt.timedelta(days=7), **acc)
    await _seed(order_ref="v2", payout_status="refund_after_payout", status="refunded",
                created_at=old, **acc)
    st = await _statement(client, since=(NOW - dt.timedelta(days=1)).isoformat())
    assert st["lines"] == [] and st["totals"]["count"] == 0
    assert st["open_payouts"]["overdue_count"] == 1
    assert st["open_payouts"]["overdue_net_cents"] == 9750
    assert st["open_payouts"]["to_return_cents"] == 9750


async def test_estorno_zera_taxa_e_liquido_e_pendente_nao_entra(client):
    await _seed(order_ref="r1", method="mp_link", status="refunded", platform_fee_cents=100, fee_cents=100)
    await _seed(order_ref="w1", method="mp_link", status="awaiting", platform_fee_cents=100)
    st = await _statement(client)
    assert [x["order_ref"] for x in st["lines"]] == ["r1"]
    assert (st["lines"][0]["net_cents"], st["lines"][0]["platform_fee_cents"]) == (0, 0)
    assert st["totals"]["refunded_gross_cents"] == 10000 and st["totals"]["gross_cents"] == 0


async def test_escopo_por_local_e_totais_completos_quando_truncado(client):
    for i in range(3):
        await _seed(order_ref=f"t{i}", method="external", status="external_confirmed")
    await _seed(order_ref="outro", place_id="ferv_b", method="external", status="external_confirmed")
    st = await _statement(client, limit=2)
    assert len(st["lines"]) == 2 and st["truncated"]
    assert st["totals"]["gross_cents"] == 30000
    assert (await client.get("/orders/statement")).status_code == 422


@pytest.mark.parametrize("payment,expected", [
    ({}, None),
    ({"fee_details": []}, None),
    ({"fee_details": [{"type": "application_fee", "amount": 1}]}, None),
    ({"fee_details": [{"type": "mercadopago_fee", "amount": "x"}]}, None),
    ({"fee_details": [{"type": "mercadopago_fee", "amount": 0}]}, 0),
    ({"fee_details": [{"type": "mercadopago_fee", "amount": 1.15},
                      {"type": "application_fee", "amount": 1}]}, 115),
])
def test_tarifa_mp(payment, expected):
    assert settlement.mp_fee_from_payment(payment) == expected


def test_upgrade_deixa_tarifa_antiga_desconhecida():
    eng = create_engine("sqlite://")
    with eng.begin() as c:
        c.execute(text("CREATE TABLE payment_orders (id INTEGER PRIMARY KEY)"))
        c.execute(text("INSERT INTO payment_orders (id) VALUES (1)"))
        assert "payment_orders.mp_fee_cents" in db.upgrade_schema(c)
        assert c.execute(text("SELECT mp_fee_cents FROM payment_orders")).scalar() is None
        assert db.upgrade_schema(c) == []
        assert "mp_fee_cents" in {x["name"] for x in inspect(c).get_columns("payment_orders")}


def test_custo_total():
    r = custo_total.custo_mensal(500_000, tablets=1, fee_bps=250)
    assert (r["fixo_cents"], r["taxa_cents"], r["total_cents"], r["pct_do_bruto"]) == (85_000, 12_500, 97_500, 19.5)
    # tudo por fora: nenhuma taxa variavel
    assert custo_total.custo_mensal(500_000, tablets=0, fee_bps=250, checkout_pct=0)["taxa_cents"] == 0
    with pytest.raises(ValueError):
        custo_total.custo_mensal(0, tablets=1, fee_bps=100)
