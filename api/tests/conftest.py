import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.auth import Principal, hash_token
from app.db import get_session
from app.main import app
from app.models import Base
from app.routers.commands import get_token_registry

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture
async def session_factory():
    engine = create_async_engine(
        TEST_DATABASE_URL,
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield factory
    await engine.dispose()


@pytest_asyncio.fixture
async def client(session_factory):
    async def _get_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = _get_session
    # Cliente padrao autenticado como operador do local sintetico (T1):
    # nenhum comando e anonimo. Testes de auth sobrescrevem o registro.
    registry = {
        hash_token("synth-token-operador-padrao"): Principal(
            "act_synth01", "operador", ("plc_synth01",)
        )
    }
    app.dependency_overrides[get_token_registry] = lambda: registry
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport,
        base_url="http://test",
        headers={"Authorization": "Bearer synth-token-operador-padrao"},
    ) as c:
        yield c
    app.dependency_overrides.clear()


def make_command(**overrides):
    cmd = {
        "schema_version": "1.0.0",
        "command": "session.open",
        "idempotency_key": "3f8b2c1a-aaaa-4bbb-8ccc-111111111111",
        "actor_id": "act_synth01",
        "device_id": "dev_synth01",
        "occurred_at": "2026-10-08T13:10:00Z",
        "payload": {"place_id": "plc_synth01", "shift": "morning"},
    }
    cmd.update(overrides)
    return cmd
