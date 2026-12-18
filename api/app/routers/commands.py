import uuid
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import (
    AuthError,
    Principal,
    authenticate,
    authorize,
    parse_token_registry,
    requires_auth,
)
from ..config import get_settings
from ..db import get_session
from ..models import Event
from ..schemas import CommandRequest, CommandResponse
from ..services import commands as commands_service
from ..services.commands import PayloadFingerprintMismatch

router = APIRouter(prefix="/v1")

# Campo de referencia natural por familia, para resolver o contexto
# (place_id/scope/kind) de transicoes cujo payload nao os carrega.
_CONTEXT_REF_FIELDS = {
    "maintenance": "task_ref",
    "maintenance_plan": "plan_ref",
    "supplier": "supplier_ref",
    "incident": "incident_ref",
    "decision": "decision_ref",
    "workflow": "workflow_id",
}


def get_token_registry() -> dict[str, Principal]:
    """Registro de tokens configurado (dependencia substituivel em testes)."""
    try:
        return parse_token_registry(get_settings().command_tokens_json)
    except ValueError:
        # Configuracao invalida nunca degrada para aberto.
        raise HTTPException(
            status_code=503,
            detail={
                "code": "AUTH_NOT_CONFIGURED",
                "message": "registro de tokens de comando invalido",
            },
        )


async def _resolve_context(
    db: AsyncSession, req: CommandRequest
) -> dict[str, Any]:
    prefix = req.command.split(".", 1)[0]
    # decision.record cria a entidade: o decision_ref e novo, nao contexto.
    if req.command == "decision.record":
        return {}
    ref_field = _CONTEXT_REF_FIELDS.get(prefix)
    ref = req.payload.get(ref_field) if ref_field else None
    if not isinstance(ref, str) or not ref:
        return {}
    stmt = (
        select(Event)
        .where(Event.entity_id == ref)
        .order_by(Event.version.desc())
        .limit(1)
    )
    event = (await db.execute(stmt)).scalar_one_or_none()
    return dict(event.payload) if event is not None else {}


@router.post("/commands", response_model=CommandResponse)
async def post_command(
    req: CommandRequest,
    db: AsyncSession = Depends(get_session),
    registry: dict[str, Principal] = Depends(get_token_registry),
    authorization: str | None = Header(default=None),
) -> CommandResponse:
    # Auth antes de qualquer dedup/persistencia: comando de governanca sem
    # token valido, com papel insuficiente ou fora de escopo e recusado sem
    # efeito colateral e sem vazar confirmacao de duplicata (T11/T12).
    if requires_auth(req.command) or authorization is not None:
        try:
            principal = authenticate(authorization, registry)
            if requires_auth(req.command):
                context = await _resolve_context(db, req)
                authorize(
                    principal, req.actor_id, req.command, req.payload, context
                )
            elif principal.actor_id != req.actor_id:
                raise AuthError(
                    403,
                    "ACTOR_MISMATCH",
                    "actor_id do envelope difere do principal autenticado",
                )
        except AuthError as exc:
            headers = (
                {"WWW-Authenticate": "Bearer"}
                if exc.status_code == 401
                else None
            )
            raise HTTPException(
                status_code=exc.status_code,
                detail={"code": exc.code, "message": exc.message},
                headers=headers,
            )
    try:
        return await commands_service.apply_command(db, req)
    except PayloadFingerprintMismatch:
        # IETF Idempotency-Key draft-09: mesma chave com payload
        # divergente e erro de cliente (422), nao `duplicate`.
        raise HTTPException(
            status_code=422,
            detail={
                "code": "PAYLOAD_FINGERPRINT_MISMATCH",
                "message": "idempotency_key ja usada com payload diferente",
            },
        )


@router.get("/commands/{idempotency_key}", response_model=CommandResponse)
async def get_command_result(
    idempotency_key: uuid.UUID, db: AsyncSession = Depends(get_session)
) -> CommandResponse:
    result = await commands_service.command_result(db, idempotency_key)
    if result is None:
        raise HTTPException(
            status_code=404,
            detail={
                "code": "COMMAND_NOT_FOUND",
                "message": "nenhuma confirmacao para esta idempotency_key",
            },
        )
    return result
