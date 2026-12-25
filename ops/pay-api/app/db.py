from collections.abc import AsyncGenerator

from sqlalchemy import Connection, inspect, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from .config import get_settings

engine: AsyncEngine = create_async_engine(get_settings().database_url, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


def configure_engine(database_url: str) -> AsyncEngine:
    """Reconfigura engine/SessionLocal (usado por testes com sqlite in-memory)."""
    global engine, SessionLocal
    engine = create_async_engine(database_url, pool_pre_ping=True)
    SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    return engine


async def get_session() -> AsyncGenerator[AsyncSession, None]:  # pragma: no cover - dependency
    async with SessionLocal() as session:
        yield session


# Colunas adicionadas a tabelas existentes depois do create_all original.
# create_all cria tabelas novas mas nao altera as existentes; enquanto nao ha
# ferramenta formal de migracao, cada entrada aqui e aplicada uma unica vez
# (idempotente: so roda ALTER quando a coluna falta).
_ADDED_COLUMNS: dict[str, dict[str, str]] = {
    "payment_orders": {
        "platform_fee_bps": "INTEGER NOT NULL DEFAULT 0",
        "platform_fee_cents": "INTEGER NOT NULL DEFAULT 0",
        "mp_fee_cents": "INTEGER",
        "payout_term_days": "INTEGER NOT NULL DEFAULT 0",
        "payout_status": "VARCHAR(24) NOT NULL DEFAULT ''",
        "paid_at": "TIMESTAMP WITH TIME ZONE",
        "payout_due_at": "TIMESTAMP WITH TIME ZONE",
        "payout_paid_at": "TIMESTAMP WITH TIME ZONE",
    },
}


def upgrade_schema(conn: Connection) -> list[str]:
    """Adiciona colunas faltantes (sync; usar via `conn.run_sync`).

    Retorna as colunas criadas, no formato `tabela.coluna`.
    """
    insp = inspect(conn)
    tables = set(insp.get_table_names())
    added: list[str] = []
    for table, cols in _ADDED_COLUMNS.items():
        if table not in tables:
            continue
        existing = {c["name"] for c in insp.get_columns(table)}
        for name, ddl in cols.items():
            if name in existing:
                continue
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
            added.append(f"{table}.{name}")
    return added
