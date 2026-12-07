"""Auth identity_platform (GCP-3B) — verifier injetavel, sem SDK Google.

`app.dependency_overrides[auth.get_token_verifier]` troca o callable
(token) -> claims: os fakes simulam token valido/invalido sem JWKS/RS256.
"""

import uuid

import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app import auth
from app.auth import IdentityClaims, resolve_claims
from app.config import get_settings
from app.db import get_session
from app.main import app
from app.services import shadow_commands
from tests.conftest import make_command
from tests.test_shadow_commands import (
    FakeFirestoreClient,
    FakePublisher,
    _seed_ledger,
    _seed_lookup,
    _stored_response,
    shadow_settings,
)

KEY = "3f8b2c1a-aaaa-4bbb-8ccc-111111111111"


def _raise_invalid(_token):
    raise ValueError("token invalido (fake)")


@pytest_asyncio.fixture
async def idp_env(session_factory, monkeypatch):
    """backend=shadow + auth_mode=identity_platform, verifier injetavel."""
    fs = FakeFirestoreClient()
    pub = FakePublisher()
    settings = shadow_settings(auth_mode="identity_platform")
    monkeypatch.setattr(
        shadow_commands, "get_publisher_client", lambda _s: pub
    )
    monkeypatch.setattr(
        shadow_commands, "get_firestore_client", lambda _s: fs
    )
    # Celula mutavel: cada teste define o comportamento do verifier.
    verifier_cell = [_raise_invalid]

    async def _get_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = _get_session
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[auth.get_token_verifier] = (
        lambda: verifier_cell[0]
    )
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c, fs, pub, settings, verifier_cell
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# unidade: resolve_claims
# ---------------------------------------------------------------------------


async def test_resolve_claims_extrai_tenant_e_role():
    settings = shadow_settings(auth_mode="identity_platform")

    def verifier(token):
        assert token == "tok123"
        return {"sub": "uid-1", "tenant_id": "mateiros", "role": "monitor"}

    claims = await resolve_claims(
        authorization="Bearer tok123", settings=settings, verifier=verifier
    )
    assert isinstance(claims, IdentityClaims)
    assert claims.subject == "uid-1"
    assert claims.tenant_id == "mateiros"
    assert claims.role == "monitor"


async def test_resolve_claims_auth_none_retorna_none():
    settings = shadow_settings()  # auth_mode="none"
    assert (
        await resolve_claims(
            authorization=None,
            settings=settings,
            verifier=_raise_invalid,
        )
        is None
    )


# ---------------------------------------------------------------------------
# HTTP: 401 quando o token e exigido
# ---------------------------------------------------------------------------


async def test_sem_authorization_header_401(idp_env):
    client, *_ = idp_env
    resp = await client.post("/v1/commands", json=make_command())
    assert resp.status_code == 401
    assert resp.json()["detail"]["code"] == "AUTH_TOKEN_MISSING"
    assert resp.headers["www-authenticate"] == "Bearer"


async def test_scheme_nao_bearer_401(idp_env):
    client, *_ = idp_env
    resp = await client.post(
        "/v1/commands",
        json=make_command(),
        headers={"Authorization": "Token abc"},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"]["code"] == "AUTH_TOKEN_MISSING"


async def test_bearer_vazio_401(idp_env):
    client, *_ = idp_env
    resp = await client.post(
        "/v1/commands",
        json=make_command(),
        headers={"Authorization": "Bearer  "},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"]["code"] == "AUTH_TOKEN_MISSING"


async def test_token_invalido_401(idp_env):
    client, *_ = idp_env  # verifier default do fixture lanca ValueError
    resp = await client.post(
        "/v1/commands",
        json=make_command(),
        headers={"Authorization": "Bearer token.ruim"},
    )
    assert resp.status_code == 401
    assert resp.json()["detail"]["code"] == "AUTH_TOKEN_INVALID"


async def test_get_tambem_exige_token(idp_env):
    client, *_ = idp_env
    resp = await client.get(f"/v1/commands/{uuid.uuid4()}")
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# HTTP: claims extraidos alimentam o tenant do publish
# ---------------------------------------------------------------------------


async def test_claim_tenant_id_dirige_publish(idp_env):
    client, fs, pub, settings, verifier_cell = idp_env
    verifier_cell[0] = lambda _t: {
        "sub": "uid-1",
        "tenant_id": "mateiros",
        "role": "monitor",
    }
    resp = await client.post(
        "/v1/commands",
        json=make_command(),
        headers={"Authorization": "Bearer token.ok"},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "accepted"
    assert pub.published[0]["ordering_key"] == "mateiros#plc_synth01"
    assert pub.published[0]["attrs"]["tenant_id"] == "mateiros"


async def test_claim_sem_tenant_cai_no_default(idp_env):
    client, fs, pub, settings, verifier_cell = idp_env
    verifier_cell[0] = lambda _t: {"sub": "uid-1", "role": "monitor"}
    resp = await client.post(
        "/v1/commands",
        json=make_command(),
        headers={"Authorization": "Bearer token.ok"},
    )
    assert resp.status_code == 200
    assert pub.published[0]["attrs"]["tenant_id"] == "jalapao"


async def test_get_shadow_com_token_le_ledger_do_tenant(idp_env):
    client, fs, pub, settings, verifier_cell = idp_env
    verifier_cell[0] = lambda _t: {
        "sub": "uid-1",
        "tenant_id": "mateiros",
        "role": "monitor",
    }
    stored = _stored_response()
    _seed_lookup(fs, settings, "mateiros", "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, "mateiros", "act_synth01", "dev_synth01", KEY,
        {"place_id": "plc_synth01", "shift": "morning"}, stored,
    )
    resp = await client.get(
        f"/v1/commands/{KEY}",
        headers={"Authorization": "Bearer token.ok"},
    )
    assert resp.status_code == 200
    assert resp.json()["event_id"] == stored["event_id"]


# ---------------------------------------------------------------------------
# auth e ortogonal ao backend: postgres + identity_platform tambem exige token
# ---------------------------------------------------------------------------


async def test_postgres_com_identity_platform_exige_token(
    session_factory, monkeypatch
):
    settings = shadow_settings(
        backend="postgres", auth_mode="identity_platform"
    )

    async def _get_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = _get_session
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[auth.get_token_verifier] = (
        lambda: _raise_invalid
    )
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:
            resp = await client.post("/v1/commands", json=make_command())
            assert resp.status_code == 401

            def verifier(_t):
                return {"sub": "u1", "tenant_id": "mateiros"}

            app.dependency_overrides[auth.get_token_verifier] = (
                lambda: verifier
            )
            ok = await client.post(
                "/v1/commands",
                json=make_command(),
                headers={"Authorization": "Bearer token.ok"},
            )
            assert ok.status_code == 200
            assert ok.json()["status"] == "applied"  # caminho postgres real
    finally:
        app.dependency_overrides.clear()
