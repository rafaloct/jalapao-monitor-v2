"""T11/T12 da ACCESS_MATRIX emendada (#170, PR #340).

T11: coordenador e admin executam comandos territoriais de manutencao,
incidente/decisao e workflow (com decision_ref quando exigido); coordenador
nao altera administracao backend nem fecha sem decision_ref.
T12: gerente tentando temporary_closure/workflow.close e operador tentando
workflow.* sao recusados (FORBIDDEN_ROLE) sem efeito colateral.

Tokens sao sinteticos e registrados apenas pelo hash, como em producao.
"""

import uuid

import pytest_asyncio
from sqlalchemy import func, select

from app.auth import Principal, hash_token
from app.main import app
from app.models import Event
from app.routers.commands import get_token_registry
from tests.conftest import make_command

PLACE = "plc_synth01"
OTHER_PLACE = "plc_synth02"

PRINCIPALS = {
    # token sintetico -> principal registrado (actor, papel, escopo)
    "synth-token-coordenador": Principal("act_coord01", "coordenador"),
    "synth-token-admin": Principal("act_admin01", "admin"),
    "synth-token-gerente": Principal("act_gerente01", "gerente", (PLACE,)),
    "synth-token-operador": Principal("act_operador01", "operador", (PLACE,)),
    "synth-token-pesquisador": Principal("act_pesq01", "pesquisador"),
}


@pytest_asyncio.fixture
async def auth_client(client):
    registry = {
        hash_token(token): principal
        for token, principal in PRINCIPALS.items()
    }
    app.dependency_overrides[get_token_registry] = lambda: registry
    yield client
    app.dependency_overrides.pop(get_token_registry, None)


def _headers(token):
    return {"Authorization": f"Bearer {token}"} if token else {}


async def _post(client, token, actor_id, command, payload):
    cmd = make_command(
        command=command,
        idempotency_key=str(uuid.uuid4()),
        actor_id=actor_id,
        payload=payload,
    )
    return await client.post(
        "/v1/commands", json=cmd, headers=_headers(token)
    )


async def _event_count(session_factory):
    async with session_factory() as session:
        return await session.scalar(select(func.count()).select_from(Event))


# --- T11: escrita territorial coordenador + admin -------------------------


async def test_t11_coordenador_executa_governanca_territorial(auth_client):
    cases = [
        (
            "maintenance.create",
            {"task_ref": "mnt_synth01", "place_id": OTHER_PLACE},
            "maintenance_task",
            "mnt_synth01",
        ),
        (
            "incident.report",
            {"incident_ref": "inc_synth01", "place_id": OTHER_PLACE},
            "incident",
            "inc_synth01",
        ),
        (
            "decision.record",
            {
                "decision_ref": "dec_synth01",
                "scope": "territory",
                "place_id": None,
                "kind": "temporary_closure",
            },
            "decision_log",
            "dec_synth01",
        ),
        (
            "workflow.close",
            {
                "place_id": OTHER_PLACE,
                "decision_ref": "dec_synth01",
            },
            "place_closure_workflow",
            None,  # entity_id gerado: payload nao traz workflow_id
        ),
    ]
    for command, payload, entity, entity_id in cases:
        resp = await _post(
            auth_client,
            "synth-token-coordenador",
            "act_coord01",
            command,
            payload,
        )
        assert resp.status_code == 200, (command, resp.text)
        body = resp.json()
        assert body["status"] == "applied", command
        assert body["entity"] == entity, command
        if entity_id is not None:
            assert body["entity_id"] == entity_id, command


