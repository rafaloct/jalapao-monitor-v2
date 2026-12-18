import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..fingerprint import payload_fingerprint
from ..models import Event
from ..schemas import CommandError, CommandRequest, CommandResponse
from ..targets import resolve_target

# Majors de schema_version aceitos pelo servico (monitoring-session.md §1:
# "servidor rejeita major incompativel").
SUPPORTED_SCHEMA_MAJORS = frozenset({"1"})

# UUID nulo usado em respostas `rejected` — nenhum evento e persistido
# (monitoring-session.md §2).
NULL_EVENT_ID = uuid.UUID("00000000-0000-4000-8000-000000000000")

# Salvaguarda anti-automacao (incident-decision-events.md §1.3/§3, epic
# #9): decisao territorial exige ator humano; `decision.record` e
# `decision.supersede` com fonte automatica sao rejeitados com
# AUTO_DECISION_FORBIDDEN, sem persistir evento. Fontes humanas do
# contrato (`hub`, `api`, `app_tablet`, `import`) e os demais comandos
# seguem inalterados.
AUTO_DECISION_COMMANDS = frozenset({"decision.record", "decision.supersede"})
FORBIDDEN_DECISION_SOURCES = frozenset({"sensor", "public_token"})

# Conflitos de recibo (receipt.md §4.1/§4.3, epic #6): no maximo um
# `receipt` ativo por `linked_ref` (segunda emissao ->
# RECEIPT_ALREADY_ISSUED) e documento com pagamento vinculado so anula
# depois do estorno/anulacao do pagamento (void com pagamento `settled`
# -> PAYMENT_STILL_SETTLED; estorno parcial mantem `settled`,
# payment-print-events.md §4). O estado e derivado do historico de
# eventos persistido — nao ha projecao separada no scaffold. Codigos,
# mensagens e `details` espelham docs/contracts/examples/receipt-*.
RECEIPT_ISSUE_COMMANDS = frozenset({"receipt.issue", "receipt.issued"})
RECEIPT_VOID_COMMANDS = frozenset({"receipt.void", "receipt.voided"})
PAYMENT_STATE_COMMANDS = frozenset(
    {
        "payment.authorize",
        "payment.authorized",
        "payment.settle",
        "payment.settled",
        "payment.refund",
        "payment.refunded",
        "payment.void",
        "payment.voided",
    }
)


class PayloadFingerprintMismatch(Exception):
    """Mesma idempotency_key reutilizada com payload diferente → HTTP 422.

    IETF Idempotency-Key draft-09: reuso da chave exige payload identico;
    divergencia e erro de cliente, nao `duplicate`. O router mapeia para
    422 com code PAYLOAD_FINGERPRINT_MISMATCH.
    """


def _duplicate(event: Event) -> CommandResponse:
    # Confirmacao original com timestamp novo — ver
    # examples/session-open.duplicate.json.
    return CommandResponse(
        event_id=event.event_id,
        status="duplicate",
        server_timestamp=datetime.now(UTC),
        entity=event.entity,
        entity_id=event.entity_id,
        version=event.version,
        error=None,
    )


def _rejected(
    entity: str,
    entity_id: str | None,
    error: CommandError,
    version: int = 1,
) -> CommandResponse:
    # `version` e a versao corrente da entidade alvo nos exemplos de
    # conflito (ex.: receipt-void.rejected-payment-settled.json, v2 apos
    # reprint); sem entidade pre-existente, 1.
    return CommandResponse(
        event_id=NULL_EVENT_ID,
        status="rejected",
        server_timestamp=datetime.now(UTC),
        entity=entity,
        entity_id=entity_id or str(NULL_EVENT_ID),
        version=version,
        error=error,
    )


