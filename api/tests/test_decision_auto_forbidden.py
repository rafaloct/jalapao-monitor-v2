"""R3 (#9) — AUTO_DECISION_FORBIDDEN na API v1.

Contrato: docs/contracts/incident-decision-events.md (§1.3, §3) e o
exemplo examples/incident-decision-decision-record.
rejected-auto-forbidden.json. Decisao territorial exige ator humano:
`decision.record`/`decision.supersede` com `payload.source` em
`sensor`/`public_token` sao `rejected` sem persistir evento; fontes
humanas (`hub`/`api`/`app_tablet`/`import`), payload sem `source` e os
demais comandos seguem inalterados.

Dados sinteticos; cliente autenticado como coordenador (papel que a
matriz de acesso autoriza a emitir `decision.*`).
"""

import uuid

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from app.auth import Principal, hash_token
from app.main import app
from app.models import Event
from app.routers.commands import get_token_registry
from tests.conftest import make_command

NULL_EVENT_ID = "00000000-0000-4000-8000-000000000000"
TOKEN = "synth-token-coordenador-r3"
ACTOR = "act_coord01"


@pytest_asyncio.fixture
async def coord_client(client):
    registry = {hash_token(TOKEN): Principal(ACTOR, "coordenador")}
    app.dependency_overrides[get_token_registry] = lambda: registry
    yield client
    app.dependency_overrides.pop(get_token_registry, None)


async def _post(client, command, payload, idempotency_key=None):
    cmd = make_command(
        command=command,
        idempotency_key=idempotency_key or str(uuid.uuid4()),
        actor_id=ACTOR,
        payload=payload,
    )
    return await client.post(
        "/v1/commands",
        json=cmd,
        headers={"Authorization": f"Bearer {TOKEN}"},
    )


async def _event_count(session_factory):
    async with session_factory() as session:
        return await session.scalar(select(func.count()).select_from(Event))


async def test_record_sensor_espelha_exemplo_do_contrato(
    coord_client, session_factory
):
    resp = await _post(
        coord_client,
        "decision.record",
        {
            "decision_ref": "dec_synth02",
            "scope": "place",
            "place_id": "plc_synth01",
            "kind": "limit_change",
            "source": "sensor",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "decision_log"
    assert body["entity_id"] == "dec_synth02"
    assert body["version"] == 1
    assert body["error"]["code"] == "AUTO_DECISION_FORBIDDEN"
    assert body["error"]["message"] == (
        "Decisoes exigem ator humano autenticado; fontes automaticas "
        "ou sensores sao proibidos."
    )
    assert body["error"]["details"] == {
        "source": "sensor",
        "kind": "limit_change",
    }
    # Rejeicao nao persiste evento.
    assert await _event_count(session_factory) == 0


@pytest.mark.parametrize("command", ["decision.record", "decision.supersede"])
@pytest.mark.parametrize("source", ["sensor", "public_token"])
async def test_fontes_automaticas_rejeitadas_sem_persistir(
    coord_client, session_factory, command, source
):
    resp = await _post(
        coord_client,
        command,
        {"decision_ref": "dec_synth10", "source": source},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "decision_log"
    assert body["entity_id"] == "dec_synth10"
    assert body["error"]["code"] == "AUTO_DECISION_FORBIDDEN"
    assert body["error"]["details"] == {"source": source}
    assert await _event_count(session_factory) == 0


async def test_retry_da_tentativa_automatica_continua_rejected(
    coord_client, session_factory
):
    # Nada foi persistido, entao o retry nao vira `duplicate`.
    key = str(uuid.uuid4())
    payload = {"decision_ref": "dec_synth11", "source": "sensor"}
    for _ in range(2):
        resp = await _post(
            coord_client, "decision.record", payload, idempotency_key=key
        )
        assert resp.json()["status"] == "rejected"
        assert resp.json()["error"]["code"] == "AUTO_DECISION_FORBIDDEN"
    assert await _event_count(session_factory) == 0


@pytest.mark.parametrize(
    "source", ["hub", "api", "app_tablet", "import", None]
)
async def test_fontes_humanas_e_sem_source_aplicam(coord_client, source):
    payload = {
        "decision_ref": f"dec_synth_{source or 'sem_source'}",
        "scope": "territory",
        "place_id": None,
        "kind": "temporary_closure",
    }
    if source is not None:
        payload["source"] = source
    resp = await _post(coord_client, "decision.record", payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "applied"
    assert body["entity"] == "decision_log"
    assert body["error"] is None


async def test_supersede_fonte_humana_aplica(coord_client):
    resp = await _post(
        coord_client,
        "decision.supersede",
        {
            "decision_ref": "dec_synth12",
            "superseded_by_decision_ref": "dec_synth13",
            "reason": "Reabertura verificada em campo (sintetico).",
            "source": "hub",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "applied"


async def test_outro_comando_com_source_sensor_inalterado(coord_client):
    # O guarda e so de decisao: relato de incidente vindo de sensor
    # continua sendo aceito como antes.
    resp = await _post(
        coord_client,
        "incident.report",
        {
            "incident_ref": "inc_synth10",
            "place_id": "plc_synth01",
            "source": "sensor",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "applied"
    assert body["entity"] == "incident"
