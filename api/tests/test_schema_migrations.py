import json

from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.fingerprint import payload_fingerprint
from app.schema_migrations import run_schema_migrations


async def test_payload_fingerprint_upgrade_backfills_legacy_events():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "CREATE TABLE events ("
                "event_id VARCHAR(36) PRIMARY KEY, "
                "payload JSON NOT NULL)"
            )
        )
        payload = {"place_id": "plc_synth01", "shift": "morning"}
        await conn.execute(
            text("INSERT INTO events (event_id, payload) VALUES (:id, :payload)"),
            {"id": "3f8b2c1a-aaaa-4bbb-8ccc-111111111111", "payload": json.dumps(payload)},
        )

    await run_schema_migrations(engine)

    async with engine.connect() as conn:
        columns = {
            c["name"] for c in await conn.run_sync(
                lambda sync_conn: inspect(sync_conn).get_columns("events")
            )
        }
        assert "payload_fingerprint" in columns
        stored = await conn.scalar(
            text(
                "SELECT payload_fingerprint FROM events "
                "WHERE event_id = '3f8b2c1a-aaaa-4bbb-8ccc-111111111111'"
            )
        )
        assert stored == payload_fingerprint(payload)

    # Idempotente: segunda execucao usa schema_migrations e nao falha no ALTER.
    await run_schema_migrations(engine)
    await engine.dispose()
