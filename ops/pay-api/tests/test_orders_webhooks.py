import hashlib
import hmac

from app import crypto, db, models, mp
from app.config import get_settings


def _sign_webhook(data_id: str, req_id: str, ts: str = "1700000000") -> dict:
    secret = get_settings().mp_webhook_secret
    manifest = f"id:{data_id};request-id:{req_id};ts:{ts};"
    v1 = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return {"x-signature": f"ts={ts},v1={v1}", "x-request-id": req_id}


async def _seed_connected_place(place_id: str) -> str:
    s = get_settings()
    priv, pub = crypto.generate_place_keypair()
    async with db.SessionLocal() as session:
        session.add(
            models.PaymentAccount(
                place_id=place_id,
                mp_user_id=3806474440,
                access_token_enc=crypto.encrypt(s.fernet_key, "APP_USR-seller-tok"),
                refresh_token_enc=crypto.encrypt(s.fernet_key, "TG-refresh-tok"),
                ticket_priv_enc=crypto.encrypt(s.fernet_key, priv),
                ticket_pub=pub,
                status="active",
            )
        )
        await session.commit()
    return pub


async def test_external_order_flow_has_zero_fee(client):
    r = await client.post(
        "/orders",
        json={
            "place_id": "rest_dunas",
            "module": "cardapio",
            "method": "external",
            "description": "Mesa 4 - peixe na telha",
            "amount_cents": 12500,
        },
    )
    assert r.status_code == 201
    o = r.json()
    assert o["fee_cents"] == 0
    assert o["status"] == "awaiting"

    conf = await client.post(
        f"/orders/{o['order_ref']}/confirm-external",
        json={"confirmed_by": "caixa_1"},
    )
    assert conf.status_code == 200
    assert conf.json()["status"] == "external_confirmed"

    # Nao pode confirmar novamente nem cancelar apos confirmado
    assert (await client.post(f"/orders/{o['order_ref']}/confirm-external", json={})).status_code == 409
    assert (await client.post(f"/orders/{o['order_ref']}/cancel")).status_code == 409


async def test_mp_link_requires_connected_account(client):
    r = await client.post(
        "/orders",
        json={
            "place_id": "pousada_sem_mp",
            "module": "diaria",
            "method": "mp_link",
            "amount_cents": 35000,
        },
    )
    assert r.status_code == 409


