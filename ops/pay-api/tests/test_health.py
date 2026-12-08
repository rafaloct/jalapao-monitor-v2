from app.main import app
from fastapi.testclient import TestClient


def test_health_responds():
    client = TestClient(app)
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] in {"ok", "degraded"}
