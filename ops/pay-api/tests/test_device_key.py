"""Rotas operacionais exigem X-Device-Key quando PAYAPI_DEVICE_KEY está definida."""
import pytest

from app.config import get_settings

KEY = "chave-de-teste-123"


@pytest.fixture
def with_key(client, monkeypatch):
    client.headers.pop("X-Device-Key", None)
    monkeypatch.setenv("PAYAPI_DEVICE_KEY", KEY)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


async def test_lista_de_pedidos_sem_chave_401(client, with_key):
    r = await client.get("/orders", params={"place_id": "abc"})
    assert r.status_code == 401


async def test_lista_de_pedidos_com_chave_errada_401(client, with_key):
    r = await client.get("/orders", params={"place_id": "abc"}, headers={"X-Device-Key": "errada"})
    assert r.status_code == 401


async def test_lista_de_pedidos_com_chave_ok(client, with_key):
    r = await client.get("/orders", params={"place_id": "abc"}, headers={"X-Device-Key": KEY})
    assert r.status_code == 200


async def test_criar_pedido_e_emitir_ticket_exigem_chave(client, with_key):
    assert (await client.post("/orders", json={})).status_code == 401
    assert (await client.post("/tickets/issue", json={})).status_code == 401
    assert (await client.post("/tickets/verify", json={})).status_code == 401
    assert (await client.post("/tickets/places/abc/keys")).status_code == 401
    assert (await client.get("/oauth/status/abc")).status_code == 401
    assert (await client.delete("/oauth/disconnect/abc")).status_code == 401


async def test_rotas_publicas_continuam_abertas(client, with_key):
    assert (await client.get("/health")).status_code == 200
    # Chave pública de ingresso: 404 por não existir, mas sem exigir chave.
    assert (await client.get("/tickets/places/abc/pubkey")).status_code != 401


async def test_sem_chave_configurada_modo_transicao_explicito(client, monkeypatch):
    # Transicao antiga so com flag explicita; default e fail-closed 503
    # (ver tests/test_fail_closed_secrets.py).
    client.headers.pop("X-Device-Key", None)
    monkeypatch.setenv("PAYAPI_DEVICE_KEY", "")
    monkeypatch.setenv("PAYAPI_ALLOW_EMPTY_DEVICE_KEY", "true")
    get_settings.cache_clear()
    try:
        r = await client.get("/orders", params={"place_id": "abc"})
        assert r.status_code == 200
    finally:
        get_settings.cache_clear()
