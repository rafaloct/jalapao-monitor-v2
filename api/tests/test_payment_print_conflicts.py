"""R5 (#6) — conflitos payment/print na API v1.

Contrato: docs/contracts/payment-print-events.md (§4 maquinas de
estado, §5.3/§5.4, §6.1-§6.3) e os exemplos
examples/payment-print-*.rejected-*.json. Estorno acima do saldo
restante e `rejected` com REFUND_EXCEEDS_AMOUNT; `payment.void` de
pagamento `settled` com PAYMENT_ALREADY_SETTLED; reporte
(`print.complete`/`print.fail`) sobre job terminal com
PRINT_JOB_TERMINAL; `print.request` de documento anulado com
PRINT_DOCUMENT_VOIDED — sem persistir evento nos quatro casos, com
estado derivado do historico de eventos da entidade. Retry do
comando aplicado segue `duplicate`; retry da tentativa rejeitada
segue `rejected`.

Dados sinteticos; cliente padrao autenticado como operador do local
sintetico (conftest). `place_id` vai nos payloads de transicao: o
contexto de auth resolve o escopo do operador a partir do evento
mais recente da entidade e, sem ele, o comando seguinte cairia em
403 antes de chegar ao servico (limitacao pre-existente do router,
fora do escopo R5 — mesma ressalva do R4).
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


def _payment_payload(payment_ref="pay_synth42", amount_cents=12000):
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


async def test_estorno_excedente_espelha_exemplo(client, session_factory):
    # Settle imediato de 8000 + estorno parcial de 3000 (v2), como na
    # narrativa dos exemplos payment-print-payment-*.
    settle = await _post(
        client,
        "payment.settle",
        _payment_payload("pay_synth43", 8000),
    )
    assert settle.json()["status"] == "applied"
    assert settle.json()["version"] == 1
    partial = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth43",
            "place_id": "plc_synth01",
            "amount_cents": 3000,
            "reason": "cobranca a maior (sintetico)",
        },
    )
    assert partial.json()["status"] == "applied"
    assert partial.json()["version"] == 2
    count_before = await _event_count(session_factory)

    key = str(uuid.uuid4())
    payload = {
        "payment_ref": "pay_synth43",
        "place_id": "plc_synth01",
        "amount_cents": 6000,
        "reason": "tentativa acima do saldo (sintetico)",
    }
    for _ in range(2):
        # Retry da tentativa rejeitada continua rejected (nada persistiu).
        resp = await _post(
            client, "payment.refund", payload, idempotency_key=key
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "rejected"
        assert body["event_id"] == NULL_EVENT_ID
        assert body["entity"] == "payment"
        assert body["entity_id"] == "pay_synth43"
        assert body["version"] == 2
        assert body["error"]["code"] == "REFUND_EXCEEDS_AMOUNT"
        assert body["error"]["message"] == (
            "Estorno excede o saldo restante do pagamento"
        )
        assert body["error"]["details"] == {
            "payment_ref": "pay_synth43",
            "amount_cents": 8000,
            "refunded_amount_cents": 3000,
            "requested_cents": 6000,
        }
    assert await _event_count(session_factory) == count_before

    # Saldo exato restante aplica e quita; qualquer centavo a mais
    # depois disso volta a exceder (saldo zero).
    rest = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth43",
            "place_id": "plc_synth01",
            "amount_cents": 5000,
            "reason": "restante do estorno (sintetico)",
        },
    )
    assert rest.json()["status"] == "applied"
    assert rest.json()["version"] == 3

    over = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth43",
            "place_id": "plc_synth01",
            "amount_cents": 1,
            "reason": "alem do total (sintetico)",
        },
    )
    assert over.json()["status"] == "rejected"
    assert over.json()["error"]["code"] == "REFUND_EXCEEDS_AMOUNT"
    assert over.json()["error"]["details"] == {
        "payment_ref": "pay_synth43",
        "amount_cents": 8000,
        "refunded_amount_cents": 8000,
        "requested_cents": 1,
    }
    assert over.json()["version"] == 3


async def test_void_de_settled_espelha_exemplo_e_authorized_aplica(
    client, session_factory
):
    authorize = await _post(
        client, "payment.authorize", _payment_payload()
    )
    assert authorize.json()["status"] == "applied"
    settle = await _post(
        client,
        "payment.settle",
        {"payment_ref": "pay_synth42", "place_id": "plc_synth01"},
    )
    assert settle.json()["status"] == "applied"
    assert settle.json()["version"] == 2
    count_before = await _event_count(session_factory)

    resp = await _post(
        client,
        "payment.void",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "reason": "tentativa de void em confirmado (sintetico)",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "payment"
    assert body["entity_id"] == "pay_synth42"
    assert body["version"] == 2
    assert body["error"]["code"] == "PAYMENT_ALREADY_SETTLED"
    assert body["error"]["message"] == (
        "Pagamento confirmado nao pode ser anulado por void; "
        "usar payment.refund"
    )
    assert body["error"]["details"] == {
        "payment_ref": "pay_synth42",
        "payment_state": "settled",
    }
    assert await _event_count(session_factory) == count_before

    # Estorno parcial mantem `settled`: void segue rejeitado.
    partial = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "amount_cents": 3000,
            "reason": "parcial (sintetico)",
        },
    )
    assert partial.json()["status"] == "applied"
    blocked = await _post(
        client,
        "payment.void",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
            "reason": "void apos parcial (sintetico)",
        },
    )
    assert blocked.json()["status"] == "rejected"
    assert blocked.json()["error"]["code"] == "PAYMENT_ALREADY_SETTLED"

    # Autorizacao nao confirmada anula por void (exemplo pay_synth44).
    await _post(
        client,
        "payment.authorize",
        _payment_payload("pay_synth44", 8000),
    )
    void = await _post(
        client,
        "payment.void",
        {
            "payment_ref": "pay_synth44",
            "place_id": "plc_synth01",
            "reason": "PIX nao confirmado pelo cliente — desistencia",
        },
    )
    assert void.json()["status"] == "applied"
    assert void.json()["version"] == 2


async def test_reporte_sobre_job_terminal_espelha_exemplo(
    client, session_factory
):
    request = await _post(
        client,
        "print.request",
        {
            "print_ref": "prj_synth02",
            "place_id": "plc_synth01",
            "document_kind": "receipt",
            "linked_ref": "rcp_synth01",
            "printer_ref": "prn_synth01",
            "session_id": "ses_synth01",
            "source": "app_tablet",
        },
    )
    assert request.json()["status"] == "applied"
    assert request.json()["entity"] == "print_job"
    assert request.json()["version"] == 1

    key = str(uuid.uuid4())
    complete_payload = {
        "print_ref": "prj_synth02",
        "place_id": "plc_synth01",
    }
    complete = await _post(
        client, "print.complete", complete_payload, idempotency_key=key
    )
    assert complete.json()["status"] == "applied"
    assert complete.json()["version"] == 2

    # Retry do proprio reporte e duplicate, nunca conflito terminal.
    retry = await _post(
        client, "print.complete", complete_payload, idempotency_key=key
    )
    assert retry.json()["status"] == "duplicate"
    assert retry.json()["event_id"] == complete.json()["event_id"]

    count_before = await _event_count(session_factory)
    resp = await _post(
        client,
        "print.fail",
        {
            "print_ref": "prj_synth02",
            "place_id": "plc_synth01",
            "error_kind": "paper_jam",
            "detail": "reporte tardio (sintetico)",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    assert body["entity"] == "print_job"
    assert body["entity_id"] == "prj_synth02"
    assert body["version"] == 2
    assert body["error"]["code"] == "PRINT_JOB_TERMINAL"
    assert body["error"]["message"] == (
        "Job ja esta em estado terminal e nao aceita novos reportes"
    )
    assert body["error"]["details"] == {
        "print_ref": "prj_synth02",
        "job_state": "completed",
    }
    assert await _event_count(session_factory) == count_before

    # Job `failed` tambem e terminal; reenvio e job novo (print_ref
    # novo), nao reporte sobre o job falho.
    await _post(
        client,
        "print.request",
        {
            "print_ref": "prj_synth01",
            "place_id": "plc_synth01",
            "document_kind": "receipt",
            "linked_ref": "rcp_synth01",
            "printer_ref": "prn_synth01",
            "session_id": "ses_synth01",
            "source": "app_tablet",
        },
    )
    fail = await _post(
        client,
        "print.fail",
        {
            "print_ref": "prj_synth01",
            "place_id": "plc_synth01",
            "error_kind": "paper_jam",
            "detail": "papel travado na alimentacao",
        },
    )
    assert fail.json()["status"] == "applied"
    late = await _post(
        client,
        "print.complete",
        {"print_ref": "prj_synth01", "place_id": "plc_synth01"},
    )
    assert late.json()["status"] == "rejected"
    assert late.json()["error"]["code"] == "PRINT_JOB_TERMINAL"
    assert late.json()["error"]["details"] == {
        "print_ref": "prj_synth01",
        "job_state": "failed",
    }

    resend = await _post(
        client,
        "print.request",
        {
            "print_ref": "prj_synth03",
            "place_id": "plc_synth01",
            "document_kind": "receipt",
            "linked_ref": "rcp_synth01",
            "printer_ref": "prn_synth01",
            "session_id": "ses_synth01",
            "source": "app_tablet",
        },
    )
    assert resend.json()["status"] == "applied"
    assert resend.json()["entity_id"] == "prj_synth03"


async def test_print_request_documento_anulado_espelha_exemplo(
    client, session_factory
):
    # Narrativa dos exemplos: settle -> issue (v1) -> reprint (v2) ->
    # refund integral -> receipt.void (v3) -> print.request rejeitado.
    await _post(client, "payment.settle", _payment_payload())
    issue = await _post(
        client,
        "receipt.issue",
        {
            "receipt_id": "rcp_synth01",
            "place_id": "plc_synth01",
            "session_id": "ses_synth01",
            "document_kind": "receipt",
            "linked_ref": "pay_synth42",
            "pax_qty": 4,
            "channel": "walk_in",
            "ticket_label": "F-042",
            "payment": {
                "payment_ref": "pay_synth42",
                "method_ref": "pm_pix",
                "amount_cents": 12000,
                "currency": "BRL",
            },
            "source": "app_tablet",
        },
    )
    assert issue.json()["status"] == "applied"
    reprint = await _post(
        client,
        "receipt.reprint",
        {
            "receipt_id": "rcp_synth01",
            "place_id": "plc_synth01",
            "reason": "papel atolado na primeira impressao",
        },
    )
    assert reprint.json()["version"] == 2
    refund = await _post(
        client,
        "payment.refund",
        {
            "payment_ref": "pay_synth42",
            "place_id": "plc_synth01",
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
    assert void.json()["version"] == 3
    count_before = await _event_count(session_factory)

    resp = await _post(
        client,
        "print.request",
        {
            "place_id": "plc_synth01",
            "document_kind": "receipt",
            "linked_ref": "rcp_synth01",
            "printer_ref": "prn_synth01",
            "session_id": "ses_synth01",
            "source": "app_tablet",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["event_id"] == NULL_EVENT_ID
    # A resposta aponta para o documento anulado, como no exemplo.
    assert body["entity"] == "receipt"
    assert body["entity_id"] == "rcp_synth01"
    assert body["version"] == 3
    assert body["error"]["code"] == "PRINT_DOCUMENT_VOIDED"
    assert body["error"]["message"] == (
        "Documento anulado nao e emitivel para impressao"
    )
    assert body["error"]["details"] == {
        "document_kind": "receipt",
        "linked_ref": "rcp_synth01",
        "document_state": "voided",
    }
    assert await _event_count(session_factory) == count_before

    # Documento ativo imprime normalmente.
    ticket = await _post(
        client,
        "receipt.issue",
        {
            "receipt_id": "rcp_synth02",
            "place_id": "plc_synth01",
            "session_id": "ses_synth01",
            "document_kind": "queue_ticket",
            "linked_ref": "vis_synth07",
            "pax_qty": 3,
            "channel": "walk_in",
            "ticket_label": "F-043",
            "payment": None,
            "source": "app_tablet",
        },
    )
    assert ticket.json()["status"] == "applied"
    print_req = await _post(
        client,
        "print.request",
        {
            "print_ref": "prj_synth04",
            "place_id": "plc_synth01",
            "document_kind": "queue_ticket",
            "linked_ref": "rcp_synth02",
            "printer_ref": "prn_synth01",
            "session_id": "ses_synth01",
            "source": "app_tablet",
        },
    )
    assert print_req.json()["status"] == "applied"
    assert print_req.json()["entity"] == "print_job"
    assert print_req.json()["entity_id"] == "prj_synth04"
