import pytest
from httpx import ASGITransport, AsyncClient

from app import crypto, db, models
from app.config import get_settings
from app.main import app


@pytest.fixture
async def client(monkeypatch):
    fernet_key = crypto.generate_fernet_key()
    monkeypatch.setenv("PAYAPI_DATABASE_URL", "sqlite+aiosqlite:///:memory:")
    monkeypatch.setenv("PAYAPI_FERNET_KEY", fernet_key)
    monkeypatch.setenv("PAYAPI_MP_CLIENT_ID", "client_test_123")
    monkeypatch.setenv("PAYAPI_MP_CLIENT_SECRET", "secret_test_456")
    monkeypatch.setenv("PAYAPI_MP_WEBHOOK_SECRET", "wh_secret_789")
    monkeypatch.setenv("PAYAPI_PLATFORM_FEE_BPS", "100")
    get_settings.cache_clear()

    eng = db.configure_engine("sqlite+aiosqlite:///:memory:")
    async with eng.begin() as conn:
        await conn.run_sync(models.Base.metadata.create_all)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    await eng.dispose()
    get_settings.cache_clear()
