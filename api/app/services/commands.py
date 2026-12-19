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

# Conflitos payment/print (payment-print-events.md §4-§6, epic #6):
# estorno acima do saldo restante -> REFUND_EXCEEDS_AMOUNT; void de
# pagamento `settled` -> PAYMENT_ALREADY_SETTLED (caminho e refund);
# reporte sobre job terminal -> PRINT_JOB_TERMINAL; print.request de
# documento anulado -> PRINT_DOCUMENT_VOIDED. Estado derivado do
# historico de eventos da entidade, como no guarda de recibo (R4).
# Codigos, mensagens e `details` espelham
# docs/contracts/examples/payment-print-*.rejected-*.json.
#
# Maquina de estados do pagamento (§4.1/§5): `refunded`/`voided` sao
# terminais e `settled` nao volta a `authorized`/`settled` — sem o
# guarda, um segundo `payment.settle` apos o estorno integral
# ressuscitava o pagamento (snapshot zerava o estornado) e permitia
# estornar o mesmo valor de novo. Verbos no passado
# (`payment.settled` etc.) sao eventos emitidos em cascata, nao
# comandos (§5/§6.4); se um cliente os enviar como comando, valem as
# mesmas transicoes — nao sao via de bypass do guarda.
PRINT_JOB_STATE_COMMANDS = frozenset(
    {
        "print.request",
        "print.requested",
        "print.reprinted",
        "print.complete",
        "print.completed",
        "print.fail",
        "print.failed",
    }
)
# Comando (imperativo ou evento no passado) -> transicao de pagamento.
PAYMENT_COMMAND_VERBS = {
    "payment.authorize": "authorize",
    "payment.authorized": "authorize",
    "payment.settle": "settle",
    "payment.settled": "settle",
    "payment.refund": "refund",
    "payment.refunded": "refund",
    "payment.void": "void",
    "payment.voided": "void",
}
PRINT_REPORT_COMMANDS = frozenset({"print.complete", "print.fail"})
PRINT_TERMINAL_STATES = frozenset({"completed", "failed"})
# document_kind emitivel cuja serie vive na entidade `receipt`
# (`queue_ticket` e document_kind do recibo, receipt.md §2; `voucher`
# ainda nao e emitivel e rejeita com outro codigo, fora deste recorte).
PRINT_DOCUMENT_KINDS = frozenset({"receipt", "queue_ticket"})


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


