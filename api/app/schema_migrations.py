"""Migracoes leves e versionadas do scaffold da API v1.

Este modulo nao substitui Alembic como solucao final; ele fecha apenas a
lacuna operacional critica de upgrades criados antes da coluna
`payload_fingerprint`. Cada migracao e idempotente, registrada em
`schema_migrations` e executada no startup antes do servico aceitar trafego.
"""

import json
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from .fingerprint import payload_fingerprint

logger = logging.getLogger("jalapao_api.migrations")


def _payload(value):
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        return json.loads(value)
    raise TypeError(f"payload de evento inesperado: {type(value)!r}")


def _upgrade_payload_fingerprint(sync_conn) -> None:
    """Adiciona e preenche events.payload_fingerprint em bancos legados."""
    inspector = inspect(sync_conn)
    if "events" not in inspector.get_table_names():
        return
    columns = {c["name"] for c in inspector.get_columns("events")}
    if "payload_fingerprint" not in columns:
        sync_conn.execute(
            text("ALTER TABLE events ADD COLUMN payload_fingerprint VARCHAR(64)")
        )

    rows = sync_conn.execute(
        text(
            "SELECT event_id, payload FROM events "
            "WHERE payload_fingerprint IS NULL OR payload_fingerprint = ''"
        )
    ).mappings()
    for row in rows:
        sync_conn.execute(
            text(
                "UPDATE events SET payload_fingerprint = :fingerprint "
                "WHERE event_id = :event_id"
            ),
            {
                "fingerprint": payload_fingerprint(_payload(row["payload"])),
                "event_id": row["event_id"],
            },
        )

    # Em Postgres, fecha a invariante depois do backfill. SQLite (usado nos
    # testes do scaffold) nao suporta ALTER COLUMN; bancos SQLite novos ja
    # nascem com a constraint via metadata.create_all.
    if sync_conn.dialect.name == "postgresql":
        sync_conn.execute(
            text(
                "ALTER TABLE events ALTER COLUMN payload_fingerprint "
                "SET NOT NULL"
            )
        )


async def _apply_payload_fingerprint(conn: AsyncConnection) -> None:
    await conn.run_sync(_upgrade_payload_fingerprint)


MIGRATIONS: list[tuple[str, Callable[[AsyncConnection], Awaitable[None]]]] = [
    ("2026120901_events_payload_fingerprint", _apply_payload_fingerprint),
]


async def run_schema_migrations(engine: AsyncEngine) -> None:
    """Aplica upgrades pendentes em ordem estavel, uma unica vez cada."""
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "migration_id VARCHAR(128) PRIMARY KEY, "
                "applied_at TIMESTAMPTZ NOT NULL)"
            )
        )
        for migration_id, upgrade in MIGRATIONS:
            applied = await conn.scalar(
                text(
                    "SELECT 1 FROM schema_migrations "
                    "WHERE migration_id = :migration_id"
                ),
                {"migration_id": migration_id},
            )
            if applied:
                continue
            await upgrade(conn)
            await conn.execute(
                text(
                    "INSERT INTO schema_migrations "
                    "(migration_id, applied_at) VALUES (:migration_id, :applied_at)"
                ),
                {
                    "migration_id": migration_id,
                    "applied_at": datetime.now(UTC).isoformat(),
                },
            )
            logger.info("schema migration aplicada: %s", migration_id)
