"""Collection jobs for the weather sources (run by the worker through pipeline.runner)."""
from __future__ import annotations

import asyncio
import json
import logging
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import text

from .. import bus
from ..config import get_settings
from ..db import engine
from ..pipeline.sources import KOREA_CITIES
from . import ecmwf, kma
from .kma_grid import to_grid

log = logging.getLogger('kgdi.weather')
KMA_LICENSE = '공공누리 제1유형 (출처표시: 기상청)'


def kma_points() -> list[tuple[int, int]]:
    pts = []
    for _, _, lat, lon in KOREA_CITIES:
        g = to_grid(lat, lon)
        if g not in pts:
            pts.append(g)
    return pts


async def _source_id(key: str) -> int:
    async with engine().connect() as c:
        return (await c.execute(text('SELECT id FROM data_sources WHERE key = :k'), {'k': key})).scalar_one()


# ---------------------------------------------------------------- storage
async def save_stations(rows: list[dict[str, Any]], source_id: int) -> int:
    if not rows:
        return 0
    async with engine().begin() as c:
        await c.execute(text("""
            INSERT INTO weather_stations (network, stn_id, name_ko, name_en, geom, height_m, address, source_id, collected_at, license)
            VALUES (:network, :stn_id, :name_ko, :name_en, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :height_m, :address, :sid, now(), :lic)
            ON CONFLICT (network, stn_id) DO UPDATE SET name_ko = EXCLUDED.name_ko, name_en = EXCLUDED.name_en, geom = EXCLUDED.geom,
              height_m = EXCLUDED.height_m, address = EXCLUDED.address, collected_at = now()"""),
            [{**r, 'sid': source_id, 'lic': KMA_LICENSE} for r in rows])
    return len(rows)


async def save_aws(rows: list[dict[str, Any]], source_id: int) -> int:
    if not rows:
        return 0
    async with engine().begin() as c:
        await c.execute(text("""
            INSERT INTO station_observations (source_id, network, stn_id, observed_at, collected_at, ta_c, hm_pct, wd_deg, ws_ms, wd_max_deg,
              ws_max_ms, ws1_max_ms, rn_hr1_mm, rn_day_mm, pa_hpa, ps_hpa, raw, license)
            VALUES (:sid, 'AWS', :stn_id, :observed_at, now(), :ta_c, :hm_pct, :wd_deg, :ws_ms, :wd_max_deg, :ws_max_ms, :ws1_max_ms,
              :rn_hr1_mm, :rn_day_mm, :pa_hpa, :ps_hpa, CAST(:raw AS jsonb), :lic)
            ON CONFLICT (source_id, stn_id, observed_at) DO UPDATE SET collected_at = now(), ta_c = EXCLUDED.ta_c, hm_pct = EXCLUDED.hm_pct,
              wd_deg = EXCLUDED.wd_deg, ws_ms = EXCLUDED.ws_ms, wd_max_deg = EXCLUDED.wd_max_deg, ws_max_ms = EXCLUDED.ws_max_ms,
              ws1_max_ms = EXCLUDED.ws1_max_ms, rn_hr1_mm = EXCLUDED.rn_hr1_mm, rn_day_mm = EXCLUDED.rn_day_mm,
              pa_hpa = EXCLUDED.pa_hpa, ps_hpa = EXCLUDED.ps_hpa, raw = EXCLUDED.raw"""),
            [{**r, 'raw': json.dumps(r['raw'], ensure_ascii=False), 'sid': source_id, 'lic': KMA_LICENSE} for r in rows])
    return len(rows)


async def save_grid(rows: list[dict[str, Any]], source_id: int) -> int:
    if not rows:
        return 0
    async with engine().begin() as c:
        await c.execute(text("""
            INSERT INTO kma_grid_values (product, nx, ny, base_at, valid_at, category, value_num, value_text, collected_at, source_id)
            VALUES (:product, :nx, :ny, :base_at, :valid_at, :category, :value_num, :value_text, now(), :sid)
            ON CONFLICT (product, nx, ny, base_at, valid_at, category) DO UPDATE SET value_num = EXCLUDED.value_num,
              value_text = EXCLUDED.value_text, collected_at = now()"""), [{**r, 'sid': source_id} for r in rows])
    return len(rows)


