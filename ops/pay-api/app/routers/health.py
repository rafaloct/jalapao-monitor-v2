from fastapi import APIRouter
from sqlalchemy import text

from .. import db

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    db_status = "up"
    try:
        async with db.SessionLocal() as s:
            await s.execute(text("SELECT 1"))
    except Exception:
        db_status = "down"
    return {"status": "ok" if db_status == "up" else "degraded", "db": db_status}
