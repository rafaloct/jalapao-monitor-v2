"""Fail-closed: secret vazio/só-espaços recusa 503 (device e webhook).

Default das flags de transição é false no código e nos composes; só
``PAYAPI_ALLOW_EMPTY_DEVICE_KEY=true`` /
``PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET=true`` explícitos voltam ao modo
antigo (sem autenticação / webhook sem assinatura). /health segue 200
para o healthcheck do compose não derrubar o container sem secret.
Dados 100% sintéticos.
"""
import pytest

from app.config import Settings, get_settings

VAZIOS = ["", "   ", "\t \n"]


@pytest.fixture
def sem_header(client):
    client.headers.pop("X-Device-Key", None)
    yield client
    get_settings.cache_clear()


def _env(monkeypatch, **kw):
    for nome, valor in kw.items():
        monkeypatch.setenv(nome, valor)
    get_settings.cache_clear()


def test_flags_de_transicao_default_false(monkeypatch):
    monkeypatch.delenv("PAYAPI_ALLOW_EMPTY_DEVICE_KEY", raising=False)
    monkeypatch.delenv("PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET", raising=False)
    s = Settings(_env_file=None)
    assert s.allow_empty_device_key is False
    assert s.allow_empty_webhook_secret is False


@pytest.mark.parametrize("valor", VAZIOS)
async def test_device_key_vazia_503_sem_flag(sem_header, monkeypatch, valor):
    _env(
        monkeypatch,
        PAYAPI_DEVICE_KEY=valor,
        PAYAPI_ALLOW_EMPTY_DEVICE_KEY="false",
    )
    r = await sem_header.get("/orders", params={"place_id": "sintetico"})
    assert r.status_code == 503
    # Nem com header qualquer: sem secret configurado não há o que conferir.
    r = await sem_header.get(
        "/orders",
        params={"place_id": "sintetico"},
        headers={"X-Device-Key": "qualquer"},
    )
    assert r.status_code == 503


@pytest.mark.parametrize("valor", VAZIOS)
async def test_webhook_secret_vazia_503_sem_flag(client, monkeypatch, valor):
    _env(
        monkeypatch,
        PAYAPI_MP_WEBHOOK_SECRET=valor,
        PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET="false",
    )
    r = await client.post(
        "/webhooks/mp?type=payment&data.id=123456",
        json={"type": "payment", "data": {"id": "123456"}},
    )
    assert r.status_code == 503


async def test_device_key_vazia_com_flag_transicao_libera(sem_header, monkeypatch):
    _env(
        monkeypatch,
        PAYAPI_DEVICE_KEY="  ",
        PAYAPI_ALLOW_EMPTY_DEVICE_KEY="true",
    )
    r = await sem_header.get("/orders", params={"place_id": "sintetico"})
    assert r.status_code == 200


async def test_webhook_secret_vazia_com_flag_transicao_processa(client, monkeypatch):
    _env(
        monkeypatch,
        PAYAPI_MP_WEBHOOK_SECRET="",
        PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET="true",
    )
    r = await client.post(
        "/webhooks/mp?type=payment&data.id=654321",
        json={"type": "payment", "data": {"id": "654321"}},
    )
    # Sem assinatura, mas processa (órfão sintético, sem pedido no banco).
    assert r.status_code == 200
    assert r.json()["status"] == "orphan"


async def test_health_200_mesmo_sem_secrets(sem_header, monkeypatch):
    _env(
        monkeypatch,
        PAYAPI_DEVICE_KEY="",
        PAYAPI_MP_WEBHOOK_SECRET="   ",
        PAYAPI_ALLOW_EMPTY_DEVICE_KEY="false",
        PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET="false",
    )
    r = await sem_header.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "db": "up"}
