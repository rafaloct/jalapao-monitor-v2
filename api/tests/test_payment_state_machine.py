"""Maquina de estados do pagamento (#6) — terminais nao ressuscitam.

Contrato: docs/contracts/payment-print-events.md §4.1/§5. Antes deste
guarda, so estorno excedente e void de `settled` eram rejeitados:
um segundo `payment.settle` apos o estorno integral devolvia o
pagamento a `settled` (o snapshot zerava o estornado) e o mesmo valor
podia ser estornado de novo; `payment.authorize` sobre pagamento
confirmado o devolvia a `authorized`, abrindo `payment.void` sobre
dinheiro confirmado; estorno sobre `authorized`/`voided` e segundo
estorno integral (amount omitido) aplicavam. Verbos no passado sao
eventos em cascata, nao comandos — enviados como comando, nao podem
ser via de bypass. `amount_cents` explicito invalido nao pode virar
"omitido" (= saldo restante) no estorno.

Dados sinteticos; cliente padrao autenticado como operador do local
sintetico (conftest), `place_id` em todos os payloads.
"""

import uuid

import pytest
from sqlalchemy import func, select

from app.models import Event
from tests.conftest import make_command

NULL_EVENT_ID = "00000000-0000-4000-8000-000000000000"


async def _post(client, command, payload, idempotency_key=None):
    cmd = make_command(
        command=command,
        idempotency_key=idempotency_key or str(uuid.uuid4()),
        payload=payload,
    )
    return await client.post("/v1/commands", json=cmd)


async def _event_count(session_factory):
    async with session_factory() as session:
        return await session.scalar(select(func.count()).select_from(Event))


def _payload(payment_ref="pay_synth60", amount_cents=8000):
    return {
        "payment_ref": payment_ref,
        "place_id": "plc_synth01",
        "session_id": "ses_synth01",
        "linked_ref": "grp_synth01",
        "method_ref": "pm_pix",
        "amount_cents": amount_cents,
        "currency": "BRL",
        "channel": "walk_in",
        "source": "app_tablet",
    }


def _transition(payment_ref="pay_synth60", **extra):
    return {"payment_ref": payment_ref, "place_id": "plc_synth01", **extra}


def _assert_rejected(resp, code, payment_state=None):
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "payment"
    assert body["error"]["code"] == code
    if payment_state is not None:
        assert body["error"]["details"]["payment_state"] == payment_state
    return body


async def test_refunded_e_terminal_e_nao_estorna_duas_vezes(
    client, session_factory
):
    settle = await _post(client, "payment.settle", _payload())
    assert settle.json()["status"] == "applied"
    refund = await _post(
        client, "payment.refund", _transition(reason="integral (sintetico)")
    )
    assert refund.json()["status"] == "applied"
    assert refund.json()["version"] == 2
    count_before = await _event_count(session_factory)

    # Ressurreicao: settle/authorize sobre refunded nao aplicam.
    _assert_rejected(
        await _post(client, "payment.settle", _payload()),
        "PAYMENT_INVALID_STATE",
        "refunded",
    )
    _assert_rejected(
        await _post(client, "payment.authorize", _payload()),
        "PAYMENT_REF_ALREADY_EXISTS",
        "refunded",
    )
    # Segundo estorno integral (amount omitido) e void tambem nao.
    _assert_rejected(
        await _post(
            client,
            "payment.refund",
            _transition(reason="segundo integral (sintetico)"),
        ),
        "PAYMENT_NOT_SETTLED",
        "refunded",
    )
    _assert_rejected(
        await _post(
            client, "payment.void", _transition(reason="void tardio")
        ),
        "PAYMENT_INVALID_STATE",
        "refunded",
    )
    # Evento no passado como comando nao e bypass do guarda.
    _assert_rejected(
        await _post(client, "payment.settled", _payload()),
        "PAYMENT_INVALID_STATE",
        "refunded",
    )
    _assert_rejected(
        await _post(
            client, "payment.refunded", _transition(amount_cents=8000)
        ),
        # Centavo alem do total segue o exemplo REFUND_EXCEEDS_AMOUNT.
        "REFUND_EXCEEDS_AMOUNT",
    )
    assert await _event_count(session_factory) == count_before


