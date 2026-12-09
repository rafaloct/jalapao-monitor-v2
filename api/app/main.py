import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import __version__, db, models
from .routers import commands, health
from .schema_migrations import run_schema_migrations

logger = logging.getLogger("jalapao_api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    # Scaffold: create_all cobre bancos novos; upgrades de bancos ja
    # existentes passam por migracoes leves versionadas ate a introducao do
    # Alembic completo. Falha nao derruba o servico: /health responde 503 ate
    # o banco ficar alcancavel.
    try:
        async with db.engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
        await run_schema_migrations(db.engine)
    except Exception:
        logger.warning("create_all falhou na inicializacao; /health reportara db=down", exc_info=True)
    yield


app = FastAPI(title="Jalapao Monitor API", version=__version__, lifespan=lifespan)
app.include_router(health.router)
app.include_router(commands.router)
