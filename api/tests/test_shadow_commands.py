"""Backend shadow (GCP-3B) — fakes duck-typed, sem importar SDKs Google.

Mesmo estilo de ops/gcp/shadow/function/test_ingest_idempotente.py: o
publisher fake registra `publish(topic, data, ordering_key, **attrs)` e o
Firestore fake implementa `collection().document().get()/.set()` —
subconjunto usado por app/services/shadow_commands.py.

A seed do ledger replica exatamente os campos que a Cloud Function
`ingest_idempotente` persiste (pk, payload_fingerprint, response JSON,
event_id) — o read model do GET depende dessa paridade.
"""

import json
import uuid
from datetime import UTC, datetime

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.config import Settings, get_settings
from app.db import get_session
from app.fingerprint import payload_fingerprint
from app.main import app
from app.schemas import CommandRequest
from app.services import shadow_commands
from app.services.commands import NULL_EVENT_ID, PayloadFingerprintMismatch
from tests.conftest import make_command

TENANT = "mateiros"
KEY = "3f8b2c1a-aaaa-4bbb-8ccc-111111111111"


# ---------------------------------------------------------------------------
# fakes
# ---------------------------------------------------------------------------


class FakeFuture:
    def __init__(self, message_id):
        self._id = message_id

    def result(self, timeout=None):
        return self._id


class FakePublisher:
    def __init__(self):
        self.published: list[dict] = []

    def publish(self, topic_path, data, ordering_key="", **attrs):
        self.published.append(
            {
                "topic": topic_path,
                "data": data,
                "ordering_key": ordering_key,
                "attrs": attrs,
            }
        )
        return FakeFuture(f"pubsub-msg-{len(self.published)}")


class FakeSnapshot:
    def __init__(self, data):
        self.exists = data is not None
        self._data = dict(data) if data else {}

    def to_dict(self):
        return dict(self._data)


class FakeDocRef:
    def __init__(self, client, collection, doc_id):
        self._client = client
        self.collection = collection
        self.doc_id = doc_id

    def get(self):
        data = self._client._store.get(self.collection, {}).get(self.doc_id)
        return FakeSnapshot(data)

    def set(self, data, merge=False):
        coll = self._client._store.setdefault(self.collection, {})
        doc = coll.setdefault(self.doc_id, {}) if merge else {}
        doc.update(data)
        coll[self.doc_id] = doc


class FakeCollection:
    def __init__(self, client, name):
        self._client = client
        self.name = name

    def document(self, doc_id):
        return FakeDocRef(self._client, self.name, doc_id)


class FakeFirestoreClient:
    def __init__(self):
        self._store: dict[str, dict[str, dict]] = {}

    def collection(self, name):
        return FakeCollection(self, name)


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------


def shadow_settings(**overrides) -> Settings:
    kw = {
        "backend": "shadow",
        "gcp_project": "jalapao-test",
        "pubsub_topic": "jalapao-ingest",
        "default_tenant": "jalapao",
    }
    kw.update(overrides)
    return Settings(**kw)


def _req(**overrides) -> CommandRequest:
    return CommandRequest(**make_command(**overrides))


def _stored_response(**overrides) -> dict:
    """Confirmacao no formato que a funcao grava em ledger['response']."""
    resp = {
        "event_id": str(uuid.uuid4()),
        "status": "applied",
        "server_timestamp": "2026-10-08T13:10:41Z",
        "entity": "monitoring_session",
        "entity_id": "ses_synth01",
        "version": 1,
        "error": None,
    }
    resp.update(overrides)
    return resp


def _seed_ledger(fs, settings, tenant, actor, device, key, payload, response):
    """Replica o doc que ingest_idempotente grava (campos persistidos)."""
    doc_id = shadow_commands.ledger_doc_id(tenant, actor, device, key)
    fs._store.setdefault(settings.firestore_ledger_collection, {})[doc_id] = {
        "pk": doc_id,
        "payload_fingerprint": payload_fingerprint(payload),
        "response": json.dumps(response),
        "event_id": response["event_id"],
        "created_at": datetime(2026, 10, 8, 13, 10, 41, tzinfo=UTC),
        "expiration": datetime(2026, 11, 7, 13, 10, 41, tzinfo=UTC),
    }


def _seed_lookup(fs, settings, tenant, actor, device, key):
    fs._store.setdefault(settings.firestore_lookup_collection, {})[
        shadow_commands.lookup_doc_id(tenant, key)
    ] = {
        "idempotency_key": key,
        "tenant_id": tenant,
        "actor_id": actor,
        "device_id": device,
        "place_id": "plc_synth01",
        "command": "session.open",
    }


def _lookup_store(fs, settings):
    return fs._store.get(settings.firestore_lookup_collection, {})


