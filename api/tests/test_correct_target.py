"""R8 (epic #11): `*.correct` herda a serie do evento corrigido.

O payload de correcao traz `supersedes_event_id`, nao a ref natural da
entidade (docs/contracts/examples/session-correct.request.json). Sem a
resolucao no servico, a correcao recebia `entity_id` gerado e nascia
fora da serie da entidade, com `version` 1.
"""

import uuid

from tests.conftest import make_command


async def test_session_correct_inherits_entity_series(client):
    first = (await client.post("/v1/commands", json=make_command())).json()
    assert first["entity"] == "monitoring_session"
    assert first["version"] == 1

    correction = make_command(
        command="session.correct",
        idempotency_key="4d5e6f7a-bbbb-4ccc-9ddd-333333333333",
        payload={
            "supersedes_event_id": first["event_id"],
            "place_id": "plc_synth01",
            "field": "shift",
            "value": "afternoon",
            "reason": "turno digitado errado na abertura",
        },
    )
    body = (await client.post("/v1/commands", json=correction)).json()
    assert body["status"] == "applied"
    assert body["entity"] == "monitoring_session"
    assert body["entity_id"] == first["entity_id"]
    assert body["version"] == 2


async def test_queue_correct_inherits_natural_ref(client):
    entered = make_command(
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
    first = (await client.post("/v1/commands", json=entered)).json()
    assert first["entity_id"] == "grp_synth01"

    correction = make_command(
        command="queue.correct",
        idempotency_key="2b3c4d5e-2001-4aaa-8bbb-dddddddddddd",
        payload={
            "supersedes_event_id": first["event_id"],
            "place_id": "plc_synth01",
            "field": "pax_qty",
            "value": 12,
            "reason": "pax contado errado na entrada",
        },
    )
    body = (await client.post("/v1/commands", json=correction)).json()
    assert body["status"] == "applied"
    assert body["entity"] == "queue_entry"
    assert body["entity_id"] == "grp_synth01"
    assert body["version"] == 2


async def test_correct_of_other_entity_does_not_hijack_series(client):
    # session.correct apontando para evento de outra entidade nao entra
    # na serie dela: sem heranca, o scaffold gera o proprio entity_id.
    entered = make_command(
        command="queue.enter",
        idempotency_key="2b3c4d5e-3001-4aaa-8bbb-dddddddddddd",
        payload={
            "group_ref": "grp_synth02",
            "place_id": "plc_synth01",
            "session_id": "ses_synth01",
            "pax_qty": 4,
            "source": "app_tablet",
        },
    )
    first = (await client.post("/v1/commands", json=entered)).json()

    correction = make_command(
        command="session.correct",
        idempotency_key="4d5e6f7a-cccc-4ccc-9ddd-333333333333",
        payload={
            "supersedes_event_id": first["event_id"],
            "place_id": "plc_synth01",
            "field": "shift",
            "value": "afternoon",
            "reason": "referencia cruzada sintetica",
        },
    )
    body = (await client.post("/v1/commands", json=correction)).json()
    assert body["status"] == "applied"
    assert body["entity"] == "monitoring_session"
    assert body["entity_id"] != "grp_synth02"
    uuid.UUID(body["entity_id"])
    assert body["version"] == 1
