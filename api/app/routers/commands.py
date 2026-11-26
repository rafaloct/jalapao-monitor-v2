import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_session
from ..schemas import CommandRequest, CommandResponse
from ..services import commands as commands_service
from ..services.commands import PayloadFingerprintMismatch

router = APIRouter(prefix="/v1")


@router.post("/commands", response_model=CommandResponse)
async def post_command(
    req: CommandRequest, db: AsyncSession = Depends(get_session)
) -> CommandResponse:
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
