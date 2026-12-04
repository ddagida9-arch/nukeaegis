"""Evacuation routing API. Location privacy: coordinates in requests are used for the computation only — never stored,
audited or logged (the request log line of the routes endpoints carries no query string; body is not logged)."""
from __future__ import annotations

import json
import shutil
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..evacuation import service
from ..evacuation.store import import_network
from ..scenario.adapters import AdapterError, normalize_geojson
from ..security import User, require

router = APIRouter(prefix='/api/evacuation', tags=['evacuation'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]

Profile = Literal['walk', 'elderly', 'wheelchair', 'car']
Incident = Literal['nuclear', 'radiological', 'chemical', 'flood', 'tsunami', 'earthquake', 'fire', 'landslide', 'general']
Instruction = Literal['shelter_in_place', 'evacuate', 'unknown']


class Point(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class RouteReq(BaseModel):
    origin: Point
    profile: Profile = 'walk'
    incident: Incident = 'general'
    official_instruction: Instruction = 'unknown'
    shelter_id: int | None = None
    max_km: float | None = Field(None, gt=0, le=30)
    consent: bool = Field(..., description='the user agreed to use their location for this calculation')

    @model_validator(mode='after')
    def _consent(self) -> 'RouteReq':
        if not self.consent:
            raise ValueError('location consent is required (consent=true); the location is used only for this calculation and not stored')
        return self


class RecalcReq(RouteReq):
    previous_edge_ids: list[int] = Field(default_factory=list, max_length=20000)


def _strip(res: dict[str, Any]) -> dict[str, Any]:
    res['privacy'] = '입력한 위치는 이 계산에만 쓰였고 서버에 저장하지 않았습니다.'
    return res


@router.post('/routes')
async def routes(body: RouteReq, _: Viewer, c: DB, response: Response) -> dict[str, Any]:
    response.headers['Cache-Control'] = 'no-store'
    return _strip(await service.plan(c, lat=body.origin.lat, lon=body.origin.lon, profile=body.profile, incident=body.incident,
                                     instruction=body.official_instruction, shelter_id=body.shelter_id, max_km=body.max_km))


@router.post('/recalculate')
async def recalculate(body: RecalcReq, _: Viewer, c: DB, response: Response) -> dict[str, Any]:
    """Re-plan from the current position, keeping the chosen shelter when it is still usable, and report whether the
    previous route now crosses new closures or hazards."""
    response.headers['Cache-Control'] = 'no-store'
    return _strip(await service.plan(c, lat=body.origin.lat, lon=body.origin.lon, profile=body.profile, incident=body.incident,
                                     instruction=body.official_instruction, shelter_id=body.shelter_id, prev_edge_ids=body.previous_edge_ids,
                                     max_km=body.max_km))


def _bbox(b: str) -> tuple[float, float, float, float]:
    try:
        w, s, e, n = (float(x) for x in b.split(','))
    except ValueError:
        raise HTTPException(422, 'bbox must be west,south,east,north')
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90) or (e - w) * (n - s) > 25:
        raise HTTPException(422, 'bbox out of range or larger than 25 square degrees')
    return w, s, e, n


@router.get('/shelters')
async def shelters(_: Viewer, c: DB, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180),
                   radius_km: float = Query(3.0, gt=0, le=30), profile: Profile = 'walk') -> dict[str, Any]:
    items = await service.shelters_near(c, lat, lon, radius_km, profile, limit=200)
    return {'count': len(items), 'items': items, 'note': '직선거리 순입니다. 실제 이동 시간은 경로 추천(POST /routes)에서 도로망으로 계산합니다.'}


@router.get('/hazards')
async def hazards(_: Viewer, c: DB, bbox: str, include_expired: bool = False) -> dict[str, Any]:
    p = dict(zip('wsen', _bbox(bbox)))
    cond = '' if include_expired else 'AND (valid_to IS NULL OR valid_to > now())'
    items = rows(await c.execute(text(f"""SELECT id, kind, severity, title, issuer, source_url, verified, valid_from, valid_to, updated_at, is_sample,
        ST_AsGeoJSON(geom)::json AS geometry FROM evac_hazards WHERE ST_Intersects(geom, ST_MakeEnvelope(:w, :s, :e, :n, 4326)) {cond}
        ORDER BY severity, updated_at DESC LIMIT 2000"""), p))
    return {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': i.pop('geometry'), 'properties': i} for i in items],
            'count': len(items), 'verified': sum(i['verified'] for i in items),
            'note': None if any(i['verified'] for i in items) else '이 범위에 검증된 위험지역 정보가 없습니다. 위험이 없다는 뜻이 아닙니다.'}


