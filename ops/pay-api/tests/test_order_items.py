"""PAY-9 — pedidos com itens por categoria de ingresso + taxa da plataforma.

Nenhuma chamada real ao Mercado Pago: `mp.create_pix_payment` e substituido.
"""
from sqlalchemy import create_engine, inspect, text

from app import db, mp
from app.config import get_settings
from app.routers.orders import platform_fee_cents

from test_orders_webhooks import _seed_connected_place


def _fake_pix(captured: list):
    async def fake_create_pix(**kwargs):
        captured.append(kwargs)
        return {
            "id": 11223344,
            "status": "pending",
            "point_of_interaction": {
                "transaction_data": {"qr_code": "000201...", "qr_code_base64": "iVBO"}
            },
        }

    return fake_create_pix


ITEMS = [
    {"product": "Inteira adulto", "category": "inteira", "unit_cents": 5000, "qty": 2},
    {"product": "Meia estudante", "category": "meia", "unit_cents": 2500, "qty": 1},
    {"product": "Criança até 6 anos", "category": "isento", "unit_cents": 0, "qty": 2},
]


async def test_items_total_calculado_no_servidor_e_preco_congelado(client):
    r = await client.post(
        "/orders",
        json={
            "place_id": "cach_items",
            "module": "ticket",
            "method": "external",
            # total do cliente errado de proposito: vale o do servidor
            "amount_cents": 1,
            "items": ITEMS,
        },
    )
    assert r.status_code == 201, r.text
    o = r.json()
    assert o["amount_cents"] == 2 * 5000 + 2500
    assert [i["category"] for i in o["items"]] == ["inteira", "meia", "isento"]
    assert o["items"][0]["subtotal_cents"] == 10000
    assert o["items"][2]["subtotal_cents"] == 0
    assert o["product"] == "2x Inteira adulto + 1x Meia estudante + 2x Criança até 6 anos"
    # external = maquininha/PIX do operador: sem taxa da plataforma
    assert o["platform_fee_cents"] == 0
    assert o["fee_cents"] == 0

    # Itens persistidos e devolvidos no GET/lista
    got = (await client.get(f"/orders/{o['order_ref']}")).json()
    assert got["items"] == o["items"]
    lst = (await client.get("/orders", params={"place_id": "cach_items"})).json()
    assert lst["items"][0]["items"] == o["items"]

    # Ledger por categoria so conta pedidos liquidados
    led = (await client.get("/orders/ledger", params={"place_id": "cach_items"})).json()
    assert led["by_category"] == {}
    await client.post(f"/orders/{o['order_ref']}/confirm-external", json={})
    led = (await client.get("/orders/ledger", params={"place_id": "cach_items"})).json()
    assert led["by_category"]["inteira"] == {"qty": 2, "gross_cents": 10000}
    assert led["by_category"]["meia"] == {"qty": 1, "gross_cents": 2500}
    assert led["by_category"]["isento"] == {"qty": 2, "gross_cents": 0}
    assert led["external_gross_cents"] == 12500


async def test_so_isentos_nao_cria_pedido(client):
    r = await client.post(
        "/orders",
        json={
            "place_id": "cach_isento",
            "module": "ticket",
            "method": "external",
            "items": [ITEMS[2]],
        },
    )
    assert r.status_code == 422
    lst = (await client.get("/orders", params={"place_id": "cach_isento"})).json()
    assert lst["count"] == 0


async def test_isento_com_valor_e_rejeitado(client):
    r = await client.post(
        "/orders",
        json={
            "place_id": "cach_x",
            "module": "ticket",
            "method": "external",
            "items": [
                {"product": "Morador", "category": "isento", "unit_cents": 100, "qty": 1}
            ],
        },
    )
    assert r.status_code == 422


async def test_categoria_invalida_e_lista_vazia_rejeitadas(client):
    base = {"place_id": "cach_x", "module": "ticket", "method": "external"}
    bad_cat = await client.post(
        "/orders",
        json={
            **base,
            "items": [{"product": "VIP", "category": "vip", "unit_cents": 100, "qty": 1}],
        },
    )
    assert bad_cat.status_code == 422
    assert (await client.post("/orders", json={**base, "items": []})).status_code == 422
    # sem items e sem amount_cents
    assert (await client.post("/orders", json=base)).status_code == 422


async def test_formato_antigo_continua_aceito(client):
    """APKs instalados mandam so amount_cents + product."""
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_antigo",
            "module": "ticket",
            "method": "external",
            "product": "Entrada adulto",
            "amount_cents": 8000,
        },
    )
    assert r.status_code == 201
    o = r.json()
    assert o["amount_cents"] == 8000
    assert o["product"] == "Entrada adulto"
    assert o["items"] == []
    # R$ 0 no formato antigo continua recusado (como antes)
    zero = await client.post(
        "/orders",
        json={"place_id": "ferv_antigo", "module": "ticket", "amount_cents": 0},
    )
    assert zero.status_code == 422


