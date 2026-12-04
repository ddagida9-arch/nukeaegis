"""Async database access + tiny SQL migration runner (migrations/*.sql applied in order, once)."""
from __future__ import annotations

import pathlib
from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

from .config import get_settings

MIGRATIONS = pathlib.Path(__file__).resolve().parent.parent / 'migrations'
_engine: AsyncEngine | None = None


def engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_async_engine(get_settings().database_url, pool_pre_ping=True, pool_size=10, max_overflow=10)
    return _engine


async def dispose() -> None:
    global _engine
    if _engine is not None:
        await _engine.dispose()
        _engine = None


async def conn() -> AsyncIterator[AsyncConnection]:
    """FastAPI dependency: one transaction per request."""
    async with engine().begin() as c:
        yield c


async def migrate() -> list[str]:
    applied: list[str] = []
    async with engine().begin() as c:
        # serialise concurrent starters (api + worker)
        await c.execute(text('SELECT pg_advisory_xact_lock(724001)'))
        await c.execute(text('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())'))
        done = {r[0] for r in (await c.execute(text('SELECT version FROM schema_migrations'))).all()}
        for f in sorted(MIGRATIONS.glob('*.sql')):
            if f.name in done:
                continue
            raw = await c.get_raw_connection()
            await raw.driver_connection.execute(f.read_text(encoding='utf-8'))  # multi-statement
            await c.execute(text('INSERT INTO schema_migrations (version) VALUES (:v)'), {'v': f.name})
            applied.append(f.name)
    return applied


def rows(result: Any) -> list[dict[str, Any]]:
    return [dict(r._mapping) for r in result]
