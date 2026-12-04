"""Run one source end-to-end: fetch → validate → normalise → dedupe/store → link duplicates → status → publish."""
from __future__ import annotations

import json
import logging
import time
from typing import Any, Awaitable, Callable

from sqlalchemy import text

from .. import bus
from ..adapters import firms, gdacs, open_meteo, shelters, usgs
from ..config import get_settings
from ..db import engine
from ..cost import gate_key
from ..security import decrypt_secret
from . import store
from .sources import SOURCES
from .types import AdapterResult

log = logging.getLogger('kgdi.pipeline')

ENV_KEYS = {'kma_stations': 'kma_apihub_key', 'kma_aws': 'kma_apihub_key', 'kma_warnings': 'kma_apihub_key',
            'kma_ultra_ncst': 'kma_apihub_key', 'kma_ultra_fcst': 'kma_apihub_key', 'kma_vilage_fcst': 'kma_apihub_key', 'firms': 'nasa_firms_map_key', 'open_meteo_grid': 'open_meteo_api_key', 'open_meteo_korea': 'open_meteo_api_key', 'shelter_api': 'shelter_api_key', 'mois_disaster_sms': 'safetydata_key'}


async def _iso3_map() -> dict[str, str]:
    async with engine().connect() as c:
        return {r.iso3: r.iso2 for r in (await c.execute(text('SELECT iso2, iso3 FROM countries'))).all()}


async def _adapter(key: str) -> Callable[[dict[str, Any], str | None], Awaitable[AdapterResult]] | None:
    if key == 'usgs_eq':
        return usgs.fetch
    if key == 'gdacs':
        m = await _iso3_map()
        return lambda cfg, k: gdacs.fetch(cfg, k, m)
    if key == 'open_meteo_grid':
        return open_meteo.fetch_grid
    if key == 'open_meteo_korea':
        return open_meteo.fetch_korea
    if key == 'firms':
        return firms.fetch
    if key == 'shelter_api':
        return shelters.fetch_api
    return None


def api_key_for(src: Any) -> str | None:
    k = decrypt_secret(src.api_key_enc)
    if k:
        return gate_key(ENV_KEYS.get(src.key, ''), k)
    attr = ENV_KEYS.get(src.key)
    return gate_key(attr, getattr(get_settings(), attr)) if attr else None


async def seed_sources() -> None:
    async with engine().begin() as c:
        for s in SOURCES:
            await c.execute(text("""
                INSERT INTO data_sources (key, name, provider, category, url, license, terms_url, enabled, interval_s, requires_key,
                  reliability, retention_days, config)
                VALUES (:key, :name, :provider, :category, :url, :license, :terms_url, :enabled, :interval_s, :requires_key,
                  :reliability, :retention_days, CAST(:config AS jsonb))
                ON CONFLICT (key) DO NOTHING"""), {**s, 'enabled': s.get('enabled', True), 'config': json.dumps(s['config'], ensure_ascii=False)})


async def run_source(key: str, *, force: bool = False) -> dict[str, Any]:
    async with engine().connect() as c:
        src = (await c.execute(text('SELECT * FROM data_sources WHERE key = :k'), {'k': key})).first()
    if src is None:
        raise KeyError(key)
    from ..radiation.jobs import JOBS as RAD_JOBS
    from ..weather.jobs import JOBS as WX_JOBS
    from ..alerts.jobs import JOBS as ALERT_JOBS
    JOBS = {**WX_JOBS, **RAD_JOBS, **ALERT_JOBS}
    if key in JOBS:
        return await _run_job(src, JOBS[key], force)
    if src.category == 'shelter' and (src.config or {}).get('etl'):
        return await run_shelter_source(src, force=force)
    fn = await _adapter(key)
    if fn is None:
        return {'key': key, 'status': 'skipped', 'reason': 'no automatic adapter (manual upload or pending official API)'}
    if not src.enabled and not force:
        return {'key': key, 'status': 'skipped', 'reason': 'disabled'}
    api_key = api_key_for(src)
    if src.requires_key and not api_key:
        await _status(src.id, 'skipped', 0, 0, 'API key not configured')
        return {'key': key, 'status': 'skipped', 'reason': 'API key not configured'}
    if not await bus.lock(f'source:{key}', 600):
        return {'key': key, 'status': 'skipped', 'reason': 'already running'}
    t0 = time.monotonic()
    try:
        res = await fn(dict(src.config or {}), api_key)
        latency = int((time.monotonic() - t0) * 1000)
        async with engine().begin() as c:
            ev = await store.save_events(c, src.id, src.license, res.events)
            nw = await store.save_weather(c, src.id, src.license, res.weather)
            ns = await store.save_shelters(c, src.id, src.license, res.shelters)
            dup = await store.link_duplicates(c) if res.events else 0
        count = len(res.events) + nw + ns
        note = '; '.join(res.notes) or None
        await _status(src.id, 'ok', count, latency, note)
        summary = {'key': key, 'status': 'ok', 'fetched': count, 'inserted': len(ev['inserted']), 'updated': len(ev['updated']),
                   'weather': nw, 'shelters': ns, 'rejected': res.rejected, 'duplicates_linked': dup, 'latency_ms': latency, 'notes': res.notes}
        if ev['inserted'] or ev['updated']:
            await bus.publish('events', {'source': key, 'inserted': ev['inserted'][:500], 'updated': ev['updated'][:500]})
        if nw:
            await bus.publish('weather', {'source': key, 'rows': nw})
        log.info('source %s ok %s', key, summary)
        return summary
    except Exception as e:  # keep the worker alive; record the failure
        latency = int((time.monotonic() - t0) * 1000)
        msg = f'{type(e).__name__}: {e}'[:500]
        await _status(src.id, 'error', 0, latency, msg)
        log.warning('source %s failed: %s', key, msg)
        await bus.publish('source_error', {'source': key, 'error': msg})
        return {'key': key, 'status': 'error', 'error': msg, 'latency_ms': latency}
    finally:
        await bus.unlock(f'source:{key}')


