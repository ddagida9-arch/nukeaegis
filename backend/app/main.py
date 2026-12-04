"""NUKE AEGIS Defense & Disaster Intelligence Platform — API server.

    uvicorn app.main:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from . import bus
from .audit import client_ip
from .config import get_settings
from .db import dispose, engine, migrate
from .pipeline.runner import seed_sources
from .routers import admin, alerts, media_admin, analysis, auth, dispersion, evacuation, public, radiation, report_admin, reports, safe72, scenario, shelter_admin, shelters, site, site_admin, status, training, weather
from .seed import seed_reference, seed_scenarios

VERSION = '1.0.0'
log = logging.getLogger('kgdi.api')


class _NoLocationInLogs(logging.Filter):
    """Evacuation and shelter searches carry user coordinates in the query string: drop the query from access logs."""
    def filter(self, record: logging.LogRecord) -> bool:
        a = record.args
        if isinstance(a, tuple) and len(a) >= 3 and isinstance(a[2], str) and ('/evacuation/' in a[2] or '/shelters' in a[2]) and '?' in a[2]:
            record.args = a[:2] + (a[2].split('?', 1)[0] + '?[위치 제외]',) + a[3:]
        return True


logging.getLogger('uvicorn.access').addFilter(_NoLocationInLogs())


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s %(message)s')
    await migrate()
    await seed_sources()
    await seed_reference()
    await seed_scenarios()
    yield
    await bus.close()
    await dispose()


app = FastAPI(title='NUKE AEGIS Defense & Disaster Intelligence Platform', version=VERSION, lifespan=lifespan,
              docs_url='/api/docs', openapi_url='/api/openapi.json')
s = get_settings()
app.add_middleware(CORSMiddleware, allow_origins=s.cors_list, allow_credentials=False, allow_methods=['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
                   allow_headers=['authorization', 'content-type'])


@app.middleware('http')
async def guard(request: Request, call_next):
    if request.url.path.startswith('/api/') and request.url.path != '/api/health':
        try:
            ok, reset = await bus.allow(client_ip(request) or 'unknown', s.rate_limit_per_minute)
        except Exception:  # Redis down → fail open but log
            ok, reset = True, 0
            log.warning('rate limiter unavailable')
        if not ok:
            return JSONResponse({'detail': 'rate limit exceeded'}, status_code=429, headers={'Retry-After': str(reset)})
    resp = await call_next(request)
    resp.headers.setdefault('X-Content-Type-Options', 'nosniff')
    resp.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    resp.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    return resp


@app.get('/api/health')
async def health() -> dict:
    out = {'version': VERSION, 'time': datetime.now(timezone.utc), 'db': False, 'redis': False}
    try:
        async with engine().connect() as c:
            out['db'] = (await c.execute(text('SELECT 1'))).scalar_one() == 1
            out['postgis'] = (await c.execute(text('SELECT postgis_lib_version()'))).scalar_one()
    except Exception as e:
        out['db_error'] = str(e)[:200]
    try:
        out['redis'] = bool(await bus.r().ping())
    except Exception as e:
        out['redis_error'] = str(e)[:200]
    if out['redis']:
        from .routers.status import worker_alive
        out['worker'] = await worker_alive()
    return out


app.include_router(public.router)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(analysis.router)
app.include_router(weather.router)
app.include_router(scenario.router)
app.include_router(radiation.router)
app.include_router(dispersion.router)
app.include_router(evacuation.router)
app.include_router(shelters.router)
app.include_router(shelter_admin.router)
app.include_router(status.router)
app.include_router(reports.router)
app.include_router(alerts.router)
app.include_router(training.router)
app.include_router(report_admin.router)
app.include_router(report_admin.files)
app.include_router(site.router)
app.include_router(site_admin.router)
app.include_router(media_admin.router)
app.include_router(safe72.router)


@app.websocket('/ws/events')
async def ws_events(ws: WebSocket) -> None:
    """Push channel: {kind: events|weather|ai_report|source_error, ...}. Clients refetch what changed."""
    await ws.accept()
    ps = bus.r().pubsub()
    await ps.subscribe(bus.CHANNEL)
    try:
        await ws.send_json({'kind': 'hello', 'version': VERSION})
        while True:
            msg = await ps.get_message(ignore_subscribe_messages=True, timeout=25)
            if msg and msg.get('type') == 'message':
                await ws.send_text(msg['data'])
            else:
                await ws.send_json({'kind': 'ping'})
            await asyncio.sleep(0.05)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        await ps.unsubscribe(bus.CHANNEL)
        await ps.aclose()
