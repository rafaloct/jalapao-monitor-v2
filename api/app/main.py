import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import __version__, db, models
from .config import get_settings
from .routers import commands, health

logger = logging.getLogger("jalapao_api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    # Scaffold: schema criado via create_all — sem Alembic ainda (tarefa
    # posterior de migrations). Falha nao derruba o servico: /health responde
    # 503 ate o banco ficar alcancavel. Backend "shadow" (GCP-3B) nao usa
    # Postgres — pula o create_all para nao atrasar o startup do Cloud Run.
    if get_settings().backend == "shadow":
        yield
        return
    try:
        async with db.engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
    except Exception:
        logger.warning("create_all falhou na inicializacao; /health reportara db=down", exc_info=True)
    yield


app = FastAPI(title="Jalapao Monitor API", version=__version__, lifespan=lifespan)
app.include_router(health.router)
app.include_router(commands.router)
