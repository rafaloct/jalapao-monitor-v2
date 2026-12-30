"""R4 (#6) — conflitos de recibo na API v1.

Contrato: docs/contracts/receipt.md (§4.1 chave natural `linked_ref`,
§4.3 pagamento vinculado) e os exemplos
examples/receipt-issue.rejected-already-issued.json e
examples/receipt-void.rejected-payment-settled.json. Segunda emissao
para o mesmo `linked_ref` com documento ativo e `rejected` com
RECEIPT_ALREADY_ISSUED; `receipt.void` com pagamento ainda `settled`
(inclusive apos estorno parcial) e `rejected` com
PAYMENT_STILL_SETTLED — sem persistir evento nos dois casos. Apos
anular o documento, o `linked_ref` libera nova emissao; apos estorno
integral, o `void` aplica. Retry da propria emissao segue `duplicate`.

Dados sinteticos; cliente padrao autenticado como operador do local
sintetico (conftest).
"""

import uuid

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


def _queue_ticket(receipt_id="rcp_synth02", linked_ref="vis_synth07"):
    return {
        "receipt_id": receipt_id,
        "place_id": "plc_synth01",
        "session_id": "ses_synth01",
        "document_kind": "queue_ticket",
        "linked_ref": linked_ref,
        "pax_qty": 3,
        "channel": "walk_in",
        "ticket_label": "F-043",
        "payment": None,
        "source": "app_tablet",
    }


def _paid_receipt(receipt_id="rcp_synth01", payment_ref="pay_synth42"):
    return {
        "receipt_id": receipt_id,
        "place_id": "plc_synth01",
        "session_id": "ses_synth01",
        "document_kind": "receipt",
        "linked_ref": payment_ref,
        "pax_qty": 4,
        "channel": "walk_in",
        "ticket_label": "F-042",
        "payment": {
            "payment_ref": payment_ref,
            "method_ref": "pm_pix",
            "amount_cents": 12000,
            "currency": "BRL",
        },
        "source": "app_tablet",
    }


async def _settle(client, payment_ref="pay_synth42", amount_cents=12000):
    resp = await _post(
        client,
        "payment.settle",
        {
            "payment_ref": payment_ref,
            "place_id": "plc_synth01",
            "session_id": "ses_synth01",
            "linked_ref": "grp_synth01",
            "method_ref": "pm_pix",
            "amount_cents": amount_cents,
            "currency": "BRL",
            "channel": "walk_in",
            "source": "app_tablet",
        },
    )
    assert resp.json()["status"] == "applied"
    return resp


async def test_segunda_emissao_mesmo_linked_ref_espelha_exemplo(
    client, session_factory
):
    first = await _post(client, "receipt.issue", _queue_ticket())
    assert first.json()["status"] == "applied"
    assert first.json()["entity_id"] == "rcp_synth02"

    # Mesmo linked_ref, outra chave de idempotencia: conflito, nao
    # duplicate nem segunda emissao.
    resp = await _post(
        client,
        "receipt.issue",
        _queue_ticket(receipt_id="rcp_synth99"),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "receipt"
    assert body["entity_id"] == "rcp_synth02"
    assert body["version"] == 1
    assert body["error"]["code"] == "RECEIPT_ALREADY_ISSUED"
    assert body["error"]["message"] == (
        "Ja existe receipt ativo para o linked_ref informado"
    )
    assert body["error"]["details"] == {
        "existing_receipt_id": "rcp_synth02",
        "linked_ref": "vis_synth07",
    }
    # Rejeicao nao persiste evento.
    assert await _event_count(session_factory) == 1


async def test_retry_da_propria_emissao_e_duplicate(client):
    key = str(uuid.uuid4())
    payload = _queue_ticket()
    first = await _post(
        client, "receipt.issue", payload, idempotency_key=key
    )
    retry = await _post(
        client, "receipt.issue", payload, idempotency_key=key
    )
    assert first.json()["status"] == "applied"
    assert retry.json()["status"] == "duplicate"
    assert retry.json()["event_id"] == first.json()["event_id"]
    assert retry.json()["error"] is None


async def test_linked_ref_diferente_e_reemissao_apos_void_aplicam(client):
    await _post(client, "receipt.issue", _queue_ticket())

    other = await _post(
        client,
        "receipt.issue",
        _queue_ticket(receipt_id="rcp_synth03", linked_ref="vis_synth08"),
    )
    assert other.json()["status"] == "applied"

    # Documento anulado nao bloqueia: void + nova emissao e o caminho
    # do contrato para corrigir identidade/lastro (receipt.md §4.4).
    void = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth02", "reason": "senha emitida em duplicidade"},
    )
    assert void.json()["status"] == "applied"

    reissue = await _post(
        client, "receipt.issue", _queue_ticket(receipt_id="rcp_synth04")
    )
    assert reissue.json()["status"] == "applied"
    assert reissue.json()["entity_id"] == "rcp_synth04"