async def test_mp_pix_split_webhook_transitions_auto_ticket_and_ledger(client, monkeypatch):
    await _seed_connected_place("ferv_bela")

    captured = {}

    async def fake_create_pix(**kwargs):
        captured.update(kwargs)
        return {
            "id": 99887766,
            "status": "pending",
            "point_of_interaction": {
                "transaction_data": {
                    "qr_code": "00020126580014BR.GOV.BCB.PIX...",
                    "qr_code_base64": "iVBORw0KGgo=",
                }
            },
        }

    monkeypatch.setattr(mp, "create_pix_payment", fake_create_pix)

    # Cria order ticket R$ 20,00 -> taxa 1% = R$ 0,20 (20 centavos)
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_bela",
            "module": "ticket",
            "method": "mp_link",
            "product": "entrada_adulto",
            "amount_cents": 2000,
        },
    )
    assert r.status_code == 201
    o = r.json()
    assert o["fee_cents"] == 20
    assert captured["fee_cents"] == 20
    assert o["mp_payment_id"] == "99887766"
    assert o["pix_qr_code"].startswith("000201")

    # Webhook com assinatura invalida -> 401
    bad = await client.post(
        "/webhooks/mp?type=payment&data.id=99887766",
        headers={"x-signature": "ts=1,v1=deadbeef", "x-request-id": "req-bad"},
    )
    assert bad.status_code == 401

    # 1o webhook: pending
    mp_status = {"status": "pending"}

    async def fake_get_payment(_tok: str, pid: str):
        assert pid == "99887766"
        return mp_status

    monkeypatch.setattr(mp, "get_payment", fake_get_payment)

    w1 = await client.post(
        "/webhooks/mp?type=payment&data.id=99887766",
        headers=_sign_webhook("99887766", "req-1"),
        json={"action": "payment.created", "data": {"id": "99887766"}},
    )
    assert w1.status_code == 200
    assert w1.json()["order_status"] == "awaiting"

    # Reentrega identica (mesmo x-request-id) -> duplicate
    w1_dup = await client.post(
        "/webhooks/mp?type=payment&data.id=99887766",
        headers=_sign_webhook("99887766", "req-1"),
        json={"action": "payment.created", "data": {"id": "99887766"}},
    )
    assert w1_dup.json()["status"] == "duplicate"

    # 2o webhook: approved -> order paid + auto-emite ticket TLP1!
    mp_status["status"] = "approved"
    w2 = await client.post(
        "/webhooks/mp?type=payment&data.id=99887766",
        headers=_sign_webhook("99887766", "req-2"),
        json={"action": "payment.updated", "data": {"id": "99887766"}},
    )
    assert w2.status_code == 200
    assert w2.json()["order_status"] == "paid"
    tid = w2.json()["ticket_id"]
    assert tid

    # Tambem adiciona uma order external confirmada p/ testar ledger misto
    ext = (
        await client.post(
            "/orders",
            json={
                "place_id": "ferv_bela",
                "module": "cardapio",
                "method": "external",
                "amount_cents": 5000,
            },
        )
    ).json()
    await client.post(f"/orders/{ext['order_ref']}/confirm-external", json={})

    led = (await client.get("/orders/ledger", params={"place_id": "ferv_bela"})).json()
    assert led["paid_count"] == 1
    assert led["external_confirmed_count"] == 1
    assert led["mp_gross_cents"] == 2000
    assert led["external_gross_cents"] == 5000
    assert led["total_gross_cents"] == 7000
    assert led["fee_cents_total"] == 20  # 1% apenas do MP

    # 3o webhook: refunded -> order refunded + ticket rejeitado na validacao
    mp_status["status"] = "refunded"
    w3 = await client.post(
        "/webhooks/mp?type=payment&data.id=99887766",
        headers=_sign_webhook("99887766", "req-3"),
        json={"action": "payment.updated", "data": {"id": "99887766"}},
    )
    assert w3.status_code == 200
    assert w3.json()["order_status"] == "refunded"

    t_list = (await client.get("/tickets", params={"place_id": "ferv_bela", "order_ref": o["order_ref"]})).json()
    assert t_list["count"] == 1
    qr = t_list["items"][0]["qr_text"]
    ver = (await client.post("/tickets/verify", json={"qr_text": qr, "mark_used": True})).json()
    assert ver == {"valid": False, "reason": "order_refunded"}

    # Ledger apos refund: fee volta a 0
    led2 = (await client.get("/orders/ledger", params={"place_id": "ferv_bela"})).json()
    assert led2["refunded_count"] == 1
    assert led2["fee_cents_total"] == 0
    assert led2["external_gross_cents"] == 5000

async def test_mp_link_degraded_mode_split_disabled(client, monkeypatch):
    """PAYAPI_MP_SPLIT_ENABLED=false (conta PF): nenhum application_fee e fee=0."""
    monkeypatch.setenv("PAYAPI_MP_SPLIT_ENABLED", "false")
    get_settings.cache_clear()
    await _seed_connected_place("ferv_pf")

    captured = {}

    async def fake_create_pix(**kwargs):
        captured.update(kwargs)
        return {"id": 77665544, "status": "pending", "point_of_interaction": {"transaction_data": {}}}

    monkeypatch.setattr(mp, "create_pix_payment", fake_create_pix)
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_pf",
            "module": "ticket",
            "method": "mp_link",
            "product": "entrada_adulto",
            "amount_cents": 2000,
        },
    )
    assert r.status_code == 201
    o = r.json()
    assert o["fee_cents"] == 0
    assert captured["fee_cents"] == 0
    get_settings.cache_clear()


async def test_mp_link_fallback_on_application_fee_rejection(client, monkeypatch):
    """Split ligado mas MP rejeita application_fee (erro 2059): retenta sem fee,
    order nasce com fee_cents=0 e idempotency-key distinta no retry."""
    await _seed_connected_place("ferv_fallback")

    calls = []

    async def fake_create_pix(**kwargs):
        calls.append(kwargs)
        if len(calls) == 1:
            raise mp.MpError(
                400,
                '{"error":"bad_request","message":"You cannot use application_fee'
                ' with this payment.","status":400,"cause":[{"code":"2059"}]}',
            )
        return {"id": 66554433, "status": "pending", "point_of_interaction": {"transaction_data": {}}}

    monkeypatch.setattr(mp, "create_pix_payment", fake_create_pix)
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_fallback",
            "module": "ticket",
            "method": "mp_link",
            "product": "entrada_adulto",
            "amount_cents": 2000,
        },
    )
    assert r.status_code == 201
    o = r.json()
    assert o["fee_cents"] == 0
    assert len(calls) == 2
    assert calls[0]["fee_cents"] == 20  # tentativa original com split 1%
    assert calls[1]["fee_cents"] == 0  # retry degradado
    assert calls[1]["idempotency_key"] != calls[0].get("idempotency_key")