async def save_warnings(rows: list[dict[str, Any]], source_id: int) -> int:
    snap = datetime.now(timezone.utc)
    async with engine().begin() as c:
        for r in rows:
            ext = f"{r['reg_id']}-{r['wrn']}-{r['lvl']}-{r['raw'].get('TM_FC', '')}"
            title = f"{r.get('reg_ko') or r['reg_id']} {r.get('wrn_name') or r['wrn']} (LVL {r.get('lvl')}, CMD {r.get('cmd')})"
            await c.execute(text("""
                INSERT INTO alerts (source_id, external_id, alert_type, level, official, title, body, area, issued_at, effective_at, url,
                  collected_at, license, raw, snapshot_at)
                VALUES (:sid, :ext, :wrn, :lvl, TRUE, :title, :body, :area, :issued, :eff, 'https://www.weather.go.kr/w/weather/warning/status.do',
                  now(), :lic, CAST(:raw AS jsonb), :snap)
                ON CONFLICT (source_id, external_id) DO UPDATE SET title = EXCLUDED.title, level = EXCLUDED.level, area = EXCLUDED.area,
                  effective_at = EXCLUDED.effective_at, raw = EXCLUDED.raw, collected_at = now(), snapshot_at = EXCLUDED.snapshot_at"""),
                {'sid': source_id, 'ext': ext, 'wrn': r['wrn'], 'lvl': r.get('lvl'), 'title': title, 'body': r.get('cmd') or '',
                 'area': r.get('reg_ko'), 'issued': r.get('issued_at') or snap, 'eff': r.get('effective_at'), 'lic': KMA_LICENSE,
                 'raw': json.dumps(r['raw'], ensure_ascii=False), 'snap': snap})
        # an empty snapshot is meaningful too (no warnings in force) — remember when we last looked
        await c.execute(text("UPDATE data_sources SET config = jsonb_set(config, '{last_snapshot}', to_jsonb(CAST(:s AS text))) WHERE id = :id"),
                        {'s': snap.isoformat(), 'id': source_id})
    return len(rows)