async def test_authorized_so_settle_ou_void(client, session_factory):
    authorize = await _post(
        client, "payment.authorize", _payload("pay_synth61")
    )
    assert authorize.json()["status"] == "applied"

    # Reautorizar a mesma chave natural e estornar autorizado nao.
    _assert_rejected(
        await _post(client, "payment.authorize", _payload("pay_synth61")),
        "PAYMENT_REF_ALREADY_EXISTS",
        "authorized",
    )
    _assert_rejected(
        await _post(
            client,
            "payment.refund",
            _transition("pay_synth61", amount_cents=1000, reason="cedo"),
        ),
        "PAYMENT_NOT_SETTLED",
        "authorized",
    )

    void = await _post(
        client,
        "payment.void",
        _transition("pay_synth61", reason="PIX nao confirmado"),
    )
    assert void.json()["status"] == "applied"
    count_before = await _event_count(session_factory)

    # voided e terminal: nada ressuscita nem estorna depois dele.
    _assert_rejected(
        await _post(client, "payment.settle", _payload("pay_synth61")),
        "PAYMENT_INVALID_STATE",
        "voided",
    )
    _assert_rejected(
        await _post(
            client,
            "payment.refund",
            _transition("pay_synth61", reason="apos void"),
        ),
        "PAYMENT_NOT_SETTLED",
        "voided",
    )
    _assert_rejected(
        await _post(
            client,
            "payment.void",
            _transition("pay_synth61", reason="void de novo"),
        ),
        "PAYMENT_INVALID_STATE",
        "voided",
    )
    assert await _event_count(session_factory) == count_before


async def test_settled_nao_reautoriza_nem_resettle_e_parcial_segue(
    client, session_factory
):
    authorize = await _post(
        client, "payment.authorize", _payload("pay_synth62")
    )
    assert authorize.json()["status"] == "applied"
    settle = await _post(
        client, "payment.settle", _transition("pay_synth62")
    )
    assert settle.json()["status"] == "applied"
    assert settle.json()["version"] == 2

    _assert_rejected(
        await _post(client, "payment.authorize", _payload("pay_synth62")),
        "PAYMENT_REF_ALREADY_EXISTS",
        "settled",
    )
    _assert_rejected(
        await _post(client, "payment.settle", _payload("pay_synth62")),
        "PAYMENT_INVALID_STATE",
        "settled",
    )

    # Caminho legitimo preservado: parcial mantem settled, resto quita.
    partial = await _post(
        client,
        "payment.refund",
        _transition("pay_synth62", amount_cents=3000, reason="parcial"),
    )
    assert partial.json()["status"] == "applied"
    rest = await _post(
        client,
        "payment.refund",
        _transition("pay_synth62", amount_cents=5000, reason="restante"),
    )
    assert rest.json()["status"] == "applied"
    assert rest.json()["version"] == 4


@pytest.mark.parametrize("bad_amount", [-8000, 0, "8000", 80.5, True])
async def test_amount_invalido_nao_vira_estorno_integral(
    client, session_factory, bad_amount
):
    settle = await _post(client, "payment.settle", _payload("pay_synth63"))
    assert settle.json()["status"] == "applied"
    count_before = await _event_count(session_factory)

    resp = await _post(
        client,
        "payment.refund",
        _transition(
            "pay_synth63", amount_cents=bad_amount, reason="malformado"
        ),
    )
    body = _assert_rejected(resp, "INVALID_AMOUNT_CENTS")
    assert body["error"]["details"] == {
        "payment_ref": "pay_synth63",
        "amount_cents": bad_amount,
    }
    assert await _event_count(session_factory) == count_before

    # O pagamento segue settled e estornavel pelo valor certo.
    refund = await _post(
        client,
        "payment.refund",
        _transition("pay_synth63", amount_cents=8000, reason="correto"),
    )
    assert refund.json()["status"] == "applied"


async def test_amount_invalido_na_criacao_rejeita_sem_persistir(
    client, session_factory
):
    for command in ("payment.authorize", "payment.settle"):
        resp = await _post(
            client, command, _payload("pay_synth64", amount_cents=-1)
        )
        _assert_rejected(resp, "INVALID_AMOUNT_CENTS")
    assert await _event_count(session_factory) == 0