async def _payment_snapshot(
    db: AsyncSession, payment_ref: str, known_amount_cents: int | None = None
) -> tuple[str, int | None, int] | None:
    """(state, amount_cents, refunded_amount_cents) da serie `payment.*`.

    None sem nenhum evento `payment.*` persistido: sem historico nao ha
    estado nem valor que o guarda possa impor. Estorno sem
    `amount_cents` e integral (payment-print-events.md §5.3); estorno
    parcial — ou sem valor original conhecido que comprove quitacao —
    mantem `settled`.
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
        return None

    state: str | None = None
    amount_cents = known_amount_cents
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
    if state is None:
        return None
    return state, amount_cents, refunded_cents


async def _payment_state(
    db: AsyncSession, payment_ref: str, receipt_amount_cents: int | None
) -> str | None:
    """Estado corrente do pagamento derivado da serie `payment.*`.

    Sem nenhum evento `payment.*`, o `payment` presente na emissao ja
    e, pelo contrato, pagamento confirmado: `settled` (receipt.md
    §2.1) — e segue bloqueando o `receipt.void` ate estornar/anular.
    """
    snapshot = await _payment_snapshot(db, payment_ref, receipt_amount_cents)
    return snapshot[0] if snapshot is not None else "settled"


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


async def _print_job_state(db: AsyncSession, print_ref: str) -> str | None:
    """Estado corrente do job derivado da serie `print.*`, ou None."""
    stmt = (
        select(Event)
        .where(
            Event.entity == "print_job",
            Event.entity_id == print_ref,
            Event.command.in_(PRINT_JOB_STATE_COMMANDS),
        )
        .order_by(Event.version, Event.server_timestamp)
    )
    events = (await db.execute(stmt)).scalars().all()
    state: str | None = None
    for event in events:
        verb = event.command.split(".", 1)[1]
        if verb in ("request", "requested", "reprinted"):
            state = "requested"
        elif verb in ("complete", "completed"):
            state = "completed"
        elif verb in ("fail", "failed"):
            state = "failed"
    return state


async def _payment_print_conflict(
    db: AsyncSession, req: CommandRequest, entity_id: str | None
) -> CommandResponse | None:
    """Guarda R5: conflitos payment/print, ou None se aplica."""
    verb = PAYMENT_COMMAND_VERBS.get(req.command)
    if verb is not None and entity_id is not None:
        # `amount_cents` explicito invalido (negativo, zero, nao-inteiro)
        # nunca vira "omitido": no estorno, omitido significa saldo
        # restante, entao um valor malformado estornaria o total.
        # `null` segue tratado como omitido (serializacao de opcional).
        raw_amount = req.payload.get("amount_cents")
        if verb != "void" and raw_amount is not None:
            parsed_amount = _as_cents(raw_amount)
            if parsed_amount is None or parsed_amount == 0:
                return _rejected(
                    "payment",
                    entity_id,
                    CommandError(
                        code="INVALID_AMOUNT_CENTS",
                        message=(
                            "amount_cents deve ser inteiro positivo "
                            "em centavos"
                        ),
                        details={
                            "payment_ref": entity_id,
                            "amount_cents": raw_amount,
                        },
                    ),
                    version=await _current_version(
                        db, "payment", entity_id
                    ),
                )

        snapshot = await _payment_snapshot(db, entity_id)
        if snapshot is None:
            # Sem historico payment.* nao ha estado que impor: settle
            # imediato (§5.2b) e estorno de pagamento so declarado no
            # recibo (receipt.md §2.1) seguem como antes.
            return None
        state, amount_cents, refunded_cents = snapshot
        version = await _current_version(db, "payment", entity_id)

        if verb == "authorize":
            # payment_ref e chave natural (§5.1): reautorizar um
            # pagamento existente o devolveria a `authorized` e
            # abriria void/settle sobre dinheiro ja confirmado.
            return _rejected(
                "payment",
                entity_id,
                CommandError(
                    code="PAYMENT_REF_ALREADY_EXISTS",
                    message="Ja existe pagamento com o payment_ref informado",
                    details={
                        "payment_ref": entity_id,
                        "payment_state": state,
                    },
                ),
                version=version,
            )

        if verb == "settle":
            if state == "authorized":
                return None
            return _rejected(
                "payment",
                entity_id,
                CommandError(
                    code="PAYMENT_INVALID_STATE",
                    message=(
                        "Pagamento nao esta authorized para settle; "
                        "refunded/voided sao terminais"
                    ),
                    details={
                        "payment_ref": entity_id,
                        "payment_state": state,
                    },
                ),
                version=version,
            )

        if verb == "refund":
            requested = _as_cents(raw_amount)
            # Excedente primeiro: preserva o exemplo do contrato para
            # centavo alem do total apos estorno integral.
            if (
                requested is not None
                and state in ("settled", "refunded")
                and amount_cents is not None
                and requested > amount_cents - refunded_cents
            ):
                return _rejected(
                    "payment",
                    entity_id,
                    CommandError(
                        code="REFUND_EXCEEDS_AMOUNT",
                        message=(
                            "Estorno excede o saldo restante do pagamento"
                        ),
                        details={
                            "payment_ref": entity_id,
                            "amount_cents": amount_cents,
                            "refunded_amount_cents": refunded_cents,
                            "requested_cents": requested,
                        },
                    ),
                    version=version,
                )
            if state == "settled":
                return None
            # authorized usa void; refunded/voided sao terminais (§5.3).
            # Inclui o segundo estorno integral (amount omitido), que
            # antes aplicava de novo sobre o pagamento ja estornado.
            return _rejected(
                "payment",
                entity_id,
                CommandError(
                    code="PAYMENT_NOT_SETTLED",
                    message=(
                        "Estorno exige pagamento settled; autorizacao "
                        "nao confirmada usa payment.void"
                    ),
                    details={
                        "payment_ref": entity_id,
                        "payment_state": state,
                    },
                ),
                version=version,
            )

        # verb == "void": so `authorized` anula por void (§5.4).
        if state == "authorized":
            return None
        if state == "settled":
            return _rejected(
                "payment",
                entity_id,
                CommandError(
                    code="PAYMENT_ALREADY_SETTLED",
                    message=(
                        "Pagamento confirmado nao pode ser anulado por "
                        "void; usar payment.refund"
                    ),
                    details={
                        "payment_ref": entity_id,
                        "payment_state": "settled",
                    },
                ),
                version=version,
            )
        return _rejected(
            "payment",
            entity_id,
            CommandError(
                code="PAYMENT_INVALID_STATE",
                message=(
                    "Pagamento em estado terminal nao pode ser anulado "
                    "por void"
                ),
                details={
                    "payment_ref": entity_id,
                    "payment_state": state,
                },
            ),
            version=version,
        )

    if req.command in PRINT_REPORT_COMMANDS and entity_id is not None:
        job_state = await _print_job_state(db, entity_id)
        if job_state not in PRINT_TERMINAL_STATES:
            return None
        return _rejected(
            "print_job",
            entity_id,
            CommandError(
                code="PRINT_JOB_TERMINAL",
                message=(
                    "Job ja esta em estado terminal e nao aceita novos "
                    "reportes"
                ),
                details={"print_ref": entity_id, "job_state": job_state},
            ),
            version=await _current_version(db, "print_job", entity_id),
        )

    if req.command == "print.request":
        document_kind = _as_ref(req.payload.get("document_kind")) or "receipt"
        linked_ref = _as_ref(req.payload.get("linked_ref"))
        if document_kind not in PRINT_DOCUMENT_KINDS or linked_ref is None:
            return None
        stmt = (
            select(Event)
            .where(
                Event.entity == "receipt",
                Event.entity_id == linked_ref,
                Event.command.in_(RECEIPT_VOID_COMMANDS),
            )
            .limit(1)
        )
        if (await db.execute(stmt)).scalar_one_or_none() is None:
            return None
        # A resposta aponta para o documento anulado, nao para o job
        # que nao nasceu (exemplo payment-print-print-request.
        # rejected-document-voided.json: entity=receipt, version do
        # documento).
        return _rejected(
            "receipt",
            linked_ref,
            CommandError(
                code="PRINT_DOCUMENT_VOIDED",
                message="Documento anulado nao e emitivel para impressao",
                details={
                    "document_kind": document_kind,
                    "linked_ref": linked_ref,
                    "document_state": "voided",
                },
            ),
            version=await _current_version(db, "receipt", linked_ref),
        )

    return None


async def _correct_target(
    db: AsyncSession, req: CommandRequest, entity: str
) -> str | None:
    """R8 (epic #11): `*.correct` cai na serie do evento corrigido.

    O payload de correcao traz `supersedes_event_id`, nao a ref natural
    da entidade (ex.: docs/contracts/examples/session-correct.request.json),
    entao `resolve_target` nao extrai `entity_id` e o scaffold gerava um
    UUID novo — a correcao nascia fora da serie da entidade, com
    `version` 1, invisivel para quem le o historico da entidade.

    Herda o `entity_id` do evento corrigido quando ele existe e e da
    mesma entidade do comando. Sem evento resolvivel (ausente, UUID
    invalido ou entidade divergente) retorna None e o comportamento
    atual permanece: o contrato define a pre-condicao
    (`supersedes_event_id` existe e e corrigivel) mas nao define codigo
    de rejeicao para correcao orfa — impor um codigo novo e decisao do
    mantenedor, fora deste recorte.
    """
    if not req.command.endswith(".correct"):
        return None
    raw = _as_ref(req.payload.get("supersedes_event_id"))
    if raw is None:
        return None
    try:
        superseded_id = uuid.UUID(raw)
    except ValueError:
        return None
    superseded = (
        await db.execute(
            select(Event).where(Event.event_id == superseded_id)
        )
    ).scalar_one_or_none()
    if superseded is None or superseded.entity != entity:
        return None
    return superseded.entity_id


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

    # Depois do dedup: retry do proprio comando e `duplicate`, nunca
    # conflito consigo mesmo. Tentativa rejeitada nao persiste evento,
    # entao o retry dela continua `rejected`.
    conflict = await _receipt_conflict(
        db, req, entity_id
    ) or await _payment_print_conflict(db, req, entity_id)
    if conflict is not None:
        return conflict

    # R8 (#11): correcao herda a serie do evento corrigido; a ref do
    # payload, se houver, nao vence o `supersedes_event_id`.
    corrected_entity_id = await _correct_target(db, req, entity)
    if corrected_entity_id is not None:
        entity_id = corrected_entity_id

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
