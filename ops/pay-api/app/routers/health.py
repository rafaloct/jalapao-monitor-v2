from fastapi import APIRouter
from sqlalchemy import text

from ..db import SessionLocal

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    db = "up"
    try:
        async with SessionLocal() as s:
            await s.execute(text("SELECT 1"))
    except Exception:
        db = "down"
    return {"status": "ok" if db == "up" else "degraded", "db": db}
