import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI

from . import __version__, db, models
from .auth import require_device_key
from .routers import health, oauth, orders, tickets, webhooks

logger = logging.getLogger("jalapao_pay_api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    # create_all scaffold — migrations formais sao tarefa posterior.
    # Falha nao derruba: /health reporta db=down.
    try:
        async with db.engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
            await conn.run_sync(db.upgrade_schema)
    except Exception:
        logger.warning("create_all falhou no boot; /health reportara db=down", exc_info=True)
    yield


app = FastAPI(title="Jalapao Pay API", version=__version__, lifespan=lifespan)
app.include_router(health.router)
app.include_router(oauth.router)
app.include_router(orders.router, dependencies=[Depends(require_device_key)])
app.include_router(tickets.router)
app.include_router(webhooks.router)
