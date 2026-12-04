"""Collection worker: runs each enabled source on its interval (asyncio scheduler + Redis locks,
equivalent to a Celery beat/worker pair for this workload), plus daily retention.

    python -m app.worker
"""
from __future__ import annotations

import asyncio
import logging
import signal
from datetime import datetime, timezone

from sqlalchemy import text

from . import bus
from .db import engine, migrate
from .pipeline import store
from .pipeline.runner import run_source, seed_sources
from .seed import seed_reference

log = logging.getLogger('kgdi.worker')
TICK_S = 15


async def due_sources() -> list[str]:
    async with engine().connect() as c:
        rs = await c.execute(text("""
            SELECT key FROM data_sources
            WHERE enabled AND key NOT IN ('shelter_csv', 'radiation_kr', 'rad_csv', 'korad_openapi')
              AND (last_run_at IS NULL OR last_run_at + make_interval(secs => interval_s) <= now())
            ORDER BY last_run_at NULLS FIRST"""))
        return [r.key for r in rs]


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s %(message)s')
    await migrate()
    await seed_sources()
    await seed_reference()
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass
    running: set[asyncio.Task] = set()
    last_retention = 0.0
    while not stop.is_set():
        try:  # heartbeat for /api/health and the connection-status screen
            await bus.r().set('worker:heartbeat', datetime.now(timezone.utc).isoformat(), ex=300)
        except Exception as e:  # noqa: BLE001 — Redis down: keep collecting, the status screen will show the worker as unknown
            log.warning('heartbeat failed: %s', e)
        for key in await due_sources():
            if any(t.get_name() == key for t in running):
                continue
            t = asyncio.create_task(run_source(key), name=key)
            running.add(t)
            t.add_done_callback(running.discard)
        # scheduled reports (each generation is short; at most 5 per tick)
        if await bus.lock('report-schedules', 120):
            try:
                from .reports.schedule import run_due
                n = await run_due()
                if n:
                    log.info('scheduled reports generated: %d', n)
            except Exception as e:  # noqa: BLE001 — never stop the collection loop
                log.warning('report schedules failed: %s', e)
            finally:
                await bus.unlock('report-schedules')
        # approved newsletters whose scheduled time has come (recipients are read at send time)
        if await bus.lock('newsletter-due', 300):
            try:
                from .site.newsletter import run_due as newsletter_due
                async with engine().begin() as c:
                    n = await newsletter_due(c)
                if n:
                    log.info('scheduled newsletters sent: %d', n)
            except Exception as e:  # noqa: BLE001 — never stop the collection loop
                log.warning('newsletter schedule failed: %s', e)
            finally:
                await bus.unlock('newsletter-due')
        if loop.time() - last_retention > 86400 and await bus.lock('retention', 3600):
            async with engine().begin() as c:
                log.info('retention %s', await store.apply_retention(c))
            from .reports.schedule import sweep_old
            log.info('old report files removed: %d', await sweep_old())
            last_retention = loop.time()
        try:
            await asyncio.wait_for(stop.wait(), TICK_S)
        except asyncio.TimeoutError:
            pass
    for t in running:
        t.cancel()
    await bus.close()


if __name__ == '__main__':
    asyncio.run(main())