@router.get('/road-closures')
async def closures(_: Viewer, c: DB, bbox: str, include_expired: bool = False) -> dict[str, Any]:
    p = dict(zip('wsen', _bbox(bbox)))
    cond = '' if include_expired else 'AND (valid_to IS NULL OR valid_to > now())'
    items = rows(await c.execute(text(f"""SELECT id, applies_to, kind, reason, issuer, source_url, official, valid_from, valid_to, updated_at, is_sample,
        ST_AsGeoJSON(geom)::json AS geometry FROM evac_closures WHERE ST_Intersects(geom, ST_MakeEnvelope(:w, :s, :e, :n, 4326)) {cond}
        ORDER BY updated_at DESC LIMIT 2000"""), p))
    return {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': i.pop('geometry'), 'properties': i} for i in items],
            'count': len(items), 'official': sum(i['official'] for i in items),
            'note': '공식 통제정보가 없는 구간을 안전이 확인된 구간으로 간주하지 않습니다.'}


@router.get('/status')
async def status(_: Viewer, c: DB) -> dict[str, Any]:
    from ..evacuation.graph import has_pgrouting
    imps = rows(await c.execute(text("""SELECT id, source, filename, license, data_timestamp, imported_at, edges, is_sample, active,
        ARRAY[ST_XMin(geom_bbox), ST_YMin(geom_bbox), ST_XMax(geom_bbox), ST_YMax(geom_bbox)] AS bbox FROM road_imports ORDER BY imported_at DESC LIMIT 20""")))
    return {'pgrouting': await has_pgrouting(c), 'engine_setting': get_settings().evac_engine, 'imports': imps,
            'traffic': {'connected': False, 'note': '국가교통정보센터 실시간 소통·돌발 정보는 응답 필드가 공개 문서로 확인되지 않아 미구현입니다.'}}


# ------------------------------------------------------------------ operator inputs
class ClosureIn(BaseModel):
    geometry: dict[str, Any]
    applies_to: Literal['all', 'car', 'foot'] = 'all'
    kind: Literal['closed', 'restricted'] = 'closed'
    reason: str = Field(..., min_length=2, max_length=500)
    issuer: str = Field(..., min_length=2, max_length=200)
    source_url: str | None = Field(None, pattern=r'^https?://\S+$')
    official: bool
    valid_from: datetime | None = None
    valid_to: datetime | None = None


class HazardIn(BaseModel):
    geometry: dict[str, Any]
    kind: Literal['flood', 'fire', 'collapse', 'landslide', 'chemical', 'radiological', 'other']
    severity: Literal['avoid', 'caution']
    title: str = Field(..., min_length=2, max_length=300)
    issuer: str = Field(..., min_length=2, max_length=200)
    source_url: str | None = Field(None, pattern=r'^https?://\S+$')
    verified: bool
    valid_from: datetime | None = None
    valid_to: datetime | None = None


def _geom(g: dict[str, Any]) -> str:
    try:
        fc, _ = normalize_geojson(g)
    except AdapterError as e:
        raise HTTPException(422, {'errors': e.errors})
    if len(fc['features']) != 1:
        raise HTTPException(422, 'exactly one geometry is required')
    return json.dumps(fc['features'][0]['geometry'])