@pytest_asyncio.fixture
async def shadow_client(session_factory, monkeypatch):
    """Client httpx com backend=shadow e factories trocadas por fakes."""
    fs = FakeFirestoreClient()
    pub = FakePublisher()
    settings = shadow_settings()
    monkeypatch.setattr(
        shadow_commands, "get_publisher_client", lambda _s: pub
    )
    monkeypatch.setattr(
        shadow_commands, "get_firestore_client", lambda _s: fs
    )

    async def _get_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = _get_session
    app.dependency_overrides[get_settings] = lambda: settings
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c, fs, pub, settings
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# apply_command — caminho de publish
# ---------------------------------------------------------------------------


def test_apply_publica_envelope_com_atributos_e_ordering_key():
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()

    resp = shadow_commands.apply_command(
        _req(), TENANT, settings, publisher=pub, firestore=fs
    )

    assert resp.status == "accepted"
    assert resp.event_id == NULL_EVENT_ID  # evento ainda nao persistido
    assert resp.entity == "monitoring_session"
    assert resp.version == 1
    assert resp.error is None

    assert len(pub.published) == 1
    msg = pub.published[0]
    assert msg["topic"] == "projects/jalapao-test/topics/jalapao-ingest"
    # ordering_key = tenant_id#place_id (spec GCP §1)
    assert msg["ordering_key"] == "mateiros#plc_synth01"
    # contexto vai nos attributes — envelope publico e additionalProperties:false
    assert msg["attrs"] == {
        "tenant_id": "mateiros",
        "place_id": "plc_synth01",
        "actor_id": "act_synth01",
        "device_id": "dev_synth01",
    }
    envelope = json.loads(msg["data"].decode("utf-8"))
    assert envelope["command"] == "session.open"
    assert envelope["idempotency_key"] == KEY
    assert envelope["actor_id"] == "act_synth01"
    assert envelope["device_id"] == "dev_synth01"
    assert envelope["schema_version"] == "1.0.0"
    assert envelope["payload"] == {"place_id": "plc_synth01", "shift": "morning"}
    # contexto NAO vaza para o body do envelope
    assert "tenant_id" not in envelope

    # lookup auxiliar gravado depois do ack (GET read model)
    lookup = _lookup_store(fs, settings)[
        shadow_commands.lookup_doc_id(TENANT, KEY)
    ]
    assert lookup["actor_id"] == "act_synth01"
    assert lookup["device_id"] == "dev_synth01"
    assert lookup["place_id"] == "plc_synth01"
    assert lookup["pubsub_message_id"] == "pubsub-msg-1"


def test_apply_sem_place_id_usa_unknown():
    """Mesma derivacao da funcao consumidora: payload.place_id or unknown."""
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()
    req = _req(
        command="visit.arrive",
        idempotency_key="7a8b9c0d-1006-4aaa-8bbb-333333333333",
        payload={"visit_ref": "vis_synth01", "pax_qty": 8},
    )

    resp = shadow_commands.apply_command(
        req, TENANT, settings, publisher=pub, firestore=fs
    )

    assert resp.status == "accepted"
    assert resp.entity == "visit"
    assert resp.entity_id == "vis_synth01"
    msg = pub.published[0]
    assert msg["ordering_key"] == "mateiros#unknown"
    assert msg["attrs"]["place_id"] == "unknown"


def test_apply_schema_major_nao_suportado_rejected_sem_publicar():
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()

    resp = shadow_commands.apply_command(
        _req(schema_version="2.0.0"), TENANT, settings,
        publisher=pub, firestore=fs,
    )

    assert resp.status == "rejected"
    assert resp.error.code == "SCHEMA_VERSION_UNSUPPORTED"
    assert pub.published == []
    assert _lookup_store(fs, settings) == {}


def test_apply_replay_com_ledger_retorna_duplicate_sem_republicar():
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()
    req = _req()
    stored = _stored_response()
    _seed_lookup(fs, settings, TENANT, "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, TENANT, "act_synth01", "dev_synth01", KEY,
        req.payload, stored,
    )

    resp = shadow_commands.apply_command(
        req, TENANT, settings, publisher=pub, firestore=fs
    )

    assert resp.status == "duplicate"
    assert resp.event_id == uuid.UUID(stored["event_id"])
    assert resp.entity_id == stored["entity_id"]
    assert pub.published == []  # dedup pre-publish: nao republica


def test_apply_payload_adulterado_mesma_chave_422():
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()
    original = _req()
    _seed_lookup(fs, settings, TENANT, "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, TENANT, "act_synth01", "dev_synth01", KEY,
        original.payload, _stored_response(),
    )

    tampered = _req(payload={"place_id": "plc_synth01", "shift": "night"})
    with pytest.raises(PayloadFingerprintMismatch):
        shadow_commands.apply_command(
            tampered, TENANT, settings, publisher=pub, firestore=fs
        )
    assert pub.published == []


def test_apply_lookup_sem_ledger_republica_como_accepted():
    """Publish anterior em voo (lookup gravado, ledger nao): republicar e
    seguro — a dedup definitiva mora no ledger da funcao."""
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings()
    _seed_lookup(fs, settings, TENANT, "act_synth01", "dev_synth01", KEY)

    resp = shadow_commands.apply_command(
        _req(), TENANT, settings, publisher=pub, firestore=fs
    )

    assert resp.status == "accepted"
    assert len(pub.published) == 1


