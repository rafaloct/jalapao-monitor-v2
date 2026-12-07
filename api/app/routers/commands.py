import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import IdentityClaims, resolve_claims
from ..config import Settings, get_settings
from ..db import get_session
from ..schemas import CommandRequest, CommandResponse
from ..services import commands as commands_service
from ..services import shadow_commands
from ..services.commands import PayloadFingerprintMismatch

router = APIRouter(prefix="/v1")


def _tenant_id(settings: Settings, claims: IdentityClaims | None) -> str:
    """Tenant do request: claim JWT (identity_platform) ou default_tenant.

    Com auth_mode="none" (ou claim tenant_id ausente no token) o tenant e o
    `settings.default_tenant` — deploy sombra interno e single-tenant.
    """
    if claims is not None and claims.tenant_id:
        return claims.tenant_id
    return settings.default_tenant


@router.post("/commands", response_model=CommandResponse)
async def post_command(
    req: CommandRequest,
    db: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
    claims: IdentityClaims | None = Depends(resolve_claims),
) -> CommandResponse:
    try:
        if settings.backend == "shadow":
            # SDKs Google sao sincronos: nao bloquear o event loop.
            return await asyncio.to_thread(
                shadow_commands.apply_command,
                req,
                _tenant_id(settings, claims),
                settings,
            )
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
    idempotency_key: uuid.UUID,
    db: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
    claims: IdentityClaims | None = Depends(resolve_claims),
) -> CommandResponse:
    if settings.backend == "shadow":
        result = await asyncio.to_thread(
            shadow_commands.command_result,
            idempotency_key,
            _tenant_id(settings, claims),
            settings,
        )
    else:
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