@router.post('/road-closures', status_code=201)
async def add_closure(body: ClosureIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    g = _geom(body.geometry)
    rid = (await c.execute(text("""INSERT INTO evac_closures (geom, applies_to, kind, reason, issuer, source_url, official, valid_from, valid_to, created_by)
        VALUES (ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326), :a, :k, :r, :i, :u, :o, COALESCE(:vf, now()), :vt, :uid) RETURNING id"""),
        {'g': g, 'a': body.applies_to, 'k': body.kind, 'r': body.reason, 'i': body.issuer, 'u': body.source_url, 'o': body.official,
         'vf': body.valid_from, 'vt': body.valid_to, 'uid': user.id})).scalar_one()
    await audit(c, 'evac_closure_add', user=user, target=str(rid), detail={'issuer': body.issuer, 'official': body.official}, request=request)
    return {'id': rid}


@router.post('/hazards', status_code=201)
async def add_hazard(body: HazardIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    g = _geom(body.geometry)
    rid = (await c.execute(text("""INSERT INTO evac_hazards (geom, kind, severity, title, issuer, source_url, verified, valid_from, valid_to, created_by)
        VALUES (ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326), :k, :s, :t, :i, :u, :v, COALESCE(:vf, now()), :vt, :uid) RETURNING id"""),
        {'g': g, 'k': body.kind, 's': body.severity, 't': body.title, 'i': body.issuer, 'u': body.source_url, 'v': body.verified,
         'vf': body.valid_from, 'vt': body.valid_to, 'uid': user.id})).scalar_one()
    await audit(c, 'evac_hazard_add', user=user, target=str(rid), detail={'issuer': body.issuer, 'verified': body.verified, 'severity': body.severity}, request=request)
    return {'id': rid}


@router.post('/{kind}/{rid}/end')
async def end_item(kind: Literal['road-closures', 'hazards'], rid: int, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    table = 'evac_closures' if kind == 'road-closures' else 'evac_hazards'
    n = (await c.execute(text(f'UPDATE {table} SET valid_to = now(), updated_at = now() WHERE id = :i AND (valid_to IS NULL OR valid_to > now())'), {'i': rid})).rowcount
    if not n:
        raise HTTPException(404, 'active item not found')
    await audit(c, f'evac_{table}_end', user=user, target=str(rid), request=request)
    return {'ok': True}


class StatusIn(BaseModel):
    operating: Literal['open', 'closed', 'full', 'unknown']
    occupancy: int | None = Field(None, ge=0)
    capacity_override: int | None = Field(None, gt=0)
    accessible: bool | None = None
    reported_by: str = Field(..., min_length=2, max_length=200)
    source_url: str | None = Field(None, pattern=r'^https?://\S+$')


@router.put('/shelters/{sid}/status')
async def shelter_status(sid: int, body: StatusIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    if not (await c.execute(text('SELECT 1 FROM shelters WHERE id = :i'), {'i': sid})).first():
        raise HTTPException(404, 'shelter not found')
    await c.execute(text("""INSERT INTO shelter_status (shelter_id, operating, occupancy, capacity_override, accessible, reported_by, source_url, updated_at)
        VALUES (:i, :o, :occ, :cap, :acc, :by, :u, now())
        ON CONFLICT (shelter_id) DO UPDATE SET operating = EXCLUDED.operating, occupancy = EXCLUDED.occupancy, capacity_override = EXCLUDED.capacity_override,
          accessible = EXCLUDED.accessible, reported_by = EXCLUDED.reported_by, source_url = EXCLUDED.source_url, updated_at = now()"""),
        {'i': sid, 'o': body.operating, 'occ': body.occupancy, 'cap': body.capacity_override, 'acc': body.accessible, 'by': body.reported_by, 'u': body.source_url})
    await audit(c, 'shelter_status', user=user, target=str(sid), detail=body.model_dump(), request=request)
    return {'ok': True}


@router.post('/network', status_code=201)
async def upload_network(user: Admin, c: DB, request: Request, file: UploadFile = File(...), source: str = Form(..., min_length=3)) -> dict[str, Any]:
    """Import an OSM extract (.osm, .osm.pbf, .osm.bz2). Large countries: use the CLI `python -m app.evacuation.import_osm`."""
    name = file.filename or 'upload.osm'
    if not name.endswith(('.osm', '.osm.pbf', '.pbf', '.osm.bz2')):
        raise HTTPException(422, 'expected .osm, .osm.pbf or .osm.bz2')
    lim = get_settings().evac_max_upload_mb * 1024 * 1024
    tmpdir = Path(tempfile.mkdtemp(prefix='osm-'))
    try:
        dst = tmpdir / Path(name).name
        size = 0
        with open(dst, 'wb') as f:
            while chunk := await file.read(1 << 20):
                size += len(chunk)
                if size > lim:
                    raise HTTPException(413, 'file too large — use the CLI importer')
                f.write(chunk)
        try:
            out = await import_network(c, dst, source=source, filename=name)
        except ValueError as e:
            raise HTTPException(422, str(e))
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    await audit(c, 'evac_network_import', user=user, target=str(out['import_id']), detail={'source': source, 'edges': out['edges']}, request=request)
    return out
