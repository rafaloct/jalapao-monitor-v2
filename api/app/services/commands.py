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
) -> CommandResponse:
    return CommandResponse(
        event_id=NULL_EVENT_ID,
        status="rejected",
        server_timestamp=datetime.now(UTC),
        entity=entity,
        entity_id=entity_id or str(NULL_EVENT_ID),
        version=1,
        error=error,
    )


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
