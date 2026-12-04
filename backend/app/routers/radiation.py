"""Environmental radiation: stations, measurements (observations), alerts (official vs system), CSV import, sample mode."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..radiation import collect, jobs, store
from ..security import ROLE_RANK, User, require

router = APIRouter(prefix='/api/radiation', tags=['radiation'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]

KIND_OBS = {'kind': 'observation', 'label_ko': '관측값 (공간선량률)',
            'quantity_note_ko': '관측소의 공간선량률(주변선량당량률, Sv/h)입니다. 공기 중 방사능 농도(Bq/m³)와는 다른 물리량입니다.'}
SAMPLE_LABEL = '샘플 데이터 — 실측값 아님'


def _bbox(b: str | None) -> tuple[float, float, float, float] | None:
    if not b:
        return None
    try:
        w, s, e, n = (float(x) for x in b.split(','))
    except ValueError:
        raise HTTPException(422, 'bbox must be west,south,east,north')
    if not (-180 <= w <= 180 and -180 <= e <= 180 and -90 <= s < n <= 90):
        raise HTTPException(422, 'bbox out of range')
    return w, s, e, n


@router.get('/stations')
async def stations(_: Viewer, c: DB, response: Response, bbox: str | None = None, network: str | None = None,
                   include_sample: bool = Query(True, description='sample-mode stations are always flagged is_sample')) -> dict[str, Any]:
    """Stations with their latest measurement, data age and stale flag."""
    response.headers['Cache-Control'] = 'public, max-age=60'
    bb = _bbox(bbox)
    cond, p = ["s.status <> 'retired'"], {}
    if bb:
        cond.append('ST_Intersects(s.geom::geometry, ST_MakeEnvelope(:w, :s, :e, :n, 4326))')
        p.update(dict(zip('wsen', bb)))
    if network:
        cond.append('s.network = :net')
        p['net'] = network
    if not include_sample:
        cond.append('NOT s.is_sample')
    items = rows(await c.execute(text(f"""
        SELECT s.id, s.network, s.station_id, s.name, s.operator, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon, s.height_m,
               s.detector, s.interval_s, s.status, s.source, s.license, s.is_sample,
               m.observed_at, m.period_s, m.quantity, m.value, m.unit, m.value_nsv_h, m.qc_status, m.qc_flags, m.collected_at
        FROM rad_stations s
        LEFT JOIN LATERAL (SELECT * FROM rad_measurements x WHERE x.station_pk = s.id ORDER BY x.observed_at DESC LIMIT 1) m ON TRUE
        WHERE {' AND '.join(cond)} ORDER BY s.network, s.station_id"""), p))
    now = datetime.now(timezone.utc)
    f = get_settings().rad_stale_factor
    for it in items:
        it['age_s'] = int((now - it['observed_at']).total_seconds()) if it['observed_at'] else None
        it['stale'] = it['age_s'] is None or it['age_s'] > f * it['interval_s']
        it['data_label'] = SAMPLE_LABEL if it['is_sample'] else KIND_OBS['label_ko']
    return {'count': len(items), 'items': items, **KIND_OBS, 'sample_present': any(i['is_sample'] for i in items),
            'units_note_ko': 'value·unit은 기관이 보낸 그대로입니다. value_nsv_h는 Sv 계열 단위일 때만 채워지며, Gy/h·R/h는 다른 물리량이라 변환하지 않습니다.'}


@router.get('/measurements')
async def measurements(_: Viewer, c: DB, station: str = Query(..., description='station pk, or network:station_id'),
                       start: datetime | None = Query(None, alias='from'), end: datetime | None = Query(None, alias='to'),
                       limit: int = Query(2000, ge=1, le=20000)) -> dict[str, Any]:
    if station.isdigit():
        st = rows(await c.execute(text('SELECT id, network, station_id, name, is_sample, interval_s FROM rad_stations WHERE id = :i'), {'i': int(station)}))
    elif ':' in station:
        net, sid = station.split(':', 1)
        st = rows(await c.execute(text('SELECT id, network, station_id, name, is_sample, interval_s FROM rad_stations WHERE network = :n AND station_id = :s'),
                                  {'n': net, 's': sid}))
    else:
        raise HTTPException(422, 'station must be a numeric id or network:station_id')
    if not st:
        raise HTTPException(404, 'station not found')
    end = end or datetime.now(timezone.utc)
    start = start or end - timedelta(hours=24)
    if start >= end or end - start > timedelta(days=366):
        raise HTTPException(422, 'time range must be positive and at most 366 days')
    items = rows(await c.execute(text("""SELECT observed_at, period_s, quantity, value, unit, value_nsv_h, qc_status, qc_flags, collected_at, source, license
        FROM rad_measurements WHERE station_pk = :p AND observed_at BETWEEN :a AND :b ORDER BY observed_at LIMIT :l"""),
        {'p': st[0]['id'], 'a': start, 'b': end, 'l': limit}))
    return {'station': st[0], 'from': start, 'to': end, 'count': len(items), 'items': items, **KIND_OBS,
            'data_label': SAMPLE_LABEL if st[0]['is_sample'] else KIND_OBS['label_ko']}


@router.get('/alerts')
async def alerts(_: Viewer, c: DB, response: Response, origin: Literal['official', 'system', 'all'] = 'all', open_only: bool = True,
                 hours: int = Query(168, ge=1, le=8760)) -> dict[str, Any]:
    """Official alerts (from authorities) and system detections are returned in SEPARATE lists."""
    response.headers['Cache-Control'] = 'no-store'
    cond = ['issued_at > now() - make_interval(hours => :h)']
    if open_only:
        cond.append('resolved_at IS NULL AND (expires_at IS NULL OR expires_at > now())')
    q = f"""SELECT id, origin, kind, severity, title, body, instruction, issuer, source_url, external_id, station_pk, run_id, issued_at, expires_at,
              resolved_at, detail, is_sample, CASE WHEN geom IS NULL THEN NULL ELSE ST_AsGeoJSON(geom)::jsonb END AS geometry
            FROM rad_alerts WHERE {' AND '.join(cond)} AND origin = :o ORDER BY issued_at DESC LIMIT 300"""
    out: dict[str, Any] = {}
    for o in (('official', 'system') if origin == 'all' else (origin,)):
        out[o] = rows(await c.execute(text(q), {'h': hours, 'o': o}))
    return out | {'labels': {'official': '공식 경보 — 발령 기관이 보낸 그대로', 'system': '시스템 자체 탐지 — 자동 점검 결과이며 공식 경보가 아닙니다'}}


class OfficialIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    issuer: str = Field(..., min_length=2, max_length=200, description='issuing authority (required)')
    source_url: str = Field(..., pattern=r'^https?://\S+$', description='link to the original notice (required)')
    severity: Literal['info', 'minor', 'moderate', 'severe', 'extreme'] = 'info'
    body: str = Field('', max_length=5000)
    instruction: str | None = Field(None, max_length=3000)
    issued_at: datetime | None = None
    expires_at: datetime | None = None


@router.post('/alerts/official', status_code=201)
async def add_official(body: OfficialIn, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    """Register an official notice received through another channel (e.g. a ministry press release). Issuer and the link
    to the original are mandatory; the record is shown as official and attributed to that issuer."""
    a = body.model_dump() | {'external_id': f'manual:{body.source_url}', 'issued_at': body.issued_at.isoformat() if body.issued_at else None,
                             'expires_at': body.expires_at.isoformat() if body.expires_at else None}
    rid = await store.official_alert(c, a, kind='manual')
    await audit(c, 'rad_official_alert_add', user=user, target=str(rid), detail={'issuer': body.issuer, 'url': body.source_url}, request=request)
    return {'id': rid}


@router.post('/alerts/{aid}/resolve')
async def resolve_alert(aid: int, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    n = (await c.execute(text("UPDATE rad_alerts SET resolved_at = now() WHERE id = :i AND origin = 'system' AND resolved_at IS NULL"), {'i': aid})).rowcount
    if not n:
        raise HTTPException(404, 'open system alert not found (official alerts end by the issuer’s cancel/expiry)')
    await audit(c, 'rad_system_alert_resolve', user=user, target=str(aid), request=request)
    return {'ok': True}


@router.post('/import-csv', status_code=201)
async def import_csv(user: Operator, c: DB, request: Request, file: UploadFile = File(...),
                     meta: str = Form(..., description='JSON: {network, source, license, mapping{station_id,name?,lat,lon,time,value,unit?}, unit?, quantity?, time_format?, tz?, period_s?}')) -> dict[str, Any]:
    data = await file.read(50 * 1024 * 1024 + 1)
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(413, 'file too large (50 MB)')
    try:
        m = json.loads(meta)
    except json.JSONDecodeError as e:
        raise HTTPException(422, f'invalid meta JSON: {e}')
    errs = [f'{k} is required' for k in ('network', 'source', 'license') if not str(m.get(k) or '').strip()]
    if str(m.get('network', '')).upper() == collect.SAMPLE_NETWORK:
        errs.append('network SAMPLE is reserved for sample mode')
    if errs:
        raise HTTPException(422, {'errors': errs})
    try:
        parsed = collect.parse_csv(data, m.get('mapping') or {}, network=m['network'], unit=m.get('unit'), quantity=m.get('quantity') or 'ambient_dose_equivalent_rate',
                                   time_format=m.get('time_format'), tz=m.get('tz') or 'Asia/Seoul', period_s=m.get('period_s'))
    except collect.ImportError_ as e:
        raise HTTPException(422, {'errors': e.errors})
    ids = await store.upsert_stations(c, parsed.stations.values(), source=m['source'], license=m['license'], is_sample=False)
    st = await store.insert_measurements(c, parsed.measurements, ids, source=m['source'], license=m['license'], is_sample=False)
    await c.execute(text("UPDATE data_sources SET last_run_at = now(), last_success_at = now(), last_status = 'ok', last_count = :n WHERE key = 'rad_csv'"),
                    {'n': st['inserted']})
    await audit(c, 'rad_csv_import', user=user, target=m['network'], detail={'file': file.filename, **st, 'rejected': len(parsed.rejected)}, request=request)
    return {'stations': len(ids), **st, 'rejected': parsed.rejected[:50], 'rejected_count': len(parsed.rejected)}


@router.post('/sample')
async def sample(user: Admin, c: DB, request: Request, action: Literal['load', 'clear'] = 'load') -> dict[str, Any]:
    """SAMPLE MODE (RADIATION_SAMPLE_MODE=true): load or remove clearly labelled synthetic stations, measurements and runs."""
    if action == 'load' and not get_settings().radiation_sample_mode:
        raise HTTPException(409, 'sample mode is off (set RADIATION_SAMPLE_MODE=true to allow loading sample data)')
    out = await (jobs.load_sample(user_id=user.id) if action == 'load' else jobs.clear_sample())
    await audit(c, f'rad_sample_{action}', user=user, detail=out if isinstance(out, dict) else {}, request=request)
    return {'action': action, **out, 'label': SAMPLE_LABEL}


@router.get('/status')
async def status(user: Viewer, c: DB) -> dict[str, Any]:
    src = rows(await c.execute(text("""SELECT key, name, provider, enabled, last_status, last_success_at, last_error, interval_s, config, url
        FROM data_sources WHERE category = 'radiation' ORDER BY key""")))
    counts = rows(await c.execute(text("""SELECT is_sample, count(*) AS stations,
        (SELECT count(*) FROM rad_measurements m JOIN rad_stations s2 ON s2.id = m.station_pk WHERE s2.is_sample = s.is_sample) AS measurements
        FROM rad_stations s GROUP BY is_sample""")))
    return {'sources': src, 'counts': counts, 'sample_mode_enabled': get_settings().radiation_sample_mode,
            'is_admin': ROLE_RANK.get(user.role, 0) >= ROLE_RANK['admin']}