async def test_void_com_pagamento_settled_espelha_exemplo(
    client, session_factory
):
    await _settle(client)
    issue = await _post(client, "receipt.issue", _paid_receipt())
    assert issue.json()["status"] == "applied"
    # Reprint leva o documento a versao 2, como no exemplo do contrato.
    # place_id no payload: o contexto de auth resolve o escopo do
    # operador a partir do evento mais recente da entidade; sem ele, o
    # void seguinte cairia em 403 (limitacao pre-existente do router,
    # fora do escopo R4).
    reprint = await _post(
        client,
        "receipt.reprint",
        {
            "receipt_id": "rcp_synth01",
            "place_id": "plc_synth01",
            "reason": "papel atolado na primeira impressao",
        },
    )
    assert reprint.json()["status"] == "applied"
    assert reprint.json()["version"] == 2
    count_before = await _event_count(session_factory)

    key = str(uuid.uuid4())
    payload = {
        "receipt_id": "rcp_synth01",
        "reason": "erro operacional: pax informado 4, correto 2",
    }
    for _ in range(2):
        # Retry da tentativa rejeitada continua rejected (nada persistiu).
        resp = await _post(
            client, "receipt.void", payload, idempotency_key=key
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "rejected"
        assert body["event_id"] == NULL_EVENT_ID
        assert body["entity"] == "receipt"
        assert body["entity_id"] == "rcp_synth01"
        assert body["version"] == 2
        assert body["error"]["code"] == "PAYMENT_STILL_SETTLED"
        assert body["error"]["message"] == (
            "Pagamento vinculado ainda esta settled; estornar antes de "
            "anular o documento"
        )
        assert body["error"]["details"] == {
            "payment_ref": "pay_synth42",
            "payment_state": "settled",
        }
    assert await _event_count(session_factory) == count_before


async def test_void_apos_estorno_integral_aplica(client):
    await _settle(client)
    await _post(client, "receipt.issue", _paid_receipt())

    # Estorno sem amount_cents = saldo restante (integral).
    refund = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "reason": "erro operacional: estorno integral",
        },
    )
    assert refund.json()["status"] == "applied"

    void = await _post(
        client,
        "receipt.void",
        {
            "receipt_id": "rcp_synth01",
            "reason": "erro operacional: pagamento estornado",
        },
    )
    assert void.json()["status"] == "applied"
    assert void.json()["error"] is None


async def test_estorno_parcial_mantem_settled_ate_quitar(client):
    await _settle(client)
    await _post(client, "receipt.issue", _paid_receipt())

    partial = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "amount_cents": 3000,
            "reason": "cobranca a maior (sintetico)",
        },
    )
    assert partial.json()["status"] == "applied"

    blocked = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth01", "reason": "tentativa apos parcial"},
    )
    assert blocked.json()["status"] == "rejected"
    assert blocked.json()["error"]["code"] == "PAYMENT_STILL_SETTLED"

    rest = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "amount_cents": 9000,
            "reason": "restante do estorno (sintetico)",
        },
    )
    assert rest.json()["status"] == "applied"

    void = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth01", "reason": "pagamento quitado"},
    )
    assert void.json()["status"] == "applied"


async def test_void_sem_pagamento_vinculado_aplica(client):
    # queue_ticket/cortesia: payment null nao bloqueia a anulacao.
    await _post(client, "receipt.issue", _queue_ticket())
    void = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth02", "reason": "grupo desistiu da fila"},
    )
    assert void.json()["status"] == "applied"


async def test_void_com_payment_sem_historico_payment_bloqueia(client):
    # `payment` presente na emissao ja e pagamento confirmado pelo
    # contrato (receipt.md §2.1), mesmo sem evento payment.* nesta API.
    await _post(client, "receipt.issue", _paid_receipt())

    blocked = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth01", "reason": "tentativa sem estorno"},
    )
    assert blocked.json()["status"] == "rejected"
    assert blocked.json()["error"]["code"] == "PAYMENT_STILL_SETTLED"
    assert blocked.json()["error"]["details"] == {
        "payment_ref": "pay_synth42",
        "payment_state": "settled",
    }

    refund = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "reason": "estorno integral (sintetico)",
        },
    )
    assert refund.json()["status"] == "applied"

    void = await _post(
        client,
        "receipt.void",
        {"receipt_id": "rcp_synth01", "reason": "pagamento estornado"},
    )
    assert void.json()["status"] == "applied"