# ---------------------------------------------------------------- jobs (return a summary; raise on failure)
async def job_kma_stations(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    sid = await _source_id('kma_stations')
    n = 0
    for net in cfg.get('networks', ['AWS', 'SFC']):
        n += await save_stations(await kma.fetch_stations(key, net), sid)
    return {'stations': n}


async def job_kma_aws(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    sid = await _source_id('kma_aws')
    rows = await kma.fetch_aws_hourly(key)
    n = await save_aws(rows, sid)
    if n:
        await bus.publish('weather', {'source': 'kma_aws', 'rows': n})
    return {'observations': n}


def _vilage_keys(key: str | None) -> dict[str, str | None]:
    s = get_settings()
    return {'apihub_key': key or s.kma_apihub_key, 'datagokr_key': s.data_go_kr_key}


async def _job_vilage(product: str, source_key: str, cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    sid = await _source_id(source_key)
    total, errors = 0, []
    base = kma.base_time(product)
    for nx, ny in kma_points():
        try:
            total += await save_grid(await kma.fetch_vilage(product, nx, ny, base=base, **_vilage_keys(key)), sid)
        except (kma.KmaError, kma.UpstreamError) as e:
            errors.append(f'{nx},{ny}: {e}')
        await asyncio.sleep(0.2)
    if errors and not total:
        raise kma.KmaError('; '.join(errors[:3]))
    return {'values': total, 'base': base.isoformat(), 'errors': errors[:5]}


async def job_kma_ultra_ncst(cfg, key):
    return await _job_vilage('ultra_ncst', 'kma_ultra_ncst', cfg, key)


async def job_kma_ultra_fcst(cfg, key):
    return await _job_vilage('ultra_fcst', 'kma_ultra_fcst', cfg, key)


async def job_kma_vilage_fcst(cfg, key):
    return await _job_vilage('vilage_fcst', 'kma_vilage_fcst', cfg, key)


async def job_kma_warnings(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    sid = await _source_id('kma_warnings')
    rows = await kma.fetch_warnings(key)
    n = await save_warnings(rows, sid)
    await bus.publish('weather_alerts', {'count': n})
    return {'warnings': n}


async def job_ecmwf(cfg: dict[str, Any], key: str | None, *, client: Any | None = None) -> dict[str, Any]:
    s = get_settings()
    sid = await _source_id('ecmwf_ifs')
    run = await asyncio.to_thread(ecmwf.latest_run, client)
    async with engine().connect() as c:
        st = (await c.execute(text('SELECT status FROM model_runs WHERE model = :m AND run_at = :r'), {'m': ecmwf.MODEL, 'r': run})).scalar()
    if st == 'ready':
        return {'run': run.isoformat(), 'status': 'already processed'}
    raw = cfg.get('steps') or s.ecmwf_steps
    steps = [int(x) for x in (raw.split(',') if isinstance(raw, str) else raw)]
    if run.hour in (6, 18):
        steps = [x for x in steps if x <= 90]  # 06/18 UTC runs go to 90 h
    async with engine().begin() as c:
        await c.execute(text("""INSERT INTO model_runs (model, run_at, status, source_id, license) VALUES (:m, :r, 'processing', :sid, :lic)
            ON CONFLICT (model, run_at) DO UPDATE SET status = 'processing', started_at = now(), error = NULL"""),
                        {'m': ecmwf.MODEL, 'r': run, 'sid': sid, 'lic': ecmwf.LICENSE})
    done: list[int] = []
    tmp = Path(tempfile.mkdtemp(prefix='ecmwf-'))
    try:
        for step in steps:
            files = await asyncio.to_thread(ecmwf.download_step, run, step, tmp, client)
            arrays, grid = await asyncio.to_thread(ecmwf.process_files, files)
            if not arrays:
                raise RuntimeError(f'no fields decoded for step {step}')
            path = await asyncio.to_thread(ecmwf.save_field, run, step, arrays, grid)
            async with engine().begin() as c:
                await c.execute(text("""INSERT INTO model_fields (model, run_at, step_h, valid_at, path, variables, grid)
                    VALUES (:m, :r, :s, :v, :p, :vars, CAST(:g AS jsonb))
                    ON CONFLICT (model, run_at, step_h) DO UPDATE SET path = EXCLUDED.path, variables = EXCLUDED.variables, grid = EXCLUDED.grid, collected_at = now()"""),
                    {'m': ecmwf.MODEL, 'r': run, 's': step, 'v': ecmwf.valid_time(run, step), 'p': str(path), 'vars': sorted(arrays), 'g': json.dumps(grid)})
            for f in files:
                f.unlink(missing_ok=True)
            done.append(step)
        async with engine().begin() as c:
            await c.execute(text("UPDATE model_runs SET status = 'ready', steps = :st, finished_at = now() WHERE model = :m AND run_at = :r"),
                            {'st': done, 'm': ecmwf.MODEL, 'r': run})
        await prune_runs(s.ecmwf_keep_runs)
        await bus.publish('weather', {'source': 'ecmwf_ifs', 'run': run.isoformat(), 'steps': done})
        return {'run': run.isoformat(), 'steps': done}
    except Exception as e:
        async with engine().begin() as c:
            await c.execute(text("UPDATE model_runs SET status = CASE WHEN :n > 0 THEN 'ready' ELSE 'failed' END, steps = :st, error = :e, finished_at = now() WHERE model = :m AND run_at = :r"),
                            {'n': len(done), 'st': done, 'e': str(e)[:500], 'm': ecmwf.MODEL, 'r': run})
        raise
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


async def prune_runs(keep: int) -> int:
    async with engine().begin() as c:
        old = (await c.execute(text("""SELECT run_at FROM model_runs WHERE model = :m ORDER BY run_at DESC OFFSET :k"""), {'m': ecmwf.MODEL, 'k': keep})).scalars().all()
        for r in old:
            paths = (await c.execute(text('SELECT path FROM model_fields WHERE model = :m AND run_at = :r'), {'m': ecmwf.MODEL, 'r': r})).scalars().all()
            for p in paths:
                Path(p).unlink(missing_ok=True)
            await c.execute(text('DELETE FROM model_runs WHERE model = :m AND run_at = :r'), {'m': ecmwf.MODEL, 'r': r})
    return len(old)


JOBS = {
    'kma_stations': job_kma_stations, 'kma_aws': job_kma_aws, 'kma_ultra_ncst': job_kma_ultra_ncst, 'kma_ultra_fcst': job_kma_ultra_fcst,
    'kma_vilage_fcst': job_kma_vilage_fcst, 'kma_warnings': job_kma_warnings, 'ecmwf_ifs': job_ecmwf,
}