async def test_mp_link_itens_taxa_1pct_com_split(client, monkeypatch):
    await _seed_connected_place("ferv_split_items")
    calls: list = []
    monkeypatch.setattr(mp, "create_pix_payment", _fake_pix(calls))
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_split_items",
            "module": "ticket",
            "method": "mp_link",
            "items": ITEMS,
        },
    )
    assert r.status_code == 201, r.text
    o = r.json()
    assert o["amount_cents"] == 12500
    assert o["platform_fee_bps"] == 100
    assert o["platform_fee_cents"] == 125  # 1% de R$ 125,00
    assert o["fee_cents"] == 125  # split na fonte
    assert calls[0]["amount_cents"] == 12500
    assert calls[0]["fee_cents"] == 125


async def test_mp_link_sem_split_registra_taxa_devida(client, monkeypatch):
    """Modo degradado (conta PF): nada de application_fee, mas a taxa de 1%
    fica registrada no pedido e aparece como pendente no ledger."""
    monkeypatch.setenv("PAYAPI_MP_SPLIT_ENABLED", "false")
    get_settings.cache_clear()
    await _seed_connected_place("ferv_nosplit_items")
    calls: list = []
    monkeypatch.setattr(mp, "create_pix_payment", _fake_pix(calls))
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_nosplit_items",
            "module": "ticket",
            "method": "mp_link",
            "items": ITEMS[:1],
        },
    )
    assert r.status_code == 201, r.text
    o = r.json()
    assert o["fee_cents"] == 0
    assert calls[0]["fee_cents"] == 0
    assert o["platform_fee_cents"] == 100

    # Liquidacao manual no banco (sem webhook real) para conferir o ledger.
    from sqlalchemy import update

    from app import models

    async with db.SessionLocal() as session:
        await session.execute(
            update(models.PaymentOrder)
            .where(models.PaymentOrder.order_ref == o["order_ref"])
            .values(status="paid")
        )
        await session.commit()
    led = (
        await client.get("/orders/ledger", params={"place_id": "ferv_nosplit_items"})
    ).json()
    assert led["fee_cents_total"] == 0
    assert led["platform_fee_cents_total"] == 100
    assert led["platform_fee_pending_cents"] == 100


async def test_taxa_configuravel_por_bps(client, monkeypatch):
    monkeypatch.setenv("PAYAPI_PLATFORM_FEE_BPS", "250")
    get_settings.cache_clear()
    await _seed_connected_place("ferv_bps")
    calls: list = []
    monkeypatch.setattr(mp, "create_pix_payment", _fake_pix(calls))
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_bps",
            "module": "ticket",
            "method": "mp_link",
            "amount_cents": 2000,
        },
    )
    o = r.json()
    assert o["platform_fee_bps"] == 250
    assert o["platform_fee_cents"] == 50


def test_platform_fee_half_up():
    assert platform_fee_cents(2000, 100) == 20
    assert platform_fee_cents(150, 100) == 2  # 1,5 -> 2
    assert platform_fee_cents(149, 100) == 1
    assert platform_fee_cents(0, 100) == 0
    assert platform_fee_cents(12345, 0) == 0


def test_upgrade_schema_adiciona_colunas_em_banco_antigo(tmp_path):
    """Banco criado antes da PAY-9 (sem colunas de taxa) ganha as colunas."""
    eng = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with eng.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE payment_orders (id INTEGER PRIMARY KEY, "
                "order_ref VARCHAR(64), amount_cents INTEGER)"
            )
        )
        conn.execute(text("INSERT INTO payment_orders VALUES (1, 'ord_old', 500)"))
    with eng.begin() as conn:
        added = db.upgrade_schema(conn)
    assert sorted(added) == [
        "payment_orders.mp_fee_cents",
        "payment_orders.paid_at",
        "payment_orders.payout_due_at",
        "payment_orders.payout_paid_at",
        "payment_orders.payout_status",
        "payment_orders.payout_term_days",
        "payment_orders.platform_fee_bps",
        "payment_orders.platform_fee_cents",
    ]
    cols = {c["name"] for c in inspect(eng).get_columns("payment_orders")}
    assert {"platform_fee_bps", "platform_fee_cents"} <= cols
    with eng.begin() as conn:
        assert db.upgrade_schema(conn) == []  # idempotente
        row = conn.execute(text("SELECT platform_fee_cents FROM payment_orders")).one()
    assert row[0] == 0
    eng.dispose()
