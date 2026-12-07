from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .. import __version__
from ..config import Settings, get_settings
from ..db import get_session

router = APIRouter()


@router.get("/health")
async def health(
    db: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> JSONResponse:
    # Backend shadow (GCP-3B): nao ha Postgres — reporta o modo real em vez
    # de um `db: down` que derrubaria health checks do Cloud Run.
    if settings.backend == "shadow":
        return JSONResponse(
            content={
                "status": "ok",
                "service": "jalapao-api",
                "version": __version__,
                "db": "shadow",
            }
        )
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "status": "error",
                "service": "jalapao-api",
                "version": __version__,
                "db": "down",
            },
        )
    return JSONResponse(
        content={
            "status": "ok",
            "service": "jalapao-api",
            "version": __version__,
            "db": "up",
        }
    )
