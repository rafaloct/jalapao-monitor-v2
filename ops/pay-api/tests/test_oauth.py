import datetime as dt
from urllib.parse import parse_qs, urlparse

from sqlalchemy import select

from app import db, models, mp


async def test_oauth_connect_callback_status_refresh_disconnect(client, monkeypatch):
    # 1. Connect gera redirect com state persistido
    r = await client.get(
        "/oauth/connect",
        params={"place_id": "ferv_buriti", "consent_terms_version": "v2"},
        follow_redirects=False,
    )
    assert r.status_code == 307
    loc = r.headers["location"]
    qs = parse_qs(urlparse(loc).query)
    assert qs["client_id"] == ["client_test_123"]
    state = qs["state"][0]

    # 2. Callback troca code -> tokens Fernet-encrypted + gera chaves Ed25519
    async def fake_exchange(code: str) -> dict:
        assert code == "auth_code_xyz"
        return {
            "access_token": "APP_USR-seller-secret-token",
            "refresh_token": "TG-refresh-secret-token",
            "user_id": 3806474440,
            "expires_in": 15552000,
        }

    monkeypatch.setattr(mp, "exchange_oauth_code", fake_exchange)
    cb = await client.get("/oauth/callback", params={"code": "auth_code_xyz", "state": state})
    assert cb.status_code == 200
    body = cb.json()
    assert body["status"] == "connected"
    assert body["mp_user_id"] == 3806474440
    assert body["consent_terms_version"] == "v2"
    pub1 = body["ticket_pub"]
    assert pub1

    # Replay do mesmo state e bloqueado
    replay = await client.get("/oauth/callback", params={"code": "auth_code_xyz", "state": state})
    assert replay.status_code == 400

    # Tokens nao ficam em claro no banco
    async with db.SessionLocal() as s:
        acct = (
            await s.execute(
                select(models.PaymentAccount).where(
                    models.PaymentAccount.place_id == "ferv_buriti"
                )
            )
        ).scalar_one()
        assert "APP_USR-seller-secret-token" not in (acct.access_token_enc or "")
        assert "TG-refresh-secret-token" not in (acct.refresh_token_enc or "")

    # 3. Status nunca vaza tokens
    st = await client.get("/oauth/status/ferv_buriti")
    assert st.status_code == 200
    st_body = st.json()
    assert st_body["connected"] is True
    assert st_body["expiring_soon"] is False
    assert "access_token" not in str(st_body)

    # 4. Reconectar preserva a mesma chave Ed25519 (nao quebra tickets offline)
    r2 = await client.get("/oauth/connect", params={"place_id": "ferv_buriti"}, follow_redirects=False)
    state2 = parse_qs(urlparse(r2.headers["location"]).query)["state"][0]
    cb2 = await client.get("/oauth/callback", params={"code": "auth_code_xyz", "state": state2})
    assert cb2.status_code == 200
    assert cb2.json()["ticket_pub"] == pub1

    # 5. Alerta de expiracao + refresh-expiring
    async with db.SessionLocal() as s:
        acct = (
            await s.execute(
                select(models.PaymentAccount).where(
                    models.PaymentAccount.place_id == "ferv_buriti"
                )
            )
        ).scalar_one()
        acct.token_expires_at = dt.datetime.now(dt.UTC) + dt.timedelta(days=5)
        await s.commit()

    st_warn = await client.get("/oauth/status/ferv_buriti")
    assert st_warn.json()["expiring_soon"] is True

    async def fake_refresh(rt: str) -> dict:
        assert rt == "TG-refresh-secret-token"
        return {
            "access_token": "APP_USR-seller-new-token",
            "refresh_token": "TG-refresh-new-token",
            "expires_in": 15552000,
        }

    monkeypatch.setattr(mp, "refresh_oauth_token", fake_refresh)
    ref = await client.post("/oauth/refresh-expiring", params={"days_ahead": 30})
    assert ref.status_code == 200
    assert ref.json()["refreshed"] == ["ferv_buriti"]

    st_after = await client.get("/oauth/status/ferv_buriti")
    assert st_after.json()["expiring_soon"] is False

    # 6. Disconnect (nao-exclusividade): limpa tokens MP, preserva chave de ticket
    disc = await client.delete("/oauth/disconnect/ferv_buriti")
    assert disc.status_code == 200
    assert disc.json()["ticket_keys_preserved"] is True

    st_disc = await client.get("/oauth/status/ferv_buriti")
    assert st_disc.json()["connected"] is False
    assert st_disc.json()["has_ticket_keys"] is True
    assert st_disc.json()["ticket_pub"] == pub1