def test_apply_sem_gcp_project_falha_claro():
    fs, pub = FakeFirestoreClient(), FakePublisher()
    settings = shadow_settings(gcp_project="")
    with pytest.raises(RuntimeError, match="GCP_PROJECT"):
        shadow_commands.apply_command(
            _req(), TENANT, settings, publisher=pub, firestore=fs
        )


# ---------------------------------------------------------------------------
# command_result — leitura do ledger via lookup
# ---------------------------------------------------------------------------


def test_command_result_hit_reproduz_confirmacao_do_ledger():
    fs = FakeFirestoreClient()
    settings = shadow_settings()
    stored = _stored_response(version=3)
    _seed_lookup(fs, settings, TENANT, "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, TENANT, "act_synth01", "dev_synth01", KEY,
        {"place_id": "plc_synth01", "shift": "morning"}, stored,
    )

    resp = shadow_commands.command_result(
        uuid.UUID(KEY), TENANT, settings, firestore=fs
    )

    assert resp is not None
    assert resp.status == "applied"
    assert resp.event_id == uuid.UUID(stored["event_id"])
    assert resp.entity_id == "ses_synth01"
    assert resp.version == 3


def test_command_result_miss_sem_lookup():
    fs = FakeFirestoreClient()
    assert (
        shadow_commands.command_result(
            uuid.uuid4(), TENANT, shadow_settings(), firestore=fs
        )
        is None
    )


def test_command_result_lookup_sem_ledger_ainda_em_voo():
    fs = FakeFirestoreClient()
    settings = shadow_settings()
    _seed_lookup(fs, settings, TENANT, "act_synth01", "dev_synth01", KEY)
    assert (
        shadow_commands.command_result(
            uuid.UUID(KEY), TENANT, settings, firestore=fs
        )
        is None
    )


# ---------------------------------------------------------------------------
# router — dispatch backend=shadow
# ---------------------------------------------------------------------------


async def test_post_shadow_retorna_accepted_e_publica(shadow_client):
    client, fs, pub, settings = shadow_client
    resp = await client.post("/v1/commands", json=make_command())
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "accepted"
    assert body["event_id"] == str(NULL_EVENT_ID)
    # auth_mode=none -> tenant = default_tenant
    assert pub.published[0]["ordering_key"] == "jalapao#plc_synth01"


async def test_get_shadow_hit_e_miss(shadow_client):
    client, fs, pub, settings = shadow_client

    miss = await client.get(f"/v1/commands/{uuid.uuid4()}")
    assert miss.status_code == 404

    stored = _stored_response()
    _seed_lookup(fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY,
        {"place_id": "plc_synth01", "shift": "morning"}, stored,
    )
    hit = await client.get(f"/v1/commands/{KEY}")
    assert hit.status_code == 200
    assert hit.json()["event_id"] == stored["event_id"]
    assert hit.json()["status"] == "applied"


async def test_get_shadow_em_voo_e_404(shadow_client):
    client, fs, pub, settings = shadow_client
    _seed_lookup(fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY)
    resp = await client.get(f"/v1/commands/{KEY}")
    assert resp.status_code == 404  # ainda nao confirmado pela funcao


async def test_post_shadow_replay_tampered_422(shadow_client):
    client, fs, pub, settings = shadow_client
    original = make_command()
    _seed_lookup(fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY,
        original["payload"], _stored_response(),
    )
    tampered = make_command(
        payload={"place_id": "plc_synth01", "shift": "night"}
    )
    resp = await client.post("/v1/commands", json=tampered)
    assert resp.status_code == 422
    assert resp.json()["detail"]["code"] == "PAYLOAD_FINGERPRINT_MISMATCH"


async def test_post_shadow_replay_identico_duplicate(shadow_client):
    client, fs, pub, settings = shadow_client
    cmd = make_command()
    _seed_lookup(fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY)
    _seed_ledger(
        fs, settings, "jalapao", "act_synth01", "dev_synth01", KEY,
        cmd["payload"], _stored_response(),
    )
    resp = await client.post("/v1/commands", json=cmd)
    assert resp.status_code == 200
    assert resp.json()["status"] == "duplicate"


async def test_health_shadow_reporta_modo(shadow_client):
    client, *_ = shadow_client
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["db"] == "shadow"


# ---------------------------------------------------------------------------
# caminho postgres permanece intocado
# ---------------------------------------------------------------------------


async def test_postgres_nao_invoca_factories_shadow(client, monkeypatch):
    """backend default=postgres: factories GCP jamais sao chamadas."""

    def _boom(_settings):
        raise AssertionError("factory GCP chamada no backend postgres")

    monkeypatch.setattr(shadow_commands, "get_publisher_client", _boom)
    monkeypatch.setattr(shadow_commands, "get_firestore_client", _boom)

    resp = await client.post("/v1/commands", json=make_command())
    assert resp.status_code == 200
    assert resp.json()["status"] == "applied"
