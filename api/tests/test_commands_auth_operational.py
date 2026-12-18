"""T1/T2/T5 da ACCESS_MATRIX (#170): familias operacionais.

Operador (atr) e gerente (emp) executam apenas no proprio escopo;
agencia_guia apenas reservation.*/agency_arrival.* proprios (self, N5);
coordenador nao escreve operacional (leitura territorial); nenhum comando
e anonimo e a confirmacao GET so e reproduzida para o dono ou leitura
territorial. Tokens sinteticos, registrados apenas pelo hash.
"""

import uuid

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from app.auth import Principal, hash_token
from app.main import app
from app.models import Event
from app.routers.commands import get_token_registry
from tests.conftest import make_command

PLACE = "plc_synth01"
OTHER_PLACE = "plc_synth02"

PRINCIPALS = {
    "synth-token-operador": Principal("act_operador01", "operador", (PLACE,)),
    "synth-token-gerente": Principal("act_gerente01", "gerente", (PLACE,)),
    "synth-token-coordenador": Principal("act_coord01", "coordenador"),
    "synth-token-agencia": Principal("act_agencia01", "agencia_guia"),
    "synth-token-agencia2": Principal("act_agencia02", "agencia_guia"),
    "synth-token-turista": Principal("act_turista01", "turista"),
    "synth-token-admin": Principal("act_admin01", "admin"),
}
ACTORS = {token: p.actor_id for token, p in PRINCIPALS.items()}


@pytest_asyncio.fixture
async def op_client(client):
    registry = {
        hash_token(token): principal
        for token, principal in PRINCIPALS.items()
    }
    app.dependency_overrides[get_token_registry] = lambda: registry
    yield client
    app.dependency_overrides.pop(get_token_registry, None)


@pytest_asyncio.fixture
async def anon_client(op_client):
    # Sem header padrao do conftest: prova o caminho anonimo de verdade.
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport, base_url="http://test"
    ) as c:
        yield c


def _headers(token):
    return {"Authorization": f"Bearer {token}"} if token else {}


async def _post(client, token, command, payload, key=None):
    cmd = make_command(
        command=command,
        idempotency_key=key or str(uuid.uuid4()),
        actor_id=ACTORS[token],
        payload=payload,
    )
    return await client.post(
        "/v1/commands", json=cmd, headers=_headers(token)
    )


async def _event_count(session_factory):
    async with session_factory() as session:
        return await session.scalar(select(func.count()).select_from(Event))


async def test_operacional_sem_token_e_401_sem_efeito(
    anon_client, session_factory
):
    cmd = make_command(actor_id="act_operador01")
    resp = await anon_client.post("/v1/commands", json=cmd)
    assert resp.status_code == 401
    assert resp.json()["detail"]["code"] == "UNAUTHENTICATED"
    assert await _event_count(session_factory) == 0


async def test_t1_operador_no_escopo_e_fora_dele(op_client, session_factory):
    ok = await _post(
        op_client,
        "synth-token-operador",
        "visit.arrive",
        {"visit_ref": "vis_synth01", "place_id": PLACE, "pax_qty": 8},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "applied"

    fora = await _post(
        op_client,
        "synth-token-operador",
        "visit.arrive",
        {"visit_ref": "vis_synth02", "place_id": OTHER_PLACE, "pax_qty": 8},
    )
    assert fora.status_code == 403
    assert fora.json()["detail"]["code"] == "FORBIDDEN_PLACE"

    sem_place = await _post(
        op_client,
        "synth-token-operador",
        "visit.arrive",
        {"visit_ref": "vis_synth03", "pax_qty": 8},
    )
    assert sem_place.status_code == 403
    assert await _event_count(session_factory) == 1


async def test_t1_transicao_resolve_place_do_contexto(op_client):
    await _post(
        op_client,
        "synth-token-operador",
        "visit.arrive",
        {"visit_ref": "vis_synth01", "place_id": PLACE, "pax_qty": 8},
    )
    # visit.enter sem place_id: escopo vem do evento de criacao.
    resp = await _post(
        op_client,
        "synth-token-operador",
        "visit.enter",
        {"visit_ref": "vis_synth01", "pax_qty": 8},
    )
    assert resp.status_code == 200


async def test_t2_gerente_place_sem_status(op_client):
    ok = await _post(
        op_client,
        "synth-token-gerente",
        "place.update",
        {"place_id": PLACE, "name": "Local sintetico"},
    )
    assert ok.status_code == 200

    status = await _post(
        op_client,
        "synth-token-gerente",
        "place.update",
        {"place_id": PLACE, "status": "active"},
    )
    assert status.status_code == 403
    assert status.json()["detail"]["code"] == "FORBIDDEN_ROLE"


async def test_coordenador_e_turista_nao_escrevem_operacional(op_client):
    for token in ("synth-token-coordenador", "synth-token-turista"):
        resp = await _post(
            op_client,
            token,
            "session.open",
            {"place_id": PLACE, "shift": "morning"},
        )
        assert resp.status_code == 403, token


async def test_t5_agencia_so_reserva_propria(op_client):
    ok = await _post(
        op_client,
        "synth-token-agencia",
        "reservation.create",
        {"reservation_ref": "res_synth01", "place_id": OTHER_PLACE},
    )
    assert ok.status_code == 200

    # Outra agencia nao edita a reserva (N5): dono vem do contexto.
    alheia = await _post(
        op_client,
        "synth-token-agencia2",
        "reservation.check_in",
        {"reservation_ref": "res_synth01"},
    )
    assert alheia.status_code == 403
    assert alheia.json()["detail"]["code"] == "FORBIDDEN_SELF"

    # Nem executa familia operacional de campo.
    fila = await _post(
        op_client,
        "synth-token-agencia",
        "queue.enter",
        {"group_ref": "grp_synth01", "place_id": PLACE},
    )
    assert fila.status_code == 403


async def test_device_e_coordenador_admin(op_client):
    negado = await _post(
        op_client,
        "synth-token-operador",
        "device.register",
        {"device_ref": "dev_synth09", "place_id": PLACE},
    )
    assert negado.status_code == 403
    ok = await _post(
        op_client,
        "synth-token-coordenador",
        "device.register",
        {"device_ref": "dev_synth09", "place_id": OTHER_PLACE},
    )
    assert ok.status_code == 200


async def test_familia_desconhecida_recusada_ate_para_admin(op_client):
    resp = await _post(
        op_client,
        "synth-token-admin",
        "banana.split",
        {"place_id": PLACE},
    )
    assert resp.status_code == 403


async def test_get_confirmacao_exige_dono_ou_territorial(
    op_client, anon_client
):
    key = str(uuid.uuid4())
    created = await _post(
        op_client,
        "synth-token-operador",
        "session.open",
        {"place_id": PLACE, "shift": "morning"},
        key=key,
    )
    assert created.status_code == 200

    anon = await anon_client.get(f"/v1/commands/{key}")
    assert anon.status_code == 401

    dono = await op_client.get(
        f"/v1/commands/{key}", headers=_headers("synth-token-operador")
    )
    assert dono.status_code == 200
    assert dono.json()["event_id"] == created.json()["event_id"]

    # Outro principal sem leitura territorial: 404, sem confirmar a chave.
    outro = await op_client.get(
        f"/v1/commands/{key}", headers=_headers("synth-token-gerente")
    )
    assert outro.status_code == 404

    coord = await op_client.get(
        f"/v1/commands/{key}", headers=_headers("synth-token-coordenador")
    )
    assert coord.status_code == 200
