"""Worker jobs for environmental radiation: official CAP alerts, platform health checks, model-vs-observation
checks, and the (explicitly enabled) SAMPLE mode loader."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text

from ..config import get_settings
from ..db import engine
from ..pipeline import http
from . import collect, store

log = logging.getLogger('kgdi.radiation')


async def job_rad_cap(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    """Poll the configured CAP 1.2 feed; keep radiation/nuclear-related 'Actual' alerts as OFFICIAL alerts."""
    s = get_settings()
    url = cfg.get('url') or s.rad_cap_url
    if not url:
        raise RuntimeError('CAP feed URL not configured (RAD_CAP_URL or source config.url)')
    xml = await http.get(url, expect='text')
    kw = tuple(k.strip() for k in (cfg.get('keywords') or s.rad_cap_keywords).split(',') if k.strip())
    alerts = collect.parse_cap(xml, keywords=kw)
    async with engine().begin() as c:
        for a in alerts:
            await store.official_alert(c, a, kind='cap')
    return {'alerts': len(alerts)}


async def job_rad_health(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    """System checks (never official): stale stations, late sources, model-vs-observation mismatch."""
    s = get_settings()
    async with engine().begin() as c:
        st = await store.stale_scan(c, factor=float(cfg.get('stale_factor') or s.rad_stale_factor))
        late = await store.source_delay_scan(c, factor=float(cfg.get('stale_factor') or s.rad_stale_factor))
    from ..dispersion.compare import mismatch_scan
    mm = await mismatch_scan()
    return {**st, 'source_delay': late, **mm}


JOBS = {'rad_cap': job_rad_cap, 'rad_health': job_rad_health}


async def load_sample(now: datetime | None = None, user_id: int | None = None) -> dict[str, Any]:
    """SAMPLE MODE: synthetic stations + 24 h of measurements + one sample dispersion run and trajectory file.
    Everything is flagged is_sample and labelled '샘플' / '실측 아님' wherever it is shown."""
    now = now or datetime.now(timezone.utc)
    async with engine().begin() as c:
        ids = await store.upsert_stations(c, collect.sample_stations(), source='SAMPLE MODE', license=collect.SAMPLE_LICENSE, is_sample=True)
        st = await store.insert_measurements(c, collect.sample_measurements(now), ids, source='SAMPLE MODE', license=collect.SAMPLE_LICENSE, is_sample=True)
    from ..dispersion import sample as ds
    from ..dispersion.store import ImportFailed, import_run
    runs = []
    for fmt, data, fname, meta in (
        ('netcdf', ds.plume_netcdf(now), 'sample-plume.nc',
         {'title': '샘플 확산 결과 — 공간선량률 (실제 모델 결과 아님)', 'quantity': 'ambient_dose_equivalent_rate', 'variable': 'dose_rate',
          'spread_variable': 'dose_rate_spread', 'met_data': {'note': '샘플 — 기상장 미사용'}, 'release_info': {'note': '가상의 해상 방출 지점 (샘플)'}}),
        ('hysplit_tdump', ds.trajectory_tdump(now).encode(), 'sample.tdump',
         {'title': '샘플 공기 이동 궤적 (실제 모델 결과 아님)', 'quantity': 'trajectory', 'met_data': {'note': '샘플'}}),
    ):
        try:
            async with engine().begin() as c:
                r = await import_run(c, data, fname, meta | {'format': fmt, 'provenance': ds.SAMPLE_PROV}, user_id=user_id, is_sample=True, auto_approve=True)
            runs.append(r['id'])
        except ImportFailed as e:
            if 'identical file already imported' not in e.errors:
                raise
    return {'stations': len(ids), 'measurements': st, 'runs': runs}


async def clear_sample() -> dict[str, int]:
    import shutil
    from pathlib import Path
    async with engine().begin() as c:
        a = (await c.execute(text('DELETE FROM rad_alerts WHERE is_sample'))).rowcount
        paths = [r[0] for r in (await c.execute(text('DELETE FROM dispersion_runs WHERE is_sample RETURNING file_path'))).all()]
        for p in paths:
            if p:
                shutil.rmtree(Path(p).parent, ignore_errors=True)
        r = len(paths)
        s = (await c.execute(text('DELETE FROM rad_stations WHERE is_sample'))).rowcount
    return {'alerts': a or 0, 'runs': r or 0, 'stations': s or 0}

