"""Paridade auth x targets e resolucao das familias do folio (R2, #11/#13).

Toda familia que a auth conhece como operacional ou de governanca
(``auth.OPERATIONAL_PREFIXES`` / ``auth.GOVERNANCE_COMMANDS``, mais
``place``/``device``) precisa resolver entidade canonica e ref natural em
``COMMAND_TARGETS`` — sem cair no fallback generico (``entity=prefixo``,
sem ref). Se uma familia nova entrar num lado so, este teste falha.

Familias administrativas (``auth.ADMIN_ONLY_PREFIXES``) ficam fora: nao ha
comando administrativo implementado no scaffold e a auth as recusa para
qualquer papel exceto ``admin``; ``actor`` ja consta em ``COMMAND_TARGETS``.
"""

import pytest

from app.auth import (
    DEVICE_PREFIX,
    GOVERNANCE_COMMANDS,
    OPERATIONAL_PREFIXES,
    PLACE_PREFIX,
)
from app.targets import COMMAND_TARGETS, resolve_target

AUTH_KNOWN_PREFIXES = (
    OPERATIONAL_PREFIXES
    | frozenset(GOVERNANCE_COMMANDS)
    | {PLACE_PREFIX, DEVICE_PREFIX}
)


def test_toda_familia_da_auth_resolve_em_targets():
    faltando = AUTH_KNOWN_PREFIXES - COMMAND_TARGETS.keys()
    assert not faltando, (
        f"familias conhecidas pela auth sem target canonico: "
        f"{sorted(faltando)}; adicione a COMMAND_TARGETS (entidade + ref "
        f"natural do contrato) ou remova da auth"
    )


@pytest.mark.parametrize("prefix", sorted(AUTH_KNOWN_PREFIXES))
def test_familia_da_auth_tem_ref_natural(prefix):
    entity, ref_fields = COMMAND_TARGETS[prefix]
    assert entity
    assert ref_fields, f"{prefix}: sem campo de ref natural"
    # A ref primaria resolve o entity_id, sem depender do fallback.
    assert resolve_target(f"{prefix}.probe", {ref_fields[0]: "ref_synth01"}) == (
        entity,
        "ref_synth01",
    )


@pytest.mark.parametrize(
    ("command", "payload", "expected"),
    [
        # folio.md §2: guest_folio, entity_id = folio_ref (payload tambem
        # carrega reservation_ref, que nao e a entidade do comando).
        (
            "folio.open",
            {"folio_ref": "fol_synth01", "reservation_ref": "res_synth07"},
            ("guest_folio", "fol_synth01"),
        ),
        ("folio.close", {"folio_ref": "fol_synth01"}, ("guest_folio", "fol_synth01")),
        # folio.md §3: folio_charge, entity_id = charge_ref; folio_ref e
        # destino, nao a entidade — a ref propria vence.
        (
            "charge.post",
            {"charge_ref": "chg_synth11", "folio_ref": "fol_synth01"},
            ("folio_charge", "chg_synth11"),
        ),
        ("charge.void", {"charge_ref": "chg_synth11"}, ("folio_charge", "chg_synth11")),
        # folio.md §4: meal_order, entity_id = order_ref.
        (
            "order.place",
            {"order_ref": "ord_synth03", "folio_ref": "fol_synth01"},
            ("meal_order", "ord_synth03"),
        ),
        ("order.fulfill", {"order_ref": "ord_synth03"}, ("meal_order", "ord_synth03")),
        # folio.md §5: nao ha entidade folio_settlement; o acerto e o
        # ciclo payment.* (linked_ref=fol_*), logo settlement resolve
        # para a serie do payment, nunca para uma entidade inventada.
        (
            "settlement.settle",
            {"payment_ref": "pay_synth01", "linked_ref": "fol_synth01"},
            ("payment", "pay_synth01"),
        ),
    ],
)
def test_familias_do_folio_resolvem_entidade_canonica(command, payload, expected):
    assert resolve_target(command, payload) == expected


def test_sem_ref_natural_entity_id_e_gerado_no_servidor():
    # Sem ref no payload, resolve_target devolve None e o servico gera o
    # entity_id (limitacao de scaffold declarada em targets.py).
    assert resolve_target("folio.open", {"place_id": "plc_synth01"}) == (
        "guest_folio",
        None,
    )
    assert resolve_target("charge.post", {"folio_ref": "fol_synth01"}) == (
        "folio_charge",
        None,
    )


def test_fallback_generico_inalterado_para_familia_desconhecida():
    assert resolve_target("desconhecida.probe", {"entity_id": "ent_synth01"}) == (
        "desconhecida",
        "ent_synth01",
    )
    assert resolve_target("desconhecida.probe", {}) == ("desconhecida", None)