async def test_t11_admin_executa_governanca_territorial(auth_client):
    resp = await _post(
        auth_client,
        "synth-token-admin",
        "act_admin01",
        "workflow.reopen",
        {"place_id": OTHER_PLACE, "decision_ref": "dec_synth02"},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "applied"


async def test_t11_coordenador_sem_decision_ref_nao_fecha(
    auth_client, session_factory
):
    resp = await _post(
        auth_client,
        "synth-token-coordenador",
        "act_coord01",
        "workflow.close",
        {"place_id": PLACE},
    )
    assert resp.status_code == 409
    assert resp.json()["detail"]["code"] == "WORKFLOW_MISSING_DECISION"
    assert await _event_count(session_factory) == 0


async def test_t11_coordenador_nao_administra_backend(
    auth_client, session_factory
):
    resp = await _post(
        auth_client,
        "synth-token-coordenador",
        "act_coord01",
        "admin.update_rules",
        {"place_id": PLACE},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"]["code"] == "FORBIDDEN_ROLE"
    assert await _event_count(session_factory) == 0


async def test_t11_governanca_sem_token_ou_token_invalido(
    auth_client, session_factory
):
    payload = {"task_ref": "mnt_synth09", "place_id": PLACE}
    sem_token = await _post(
        auth_client, None, "act_coord01", "maintenance.create", payload
    )
    assert sem_token.status_code == 401
    assert sem_token.json()["detail"]["code"] == "UNAUTHENTICATED"

    invalido = await _post(
        auth_client,
        "synth-token-inexistente",
        "act_coord01",
        "maintenance.create",
        payload,
    )
    assert invalido.status_code == 401
    assert await _event_count(session_factory) == 0


async def test_t11_actor_id_divergente_do_token(auth_client, session_factory):
    resp = await _post(
        auth_client,
        "synth-token-coordenador",
        "act_outro",
        "maintenance.create",
        {"task_ref": "mnt_synth10", "place_id": PLACE},
    )
    assert resp.status_code == 403
    assert resp.json()["detail"]["code"] == "ACTOR_MISMATCH"
    assert await _event_count(session_factory) == 0


# --- T12: gerente/operador recusados sem efeito colateral -----------------


async def test_t12_gerente_nao_decide_fechamento_nem_fecha_workflow(
    auth_client, session_factory
):
    decisao = await _post(
        auth_client,
        "synth-token-gerente",
        "act_gerente01",
        "decision.record",
        {
            "decision_ref": "dec_synth03",
            "scope": "place",
            "place_id": PLACE,
            "kind": "temporary_closure",
        },
    )
    assert decisao.status_code == 403
    assert decisao.json()["detail"]["code"] == "FORBIDDEN_ROLE"

    fechamento = await _post(
        auth_client,
        "synth-token-gerente",
        "act_gerente01",
        "workflow.close",
        {"place_id": PLACE, "decision_ref": "dec_synth03"},
    )
    assert fechamento.status_code == 403
    assert fechamento.json()["detail"]["code"] == "FORBIDDEN_ROLE"
    assert await _event_count(session_factory) == 0


async def test_t12_operador_nao_emite_workflow_nem_decision(
    auth_client, session_factory
):
    for command, payload in [
        ("workflow.pause", {"place_id": PLACE}),
        (
            "decision.record",
            {
                "decision_ref": "dec_synth04",
                "scope": "place",
                "place_id": PLACE,
                "kind": "limit_change",
            },
        ),
        ("maintenance.verify", {"task_ref": "mnt_synth01", "place_id": PLACE}),
    ]:
        resp = await _post(
            auth_client,
            "synth-token-operador",
            "act_operador01",
            command,
            payload,
        )
        assert resp.status_code == 403, command
        assert resp.json()["detail"]["code"] == "FORBIDDEN_ROLE", command
    assert await _event_count(session_factory) == 0


async def test_t12_escopo_emp_atr_e_papel_sem_escrita(
    auth_client, session_factory
):
    # Gerente fora do proprio empreendimento: FORBIDDEN_PLACE.
    fora = await _post(
        auth_client,
        "synth-token-gerente",
        "act_gerente01",
        "maintenance.create",
        {"task_ref": "mnt_synth11", "place_id": OTHER_PLACE},
    )
    assert fora.status_code == 403
    assert fora.json()["detail"]["code"] == "FORBIDDEN_PLACE"

    # Pesquisador nao escreve governanca.
    pesquisa = await _post(
        auth_client,
        "synth-token-pesquisador",
        "act_pesq01",
        "incident.report",
        {"incident_ref": "inc_synth02", "place_id": PLACE},
    )
    assert pesquisa.status_code == 403
    assert pesquisa.json()["detail"]["code"] == "FORBIDDEN_ROLE"
    assert await _event_count(session_factory) == 0


async def test_t12_fronteiras_positivas_emp_atr(auth_client):
    # Gerente decide limit_change no proprio emp; operador reporta no atr.
    decisao = await _post(
        auth_client,
        "synth-token-gerente",
        "act_gerente01",
        "decision.record",
        {
            "decision_ref": "dec_synth05",
            "scope": "place",
            "place_id": PLACE,
            "kind": "limit_change",
        },
    )
    assert decisao.status_code == 200
    assert decisao.json()["status"] == "applied"

    incidente = await _post(
        auth_client,
        "synth-token-operador",
        "act_operador01",
        "incident.report",
        {"incident_ref": "inc_synth03", "place_id": PLACE},
    )
    assert incidente.status_code == 200
    assert incidente.json()["status"] == "applied"