def _as_ref(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def _as_cents(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value if value >= 0 else None


def _receipt_payment(payload: dict) -> tuple[str | None, int | None]:
    """(payment_ref, amount_cents) do objeto `payment` da emissao.

    Pelo contrato (receipt.md §2.1/§4.1), `payment` presente significa
    pagamento confirmado e `linked_ref` e o proprio `payment_ref`; os
    fallbacks cobrem payloads que so trazem um dos dois campos.
    """
    payment = payload.get("payment")
    if isinstance(payment, dict):
        ref = _as_ref(payment.get("payment_ref")) or _as_ref(
            payload.get("linked_ref")
        )
        return ref, _as_cents(payment.get("amount_cents"))
    return _as_ref(payload.get("payment_ref")), _as_cents(
        payload.get("amount_cents")
    )


def _receipt_linked_ref(payload: dict) -> str | None:
    return _as_ref(payload.get("linked_ref")) or _receipt_payment(payload)[0]


async def _current_version(
    db: AsyncSession, entity: str, entity_id: str
) -> int:
    version = (
        await db.execute(
            select(func.max(Event.version)).where(
                Event.entity == entity, Event.entity_id == entity_id
            )
        )
    ).scalar_one()
    return version or 1


async def _active_receipt_for_linked_ref(
    db: AsyncSession, linked_ref: str
) -> Event | None:
    """Emissao ativa (nao anulada) para o `linked_ref`, se existir."""
    stmt = (
        select(Event)
        .where(
            Event.entity == "receipt",
            Event.command.in_(RECEIPT_ISSUE_COMMANDS | RECEIPT_VOID_COMMANDS),
        )
        .order_by(Event.server_timestamp, Event.version, Event.entity_id)
    )
    events = (await db.execute(stmt)).scalars().all()
    voided_ids = {
        event.entity_id
        for event in events
        if event.command in RECEIPT_VOID_COMMANDS
    }
    for event in events:
        if event.command not in RECEIPT_ISSUE_COMMANDS:
            continue
        if event.entity_id in voided_ids:
            continue
        if _receipt_linked_ref(event.payload) == linked_ref:
            return event
    return None


async def _payment_state(
    db: AsyncSession, payment_ref: str, receipt_amount_cents: int | None
) -> str | None:
    """Estado corrente do pagamento derivado da serie `payment.*`.

    Sem nenhum evento `payment.*`, o `payment` presente na emissao ja
    e, pelo contrato, pagamento confirmado: `settled`. Estorno sem
    `amount_cents` e integral (payment-print-events.md §4); estorno
    parcial — ou sem valor original conhecido que comprove quitacao —
    mantem `settled` e segue bloqueando o `receipt.void`.
    """
    stmt = (
        select(Event)
        .where(
            Event.entity == "payment",
            Event.entity_id == payment_ref,
            Event.command.in_(PAYMENT_STATE_COMMANDS),
        )
        .order_by(Event.version, Event.server_timestamp)
    )
    events = (await db.execute(stmt)).scalars().all()
    if not events:
        return "settled"

    state: str | None = None
    amount_cents = receipt_amount_cents
    refunded_cents = 0
    for event in events:
        verb = event.command.split(".", 1)[1]
        payload_amount = _as_cents(event.payload.get("amount_cents"))
        if verb in ("authorize", "authorized"):
            state = "authorized"
            amount_cents = payload_amount or amount_cents
            refunded_cents = 0
        elif verb in ("settle", "settled"):
            state = "settled"
            amount_cents = payload_amount or amount_cents
            refunded_cents = 0
        elif verb in ("refund", "refunded"):
            if payload_amount is None:
                # Omitido = saldo restante: estorno integral.
                state = "refunded"
                refunded_cents = amount_cents or refunded_cents
            else:
                refunded_cents += payload_amount
                if amount_cents is not None and refunded_cents >= amount_cents:
                    state = "refunded"
                else:
                    state = "settled"
        elif verb in ("void", "voided"):
            state = "voided"
    return state


async def _receipt_conflict(
    db: AsyncSession, req: CommandRequest, entity_id: str | None
) -> CommandResponse | None:
    """Guarda R4: conflitos de emissao/anulacao de recibo, ou None."""
    if req.command == "receipt.issue":
        linked_ref = _receipt_linked_ref(req.payload)
        if linked_ref is None:
            return None
        existing = await _active_receipt_for_linked_ref(db, linked_ref)
        if existing is None:
            return None
        return _rejected(
            "receipt",
            existing.entity_id,
            CommandError(
                code="RECEIPT_ALREADY_ISSUED",
                message="Ja existe receipt ativo para o linked_ref informado",
                details={
                    "existing_receipt_id": existing.entity_id,
                    "linked_ref": linked_ref,
                },
            ),
            version=await _current_version(db, "receipt", existing.entity_id),
        )

    if req.command == "receipt.void" and entity_id is not None:
        stmt = (
            select(Event)
            .where(
                Event.entity == "receipt",
                Event.entity_id == entity_id,
                Event.command.in_(RECEIPT_ISSUE_COMMANDS),
            )
            .order_by(Event.version)
            .limit(1)
        )
        issue = (await db.execute(stmt)).scalar_one_or_none()
        if issue is None:
            return None
        payment_ref, amount_cents = _receipt_payment(issue.payload)
        if payment_ref is None:
            return None
        if await _payment_state(db, payment_ref, amount_cents) != "settled":
            return None
        return _rejected(
            "receipt",
            entity_id,
            CommandError(
                code="PAYMENT_STILL_SETTLED",
                message=(
                    "Pagamento vinculado ainda esta settled; estornar "
                    "antes de anular o documento"
                ),
                details={
                    "payment_ref": payment_ref,
                    "payment_state": "settled",
                },
            ),
            version=await _current_version(db, "receipt", entity_id),
        )

    return None


async def find_by_dedup(
    db: AsyncSession, actor_id: str, device_id: str, idempotency_key: uuid.UUID
) -> Event | None:
    stmt = select(Event).where(
        Event.actor_id == actor_id,
        Event.device_id == device_id,
        Event.idempotency_key == idempotency_key,
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def apply_command(db: AsyncSession, req: CommandRequest) -> CommandResponse:
    entity, entity_id = resolve_target(req.command, req.payload)

    if req.schema_version.split(".", 1)[0] not in SUPPORTED_SCHEMA_MAJORS:
        return _rejected(
            entity,
            entity_id,
            CommandError(
                code="SCHEMA_VERSION_UNSUPPORTED",
                message=f"schema_version {req.schema_version} nao suportada por este servico",
                details={"supported_majors": sorted(SUPPORTED_SCHEMA_MAJORS)},
            ),
        )

    # Antes de dedup/persistencia: a tentativa automatizada nunca vira
    # evento, entao retry com a mesma chave tambem e `rejected`, nunca
    # `duplicate` de uma decisao que nao existiu.
    source = req.payload.get("source")
    if (
        req.command in AUTO_DECISION_COMMANDS
        and source in FORBIDDEN_DECISION_SOURCES
    ):
        details: dict[str, str] = {"source": source}
        kind = req.payload.get("kind")
        if isinstance(kind, str) and kind:
            details["kind"] = kind
        return _rejected(
            entity,
            entity_id,
            CommandError(
                code="AUTO_DECISION_FORBIDDEN",
                message=(
                    "Decisoes exigem ator humano autenticado; fontes "
                    "automaticas ou sensores sao proibidos."
                ),
                details=details,
            ),
        )

    fingerprint = payload_fingerprint(req.payload)

    existing = await find_by_dedup(
        db, req.actor_id, req.device_id, req.idempotency_key
    )
    if existing is not None:
        if existing.payload_fingerprint != fingerprint:
            raise PayloadFingerprintMismatch(req.idempotency_key)
        return _duplicate(existing)

    # Depois do dedup: retry da propria emissao/anulacao e `duplicate`,
    # nunca conflito consigo mesmo. Tentativa rejeitada nao persiste
    # evento, entao o retry dela continua `rejected`.
    conflict = await _receipt_conflict(db, req, entity_id)
    if conflict is not None:
        return conflict

    if entity_id is None:
        entity_id = str(uuid.uuid4())

    version = (
        await db.execute(
            select(func.count())
            .select_from(Event)
            .where(Event.entity == entity, Event.entity_id == entity_id)
        )
    ).scalar_one() + 1

    event = Event(
        schema_version=req.schema_version,
        command=req.command,
        actor_id=req.actor_id,
        device_id=req.device_id,
        idempotency_key=req.idempotency_key,
        occurred_at=req.occurred_at,
        entity=entity,
        entity_id=entity_id,
        version=version,
        status="applied",
        payload=req.payload,
        payload_fingerprint=fingerprint,
    )
    db.add(event)
    try:
        await db.commit()
    except IntegrityError:
        # Corrida de dedup: outra request gravou a mesma chave primeiro.
        await db.rollback()
        winner = await find_by_dedup(
            db, req.actor_id, req.device_id, req.idempotency_key
        )
        if winner is not None:
            if winner.payload_fingerprint != fingerprint:
                raise PayloadFingerprintMismatch(req.idempotency_key)
            return _duplicate(winner)
        raise
    return CommandResponse(
        event_id=event.event_id,
        status="applied",
        server_timestamp=event.server_timestamp,
        entity=event.entity,
        entity_id=event.entity_id,
        version=event.version,
        error=None,
    )


async def command_result(
    db: AsyncSession, idempotency_key: uuid.UUID
) -> tuple[CommandResponse, str] | None:
    """Confirmacao original + actor dono (monitoring-session.md §7, F3).

    O router decide quem pode reproduzi-la (dono ou leitura territorial);
    a chave sozinha nao autoriza leitura.
    """
    stmt = select(Event).where(Event.idempotency_key == idempotency_key)
    event = (await db.execute(stmt)).scalar_one_or_none()
    if event is None:
        return None
    return (
        CommandResponse(
            event_id=event.event_id,
            status="applied",
            server_timestamp=event.server_timestamp,
            entity=event.entity,
            entity_id=event.entity_id,
            version=event.version,
            error=None,
        ),
        event.actor_id,
    )