async def _run_job(src: Any, job: Callable[..., Awaitable[dict[str, Any]]], force: bool) -> dict[str, Any]:
    """Weather jobs store their own tables; same enable/key/lock/status handling as the event adapters."""
    if not src.enabled and not force:
        return {'key': src.key, 'status': 'skipped', 'reason': 'disabled'}
    api_key = api_key_for(src)
    has_alt = src.key in ('kma_ultra_ncst', 'kma_ultra_fcst', 'kma_vilage_fcst') and bool(get_settings().data_go_kr_key)
    if src.requires_key and not api_key and not has_alt:
        await _status(src.id, 'skipped', 0, 0, 'API key not configured')
        return {'key': src.key, 'status': 'skipped', 'reason': 'API key not configured'}
    if not await bus.lock(f'source:{src.key}', 3600):
        return {'key': src.key, 'status': 'skipped', 'reason': 'already running'}
    t0 = time.monotonic()
    try:
        out = await job(dict(src.config or {}), api_key)
        latency = int((time.monotonic() - t0) * 1000)
        count = sum(v for v in out.values() if isinstance(v, int)) if isinstance(out, dict) else 0
        await _status(src.id, 'ok', count, latency, '; '.join(out.get('errors', [])[:3]) or None)
        return {'key': src.key, 'status': 'ok', 'latency_ms': latency, **out}
    except Exception as e:
        latency = int((time.monotonic() - t0) * 1000)
        msg = f'{type(e).__name__}: {e}'[:500]
        await _status(src.id, 'error', 0, latency, msg)
        log.warning('source %s failed: %s', src.key, msg)
        return {'key': src.key, 'status': 'error', 'error': msg, 'latency_ms': latency}
    finally:
        await bus.unlock(f'source:{src.key}')


async def _status(source_id: int, status: str, count: int, latency: int, err: str | None) -> None:
    async with engine().begin() as c:
        await c.execute(text("""
            UPDATE data_sources SET last_run_at = now(), last_status = :st, last_count = :n, last_latency_ms = :lat,
              last_error = :err, last_success_at = CASE WHEN :st = 'ok' THEN now() ELSE last_success_at END, updated_at = now()
            WHERE id = :id"""), {'st': status, 'n': count, 'lat': latency, 'err': err, 'id': source_id})


async def run_shelter_source(src: Any, *, force: bool = False, data: bytes | None = None, triggered_by: str = 'scheduler') -> dict[str, Any]:
    """Shelter ETL (app/shelters/etl.py) with the same enable / key / lock handling as the other sources."""
    from ..shelters import etl
    if not src.enabled and not force and data is None:
        return {'key': src.key, 'status': 'skipped', 'reason': 'disabled'}
    api_key = api_key_for(src)
    if data is None and src.requires_key and not api_key:
        await _status(src.id, 'skipped', 0, 0, 'API key not configured')
        return {'key': src.key, 'status': 'skipped', 'reason': 'API key not configured'}
    if not await bus.lock(f'source:{src.key}', 3600):
        return {'key': src.key, 'status': 'skipped', 'reason': 'already running'}
    try:
        async with engine().begin() as c:
            out = await etl.sync_source(c, src, data=data, triggered_by=triggered_by, api_key=api_key)
        if out.get('status') in ('ok', 'partial'):
            await bus.publish('shelters', {'source': src.key, 'run_id': out.get('run_id')})
        return {'key': src.key, **out}
    except Exception as e:  # noqa: BLE001
        msg = f'{type(e).__name__}: {e}'[:500]
        await _status(src.id, 'error', 0, 0, msg)
        log.warning('shelter source %s failed: %s', src.key, msg)
        return {'key': src.key, 'status': 'error', 'error': msg}
    finally:
        await bus.unlock(f'source:{src.key}')


async def import_shelter_csv(data: bytes, source_key: str = 'shelter_csv', triggered_by: str = 'upload') -> dict[str, Any]:
    async with engine().connect() as c:
        src = (await c.execute(text('SELECT * FROM data_sources WHERE key = :k'), {'k': source_key})).first()
    if src is None or src.category != 'shelter':
        raise KeyError(source_key)
    out = await run_shelter_source(src, data=data, triggered_by=triggered_by)
    n = out.get('valid', 0) if out.get('status') in ('ok', 'partial') else 0
    return {'imported': n, 'rejected': out.get('rejected', 0), 'notes': out.get('notes', []) + ([out['error']] if out.get('error') else []), 'sync': out}