async def test_mp_link_other_mp_errors_still_502(client, monkeypatch):
    """Erros do MP que NAO sao de application_fee continuam 502 (sem fallback)."""
    await _seed_connected_place("ferv_err")

    async def fake_create_pix(**kwargs):
        raise mp.MpError(401, '{"message":"invalid access token"}')

    monkeypatch.setattr(mp, "create_pix_payment", fake_create_pix)
    r = await client.post(
        "/orders",
        json={
            "place_id": "ferv_err",
            "module": "ticket",
            "method": "mp_link",
            "product": "entrada_adulto",
            "amount_cents": 2000,
        },
    )
    assert r.status_code == 502


async def test_create_pix_payment_sends_default_statement_descriptor(client, monkeypatch):
    captured: dict = {}

    class _Resp:
        status_code = 201

        def json(self):
            return {"id": 12345}

    async def fake_post(_self, _url, **kwargs):
        captured["json"] = kwargs["json"]
        return _Resp()

    monkeypatch.setattr(mp.httpx.AsyncClient, "post", fake_post)
    await mp.create_pix_payment(
        seller_access_token="APP_USR-seller-tok",
        amount_cents=2500,
        description="Ingresso Cachoeira",
        external_reference="ord_sd_default",
        fee_cents=25,
    )
    assert captured["json"]["statement_descriptor"] == "JALAPAO MON"


async def test_create_pix_payment_truncates_statement_descriptor_to_22_chars(
    client, monkeypatch
):
    monkeypatch.setenv(
        "PAYAPI_MP_STATEMENT_DESCRIPTOR", "  JALAPAO MONITOR TURISMO EXTRA  "
    )
    get_settings.cache_clear()
    captured: dict = {}

    class _Resp:
        status_code = 201

        def json(self):
            return {"id": 12346}

    async def fake_post(_self, _url, **kwargs):
        captured["json"] = kwargs["json"]
        return _Resp()

    monkeypatch.setattr(mp.httpx.AsyncClient, "post", fake_post)
    try:
        await mp.create_pix_payment(
            seller_access_token="APP_USR-seller-tok",
            amount_cents=2500,
            description="Ingresso Cachoeira",
            external_reference="ord_sd_trunc",
            fee_cents=0,
        )
        assert captured["json"]["statement_descriptor"] == "JALAPAO MONITOR TURISM"
        assert len(captured["json"]["statement_descriptor"]) == 22
    finally:
        get_settings.cache_clear()


async def test_create_pix_payment_omits_blank_statement_descriptor(client, monkeypatch):
    monkeypatch.setenv("PAYAPI_MP_STATEMENT_DESCRIPTOR", "   ")
    get_settings.cache_clear()
    captured: dict = {}

    class _Resp:
        status_code = 201

        def json(self):
            return {"id": 12347}

    async def fake_post(_self, _url, **kwargs):
        captured["json"] = kwargs["json"]
        return _Resp()

    monkeypatch.setattr(mp.httpx.AsyncClient, "post", fake_post)
    try:
        await mp.create_pix_payment(
            seller_access_token="APP_USR-seller-tok",
            amount_cents=2500,
            description="Ingresso Cachoeira",
            external_reference="ord_sd_blank",
            fee_cents=0,
        )
        assert "statement_descriptor" not in captured["json"]
    finally:
        get_settings.cache_clear()


async def test_webhook_normalizes_alphanumeric_data_id_to_lowercase_for_hmac(client):
    order_id = "ORDTST01MA282MN12SXJQ2R3YSXGS19G"
    ok_res = await client.post(
        f"/webhooks/mp?type=order&data.id={order_id}",
        headers=_sign_webhook(order_id.lower(), "req-ord-lower"),
        json={"action": "order.created", "data": {"id": order_id}},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["status"] == "orphan"

    bad_res = await client.post(
        f"/webhooks/mp?type=order&data.id={order_id}",
        headers=_sign_webhook(order_id, "req-ord-upper"),
        json={"action": "order.created", "data": {"id": order_id}},
    )
    assert bad_res.status_code == 401
