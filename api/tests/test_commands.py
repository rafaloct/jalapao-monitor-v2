import uuid

from sqlalchemy import func, select

from app.models import Event
from tests.conftest import make_command

NULL_EVENT_ID = "00000000-0000-4000-8000-000000000000"


async def test_post_command_applied_persists_event(client, session_factory):
    resp = await client.post("/v1/commands", json=make_command())
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "applied"
    assert body["entity"] == "monitoring_session"
    assert body["version"] == 1
    assert body["error"] is None
    uuid.UUID(body["event_id"])
    uuid.UUID(body["entity_id"])

    async with session_factory() as session:
        count = await session.scalar(select(func.count()).select_from(Event))
    assert count == 1


async def test_post_command_duplicate_returns_original_confirmation(client):
    cmd = make_command()
    first = (await client.post("/v1/commands", json=cmd)).json()
    resp = await client.post("/v1/commands", json=cmd)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "duplicate"
    assert body["event_id"] == first["event_id"]
    assert body["entity_id"] == first["entity_id"]
    assert body["version"] == first["version"]


async def test_dedup_is_scoped_to_actor_and_device(client):
    cmd = make_command()
    (await client.post("/v1/commands", json=cmd)).json()
    # Mesma chave, outro device -> nao e duplicata (contrato: actor+device+key).
    other = make_command(device_id="dev_synth02")
    body = (await client.post("/v1/commands", json=other)).json()
    assert body["status"] == "applied"


async def test_get_command_result_replays_confirmation(client):
    cmd = make_command()
    first = (await client.post("/v1/commands", json=cmd)).json()
    resp = await client.get(f"/v1/commands/{cmd['idempotency_key']}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["event_id"] == first["event_id"]
    assert body["status"] == "applied"
    assert body["entity_id"] == first["entity_id"]


async def test_get_command_result_not_found(client):
    resp = await client.get(f"/v1/commands/{uuid.uuid4()}")
    assert resp.status_code == 404


async def test_entity_id_from_payload_ref(client):
    cmd = make_command(
        command="queue.enter",
        idempotency_key="2b3c4d5e-1001-4aaa-8bbb-dddddddddddd",
        payload={
            "group_ref": "grp_synth01",
            "place_id": "plc_synth01",
            "session_id": "ses_synth01",
            "pax_qty": 10,
            "source": "app_tablet",
        },
    )
    body = (await client.post("/v1/commands", json=cmd)).json()
    assert body["status"] == "applied"
    assert body["entity"] == "queue_entry"
    assert body["entity_id"] == "grp_synth01"


async def test_rejected_on_unsupported_schema_major(client, session_factory):
    resp = await client.post(
        "/v1/commands", json=make_command(schema_version="2.0.0")
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["error"]["code"] == "SCHEMA_VERSION_UNSUPPORTED"

    # Rejeicao nao persiste evento (monitoring-session.md §2).
    async with session_factory() as session:
        count = await session.scalar(select(func.count()).select_from(Event))
    assert count == 0


async def test_version_increments_per_entity(client):
    cmd = make_command(
        command="visit.arrive",
        idempotency_key="7a8b9c0d-1006-4aaa-8bbb-333333333333",
        payload={"visit_ref": "vis_synth01", "pax_qty": 8},
    )
    assert (await client.post("/v1/commands", json=cmd)).json()["version"] == 1
    second = make_command(
        command="visit.enter",
        idempotency_key="7a8b9c0d-2006-4aaa-8bbb-333333333333",
        payload={"visit_ref": "vis_synth01", "pax_qty": 8},
    )
    assert (await client.post("/v1/commands", json=second)).json()["version"] == 2


async def test_missing_field_is_422(client):
    cmd = make_command()
    del cmd["idempotency_key"]
    resp = await client.post("/v1/commands", json=cmd)
    assert resp.status_code == 422


async def test_extra_field_is_422(client):
    resp = await client.post(
        "/v1/commands", json=make_command(unexpected="boom")
    )
    assert resp.status_code == 422


async def test_bad_command_pattern_is_422(client):
    resp = await client.post(
        "/v1/commands", json=make_command(command="SessionOpen")
    )
    assert resp.status_code == 422
