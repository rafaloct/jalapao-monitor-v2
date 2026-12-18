"""Exemplos de contrato validados contra o envelope da API v1.

Os exemplos em ``docs/contracts/examples/`` sao a evidencia executavel dos
contratos dos epicos #6 (recibo/pagamento/impressao), #9 (incidente/decisao)
e #11 (eventos canonicos). Ate aqui nenhum teste os lia: um exemplo podia
divergir do envelope (``docs/contracts/schema/command-envelope.schema.json``,
espelhado por ``app.schemas``) sem quebrar nada.

Este teste e somente leitura sobre os exemplos: nao implementa maquina de
estados nem valida semantica de payload por comando (pre-condicoes e
transicoes seguem escopo das tarefas de implementacao, ver
``app.targets``). Ele fixa o que ja e verdade na main:

- todo ``*.request.json`` valida como ``CommandRequest`` e todo outro
  exemplo valida como ``CommandResponse``;
- toda familia de comando dos exemplos e conhecida por
  ``COMMAND_TARGETS`` (sem cair no fallback generico de entidade);
- ``rejected`` sempre carrega ``error`` e o ``event_id`` nulo (nenhum
  evento persistido, monitoring-session.md §2); ``applied``/``duplicate``
  nunca carregam ``error``;
- o conjunto nao encolhe em silencio: contagens minimas por status.
"""

import json
from pathlib import Path

import pytest

from app.schemas import CommandRequest, CommandResponse
from app.services.commands import NULL_EVENT_ID
from app.targets import COMMAND_TARGETS, resolve_target

EXAMPLES_DIR = (
    Path(__file__).resolve().parents[2] / "docs" / "contracts" / "examples"
)
EXAMPLES = sorted(EXAMPLES_DIR.glob("*.json"))
REQUESTS = [p for p in EXAMPLES if p.name.endswith(".request.json")]
RESPONSES = [p for p in EXAMPLES if not p.name.endswith(".request.json")]


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_examples_dir_is_populated():
    # Piso, nao teto: exemplos novos entram sem editar este teste, mas
    # apagar/renomear em massa (ou mover o diretorio) falha alto.
    assert len(REQUESTS) >= 30
    assert len(RESPONSES) >= 42


@pytest.mark.parametrize("path", REQUESTS, ids=lambda p: p.name)
def test_request_example_matches_envelope(path):
    req = CommandRequest.model_validate(_load(path))
    prefix = req.command.split(".", 1)[0]
    assert prefix in COMMAND_TARGETS, (
        f"{path.name}: familia {prefix!r} fora de COMMAND_TARGETS; "
        "o scaffold cairia no fallback generico de entidade"
    )
    entity, _entity_id = resolve_target(req.command, req.payload)
    assert entity == COMMAND_TARGETS[prefix][0]


@pytest.mark.parametrize("path", RESPONSES, ids=lambda p: p.name)
def test_response_example_matches_envelope(path):
    resp = CommandResponse.model_validate(_load(path))
    if resp.status == "rejected":
        assert resp.error is not None
        assert resp.event_id == NULL_EVENT_ID
    else:
        assert resp.error is None
        assert resp.event_id != NULL_EVENT_ID


def test_response_examples_cover_all_statuses():
    statuses = {
        CommandResponse.model_validate(_load(p)).status for p in RESPONSES
    }
    assert statuses == {"applied", "duplicate", "rejected"}
