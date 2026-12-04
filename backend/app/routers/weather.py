"""Weather API — observations, KMA nowcast/forecasts, ECMWF model fields, official warnings, stations.

Every response labels each block with `kind`:
  observation (measured at a station) · analysis (KMA 초단기실황 grid analysis) · forecast (KMA / ECMWF)
and carries the relevant times: observed_at / base_at (issue) / valid_at / run_at / collected_at.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..config import get_settings
from ..db import conn, rows
from ..pipeline.http import UpstreamError
from ..security import User, require
from ..weather import ecmwf, kma
from ..weather.jobs import _source_id, save_grid
from ..weather.kma_grid import in_grid, to_grid

router = APIRouter(prefix='/api/weather', tags=['weather'])
Viewer = Annotated[User, Depends(require('viewer'))]
DB = Annotated[AsyncConnection, Depends(conn)]

KMA_SRC = '기상청 (KMA)'
KMA_LIC = '공공누리 제1유형 (출처표시: 기상청)'
LEVEL_NAMES = {'10m': '지상 10m', '850hPa': '850hPa (약 1.5km)', '500hPa': '500hPa (약 5.5km)', '250hPa': '250hPa (약 10km, 제트기류)'}
SCALARS = {'t2m_c': ('2m 기온', '°C'), 'msl_hpa': ('해면기압', 'hPa'), 'tp_mm': ('누적 강수량 (예보 시작부터)', 'mm'),
           'gust_ms': ('10m 최대 돌풍 (직전 후처리 구간)', 'm/s'), 'speed10': ('10m 풍속', 'm/s')}
UNAVAILABLE_GUST = {'item': '순간최대풍속 (관측)', 'reason': '공식 문서로 확인된 AWS 정시자료 항목에는 1분 평균 최대풍속까지만 있어 순간최대풍속은 표시하지 않습니다. ECMWF 돌풍(예보)은 예보 블록에 따로 표시합니다.'}


def cache(resp: Response, seconds: int) -> None:
    resp.headers['Cache-Control'] = f'public, max-age={seconds}'


def in_korea(lat: float, lon: float) -> bool:
    return 32.0 <= lat <= 39.5 and 124.0 <= lon <= 131.5


def kma_keys() -> dict[str, str | None]:
    s = get_settings()
    return {'apihub_key': s.kma_apihub_key, 'datagokr_key': s.data_go_kr_key}


def _parse_bbox(b: str | None) -> tuple[float, float, float, float] | None:
    if not b:
        return None
    try:
        w, s, e, n = (float(x) for x in b.split(','))
    except ValueError:
        raise HTTPException(422, 'bbox must be west,south,east,north')
    if not (-90 <= s < n <= 90 and -180 <= w <= 180 and -180 <= e <= 180):
        raise HTTPException(422, 'bbox out of range')
    return w, s, e, n


# ---------------------------------------------------------------- ECMWF helpers
async def latest_run(c: AsyncConnection) -> dict[str, Any] | None:
    r = rows(await c.execute(text("""SELECT run_at, steps, finished_at FROM model_runs WHERE model = :m AND status = 'ready'
        AND cardinality(steps) > 0 ORDER BY run_at DESC LIMIT 1"""), {'m': ecmwf.MODEL}))
    return r[0] if r else None


async def pick_field(c: AsyncConnection, time: datetime | None, step: int | None) -> dict[str, Any]:
    run = await latest_run(c)
    if not run:
        raise HTTPException(404, 'ECMWF 예보장이 아직 수집되지 않았습니다 (워커의 ecmwf_ifs 수집을 확인하세요)')
    if step is None:
        t = time or datetime.now(timezone.utc)
        q = text("""SELECT step_h, valid_at, path, variables, grid FROM model_fields WHERE model = :m AND run_at = :r
                    ORDER BY abs(extract(epoch FROM valid_at - :t)) LIMIT 1""")
        f = rows(await c.execute(q, {'m': ecmwf.MODEL, 'r': run['run_at'], 't': t}))
    else:
        f = rows(await c.execute(text('SELECT step_h, valid_at, path, variables, grid FROM model_fields WHERE model = :m AND run_at = :r AND step_h = :s'),
                                 {'m': ecmwf.MODEL, 'r': run['run_at'], 's': step}))
    if not f:
        raise HTTPException(404, 'requested forecast step is not available')
    return {**f[0], 'run_at': run['run_at'], 'steps': run['steps']}


def _round(a: np.ndarray, nd: int = 1) -> list[list[float | None]]:
    a = np.round(a.astype(np.float64), nd)
    return [[None if not math.isfinite(x) else float(x) for x in row] for row in a]


# ---------------------------------------------------------------- endpoints
@router.get('/runs')
async def runs(_: Viewer, c: DB, response: Response) -> dict[str, Any]:
    """Available ECMWF forecast run and its valid times (for the time slider)."""
    cache(response, 300)
    run = await latest_run(c)
    if not run:
        return {'run': None, 'times': [], 'kind': 'forecast', 'source': 'ECMWF IFS (open data)'}
    fs = rows(await c.execute(text('SELECT step_h, valid_at FROM model_fields WHERE model = :m AND run_at = :r ORDER BY step_h'),
                              {'m': ecmwf.MODEL, 'r': run['run_at']}))
    return {'run': {'model': ecmwf.MODEL, 'run_at': run['run_at'], 'processed_at': run['finished_at']}, 'times': fs,
            'levels': [{'id': k, 'name': v} for k, v in LEVEL_NAMES.items()], 'scalars': [{'id': k, 'name': v[0], 'unit': v[1]} for k, v in SCALARS.items()],
            'kind': 'forecast', 'source': 'ECMWF IFS 0.25° (open data)', 'license': ecmwf.LICENSE}


@router.get('/wind-field')
async def wind_field(_: Viewer, c: DB, response: Response,
                     level: str = Query('10m', description='10m | 850hPa | 500hPa | 250hPa'),
                     time: datetime | None = Query(None, description='valid time (ISO 8601); nearest available step'),
                     step: int | None = Query(None, ge=0, le=360),
                     bbox: str | None = Query(None, description='west,south,east,north'),
                     stride: int = Query(2, ge=1, le=10, description='take every n-th 1° grid point')) -> dict[str, Any]:
    if level not in ecmwf.LEVELS:
        raise HTTPException(422, f'level must be one of {list(ecmwf.LEVELS)}')
    f = await pick_field(c, time, step)
    box = _parse_bbox(bbox)
    key = f"wf:{f['run_at'].isoformat()}:{f['step_h']}:{level}:{bbox}:{stride}"
    hit = await bus.cache_get(key)
    if hit:
        cache(response, 600)
        return hit
    arrays, grid = ecmwf.load_field(f['path'])
    uk, vk = ecmwf.LEVELS[level]
    if uk not in arrays or vk not in arrays:
        raise HTTPException(404, f'{level} wind not in this step')
    u, lats, lons = ecmwf.subset(arrays[uk], grid, box, stride)
    v, _, _ = ecmwf.subset(arrays[vk], grid, box, stride)
    out = {
        'kind': 'forecast', 'label': 'ECMWF 예보 (관측값 아님)', 'source': 'ECMWF IFS 0.25° open data, 1° 표본', 'license': ecmwf.LICENSE,
        'run_at': f['run_at'], 'step_h': f['step_h'], 'valid_at': f['valid_at'], 'level': level, 'level_name': LEVEL_NAMES[level],
        'units': 'm/s', 'convention': 'u: 동쪽(+), v: 북쪽(+)', 'lats': [round(float(x), 3) for x in lats], 'lons': [round(float(x), 3) for x in lons],
        'u': _round(u), 'v': _round(v),
    }
    await bus.cache_set(key, out, 3600)
    cache(response, 600)
    return out


@router.get('/field')
async def scalar_field(_: Viewer, c: DB, response: Response,
                       var: str = Query(..., description='t2m_c | msl_hpa | tp_mm | gust_ms | speed10'),
                       time: datetime | None = None, step: int | None = Query(None, ge=0, le=360),
                       bbox: str | None = None, stride: int = Query(2, ge=1, le=10)) -> dict[str, Any]:
    if var not in SCALARS:
        raise HTTPException(422, f'var must be one of {list(SCALARS)}')
    f = await pick_field(c, time, step)
    box = _parse_bbox(bbox)
    key = f"sf:{f['run_at'].isoformat()}:{f['step_h']}:{var}:{bbox}:{stride}"
    hit = await bus.cache_get(key)
    if hit:
        cache(response, 600)
        return hit
    arrays, grid = ecmwf.load_field(f['path'])
    if var == 'speed10':
        if 'u10' not in arrays:
            raise HTTPException(404, '10m wind not in this step')
        a = np.hypot(arrays['u10'], arrays['v10'])
    elif var not in arrays:
        raise HTTPException(404, f'{var} not available at step {f["step_h"]} (accumulations and gusts start after step 0)')
    else:
        a = arrays[var]
    sub, lats, lons = ecmwf.subset(a, grid, box, stride)
    finite = sub[np.isfinite(sub)]
    out = {'kind': 'forecast', 'label': 'ECMWF 예보 (관측값 아님)', 'source': 'ECMWF IFS 0.25° open data, 1° 표본', 'license': ecmwf.LICENSE,
           'run_at': f['run_at'], 'step_h': f['step_h'], 'valid_at': f['valid_at'], 'var': var, 'name': SCALARS[var][0], 'unit': SCALARS[var][1],
           'min': float(finite.min()) if finite.size else None, 'max': float(finite.max()) if finite.size else None,
           'lats': [round(float(x), 3) for x in lats], 'lons': [round(float(x), 3) for x in lons], 'values': _round(sub)}
    await bus.cache_set(key, out, 3600)
    cache(response, 600)
    return out


async def _station_obs(c: AsyncConnection, lat: float, lon: float) -> dict[str, Any] | None:
    r = rows(await c.execute(text("""
        SELECT s.stn_id, s.name_ko, s.network, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon, s.height_m,
               ST_Distance(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000 AS distance_km,
               o.observed_at, o.collected_at, o.ta_c, o.hm_pct, o.wd_deg, o.ws_ms, o.wd_max_deg, o.ws_max_ms, o.ws1_max_ms,
               o.rn_hr1_mm, o.rn_day_mm, o.pa_hpa, o.ps_hpa
        FROM weather_stations s
        JOIN LATERAL (SELECT * FROM station_observations o WHERE o.stn_id = s.stn_id AND o.observed_at > now() - interval '3 hours'
                      ORDER BY o.observed_at DESC LIMIT 1) o ON TRUE
        WHERE s.network = 'AWS' AND ST_DWithin(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, 30000)
        ORDER BY distance_km LIMIT 1"""), {'lat': lat, 'lon': lon}))
    if not r:
        return None
    o = r[0]
    return {
        'kind': 'observation', 'label': '관측값 · 기상청 AWS 정시자료', 'source': KMA_SRC, 'license': KMA_LIC,
        'station': {k: o[k] for k in ('stn_id', 'name_ko', 'lat', 'lon', 'height_m')} | {'distance_km': round(o['distance_km'], 1)},
        'observed_at': o['observed_at'], 'collected_at': o['collected_at'],
        'values': {
            'temperature_c': o['ta_c'], 'humidity_pct': o['hm_pct'], 'wind_dir_deg': o['wd_deg'], 'wind_speed_ms': o['ws_ms'],
            'wind_max_10min_ms': o['ws_max_ms'], 'wind_max_10min_dir_deg': o['wd_max_deg'], 'wind_max_1min_ms': o['ws1_max_ms'],
            'precip_1h_mm': o['rn_hr1_mm'], 'precip_day_mm': o['rn_day_mm'], 'pressure_station_hpa': o['pa_hpa'], 'pressure_sea_hpa': o['ps_hpa'],
        },
        'definitions': {'wind_speed_ms': '정시 10분 평균 풍속', 'wind_max_10min_ms': '과거 60분간 10분 평균 바람 중 최대풍속',
                        'wind_max_1min_ms': '과거 60분간 1분 평균 바람 중 최대풍속 (순간풍속 아님)'},
    }


async def _kma_grid(c: AsyncConnection, product: str, nx: int, ny: int, live: bool) -> list[dict[str, Any]]:
    """Latest stored issue for the grid cell; fetch live (and store) when missing and a key is configured."""
    q = text("""SELECT base_at, valid_at, category, value_num, value_text, collected_at FROM kma_grid_values
                WHERE product = :p AND nx = :x AND ny = :y AND base_at = (SELECT max(base_at) FROM kma_grid_values WHERE product = :p AND nx = :x AND ny = :y)
                ORDER BY valid_at, category""")
    got = rows(await c.execute(q, {'p': product, 'x': nx, 'y': ny}))
    fresh = got and got[0]['base_at'] >= kma.base_time(product) - timedelta(hours=3 if product == 'vilage_fcst' else 1)
    keys = kma_keys()
    if (not fresh) and live and (keys['apihub_key'] or keys['datagokr_key']):
        ck = f'kma:{product}:{nx}:{ny}:{kma.base_time(product).isoformat()}'
        if not await bus.cache_get(ck):
            try:
                vals = await kma.fetch_vilage(product, nx, ny, **keys)
                key = {'ultra_ncst': 'kma_ultra_ncst', 'ultra_fcst': 'kma_ultra_fcst', 'vilage_fcst': 'kma_vilage_fcst'}[product]
                await save_grid(vals, await _source_id(key))
                await bus.cache_set(ck, 1, 900)
            except (kma.KmaError, UpstreamError):
                await bus.cache_set(ck, 1, 300)  # don't hammer the API when it fails
            got = rows(await c.execute(q, {'p': product, 'x': nx, 'y': ny}))
    return got


def _grid_block(product: str, vals: list[dict[str, Any]]) -> dict[str, Any] | None:
    if not vals:
        return None
    label = {'ultra_ncst': '초단기실황 · 5km 격자 분석값 (관측소 실측 아님)', 'ultra_fcst': '초단기예보 (6시간)', 'vilage_fcst': '단기예보'}[product]
    by_time: dict[Any, dict[str, Any]] = {}
    for v in vals:
        d = kma.describe(v['category'], v['value_text'])
        by_time.setdefault(v['valid_at'], {})[v['category']] = {'value': v['value_num'], 'text': v['value_text'], **d}
    items = [{'valid_at': t, 'values': vv} for t, vv in sorted(by_time.items(), key=lambda x: x[0])]
    return {'kind': 'analysis' if product == 'ultra_ncst' else 'forecast', 'product': product, 'label': label, 'source': KMA_SRC, 'license': KMA_LIC,
            'base_at': vals[0]['base_at'], 'collected_at': max(v['collected_at'] for v in vals), 'items': items}


@router.get('/current')
async def current(_: Viewer, c: DB, response: Response, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180),
                  live: bool = Query(True, description='fetch KMA nowcast on demand when not yet collected')) -> dict[str, Any]:
    """Latest available values for a point, as separate blocks: observation, analysis (KMA nowcast), model forecast."""
    cache(response, 120)
    korea = in_korea(lat, lon)
    nx, ny = to_grid(lat, lon) if korea else (None, None)
    out: dict[str, Any] = {'location': {'lat': lat, 'lon': lon, 'in_korea': korea, 'kma_grid': {'nx': nx, 'ny': ny} if korea and in_grid(nx, ny) else None},
                           'observation': None, 'analysis': None, 'model': None, 'unavailable': [], 'generated_at': datetime.now(timezone.utc)}
    if korea:
        out['observation'] = await _station_obs(c, lat, lon)
        if out['observation'] is None:
            out['unavailable'].append({'item': '관측값', 'reason': '30km 안에 최근 3시간 AWS 관측이 없거나 KMA 키가 설정되지 않았습니다.'})
        if in_grid(nx, ny):
            out['analysis'] = _grid_block('ultra_ncst', await _kma_grid(c, 'ultra_ncst', nx, ny, live))
            if out['analysis'] is None:
                out['unavailable'].append({'item': '초단기실황', 'reason': '이 격자의 실황이 아직 수집되지 않았고, 즉시 조회도 되지 않았습니다 (KMA 키 미설정 또는 API 오류).'})
        out['unavailable'].append(UNAVAILABLE_GUST)
    else:
        out['unavailable'].append({'item': '관측값', 'reason': '한반도 밖은 공식 관측 API가 연동되지 않았습니다. 아래 값은 예보입니다.'})
    try:
        f = await pick_field(c, datetime.now(timezone.utc), None)
        arrays, grid = ecmwf.load_field(f['path'])
        s = ecmwf.sample(arrays, grid, lat, lon)
        has_wind = s.get('u10') is not None and s.get('v10') is not None
        spd, dr = ecmwf.speed_dir(s['u10'], s['v10']) if has_wind else (None, None)
        out['model'] = {'kind': 'forecast', 'label': 'ECMWF 예보 (관측값 아님)', 'source': 'ECMWF IFS 0.25° open data', 'license': ecmwf.LICENSE,
                        'run_at': f['run_at'], 'step_h': f['step_h'], 'valid_at': f['valid_at'],
                        'values': {'temperature_c': s.get('t2m_c'), 'pressure_sea_hpa': s.get('msl_hpa'), 'wind_speed_ms': None if spd is None else round(float(spd), 1),
                                   'wind_dir_deg': None if dr is None else round(float(dr)), 'gust_ms': s.get('gust_ms'), 'precip_accum_mm': s.get('tp_mm')}}
    except HTTPException:
        out['unavailable'].append({'item': 'ECMWF 예보', 'reason': '아직 수집된 ECMWF 예보장이 없습니다.'})
    return out


@router.get('/forecast')
async def forecast(_: Viewer, c: DB, response: Response, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180),
                   hours: int = Query(48, ge=1, le=240), live: bool = True) -> dict[str, Any]:
    """Forecasts only (never observations): KMA 초단기예보 + 단기예보 (Korea) and ECMWF point series."""
    cache(response, 300)
    korea = in_korea(lat, lon)
    out: dict[str, Any] = {'location': {'lat': lat, 'lon': lon, 'in_korea': korea}, 'kma_ultra': None, 'kma_short': None, 'ecmwf': None,
                           'generated_at': datetime.now(timezone.utc)}
    until = datetime.now(timezone.utc) + timedelta(hours=hours)
    if korea:
        nx, ny = to_grid(lat, lon)
        if in_grid(nx, ny):
            out['location']['kma_grid'] = {'nx': nx, 'ny': ny}
            b = _grid_block('ultra_fcst', await _kma_grid(c, 'ultra_fcst', nx, ny, live))
            if b:
                b['items'] = [i for i in b['items'] if i['valid_at'] <= until]
            out['kma_ultra'] = b
            b = _grid_block('vilage_fcst', await _kma_grid(c, 'vilage_fcst', nx, ny, live))
            if b:
                b['items'] = [i for i in b['items'] if i['valid_at'] <= until]
            out['kma_short'] = b
    run = await latest_run(c)
    if run:
        fs = rows(await c.execute(text("""SELECT step_h, valid_at, path FROM model_fields WHERE model = :m AND run_at = :r AND valid_at <= :u
                                          AND valid_at >= now() - interval '3 hours' ORDER BY step_h"""), {'m': ecmwf.MODEL, 'r': run['run_at'], 'u': until}))
        series = []
        for f in fs:
            arrays, grid = ecmwf.load_field(f['path'])
            s = ecmwf.sample(arrays, grid, lat, lon)
            has_wind = s.get('u10') is not None and s.get('v10') is not None
            spd, dr = ecmwf.speed_dir(s['u10'], s['v10']) if has_wind else (None, None)
            series.append({'step_h': f['step_h'], 'valid_at': f['valid_at'], 'temperature_c': s.get('t2m_c'), 'pressure_sea_hpa': s.get('msl_hpa'),
                           'wind_speed_ms': None if spd is None else round(float(spd), 1), 'wind_dir_deg': None if dr is None else round(float(dr)), 'gust_ms': s.get('gust_ms'), 'precip_accum_mm': s.get('tp_mm')})
        out['ecmwf'] = {'kind': 'forecast', 'label': 'ECMWF IFS 예보', 'source': 'ECMWF IFS 0.25° open data', 'license': ecmwf.LICENSE,
                        'run_at': run['run_at'], 'items': series}
    return out


@router.get('/alerts')
async def alerts(_: Viewer, c: DB, response: Response) -> dict[str, Any]:
    """KMA 기상특보 현황 (latest snapshot). LVL/CMD are returned as delivered (code tables not published with the API)."""
    cache(response, 60)
    src = rows(await c.execute(text("SELECT id, enabled, last_status, last_success_at, last_error, config FROM data_sources WHERE key = 'kma_warnings'")))
    if not src:
        raise HTTPException(503, 'warning source not configured')
    s = src[0]
    snap = (s['config'] or {}).get('last_snapshot')
    items = []
    if snap:
        items = rows(await c.execute(text("""SELECT external_id, alert_type AS wrn, level AS lvl, area AS reg_ko, raw->>'REG_ID' AS reg_id,
            raw->>'REG_UP_KO' AS reg_up_ko, raw->>'CMD' AS cmd, issued_at, effective_at, collected_at FROM alerts
            WHERE source_id = :sid AND snapshot_at = :snap ORDER BY issued_at DESC"""), {'sid': s['id'], 'snap': datetime.fromisoformat(snap)}))
        for it in items:
            it['wrn_name'] = kma.WRN_NAMES.get(it['wrn'])
    return {'kind': 'official', 'source': '기상청 특보현황 (API허브 wrn_now_data.php)', 'license': KMA_LIC, 'snapshot_at': snap,
            'connected': s['last_status'] == 'ok', 'last_error': s['last_error'], 'count': len(items), 'items': items,
            'notes': ['LVL(특보수준)·CMD(특보명령)는 기상청이 보낸 코드값 그대로입니다.', '특보 구역의 지도 경계는 이 API로 제공되지 않아 목록으로만 표시합니다.'],
            'official_url': 'https://www.weather.go.kr/w/weather/warning/status.do'}


@router.get('/stations')
async def stations(_: Viewer, c: DB, response: Response, bbox: str | None = None, network: str = Query('AWS', pattern='^(AWS|SFC)$'),
                   with_latest: bool = True, limit: int = Query(800, ge=1, le=5000)) -> dict[str, Any]:
    cache(response, 300)
    box = _parse_bbox(bbox)
    where, p = ['s.network = :n'], {'n': network, 'limit': limit}
    if box:
        where.append('ST_Intersects(s.geom::geometry, ST_MakeEnvelope(:w, :s, :e, :nn, 4326))')
        p.update(w=box[0], s=box[1], e=box[2], nn=box[3])
    latest = """LEFT JOIN LATERAL (SELECT observed_at, ta_c, hm_pct, wd_deg, ws_ms, rn_hr1_mm FROM station_observations o
                 WHERE o.stn_id = s.stn_id AND o.observed_at > now() - interval '3 hours' ORDER BY observed_at DESC LIMIT 1) o ON TRUE""" if with_latest else ''
    cols = ', o.observed_at, o.ta_c, o.hm_pct, o.wd_deg, o.ws_ms, o.rn_hr1_mm' if with_latest else ''
    items = rows(await c.execute(text(f"""SELECT s.network, s.stn_id, s.name_ko, s.name_en, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon,
        s.height_m, s.collected_at {cols} FROM weather_stations s {latest} WHERE {' AND '.join(where)} ORDER BY s.stn_id LIMIT :limit"""), p))
    return {'network': network, 'count': len(items), 'items': items, 'source': KMA_SRC, 'license': KMA_LIC,
            'kind': 'observation' if with_latest else 'reference'}


@router.get('/status')
async def status(_: Viewer, c: DB) -> dict[str, Any]:
    src = rows(await c.execute(text("""SELECT key, name, enabled, requires_key, (api_key_enc IS NOT NULL) AS has_key, interval_s, last_status,
        last_success_at, last_error, last_count FROM data_sources WHERE key LIKE 'kma_%' OR key = 'ecmwf_ifs' ORDER BY key""")))
    s = get_settings()
    for r in src:
        r['env_key'] = bool(s.kma_apihub_key) if r['key'].startswith('kma_') else None
    return {'sources': src, 'data_go_kr_key': bool(s.data_go_kr_key), 'run': await latest_run(c)}
