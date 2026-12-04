"""Citizen-facing shelter API (public when PUBLIC_READ=true, otherwise viewer+).

  GET /api/shelters            search + filters (also the legacy bbox listing used by the command center)
  GET /api/shelters/nearby     radius search around a point (legacy fields kept)
  GET /api/shelters/{id}       detail with per-field provenance, internal grade, capacity, approved media
  GET /api/shelters/capacity   published / field-verified / available-now / real-time occupancy, each with its time
  GET /api/shelters/geojson    points or clusters (sido | grid) for the 3D map
  GET /api/shelters/regions    시도·시군구 list with counts (for the region filter)
  GET /api/shelters/photos/{id} an approved, public photo (EXIF removed on upload)
"""
from __future__ import annotations

import pathlib
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..db import conn, rows
from ..security import User, require
from ..shelters import grade as G
from ..shelters import service as S

router = APIRouter(prefix='/api/shelters', tags=['shelters'])
Viewer = Annotated[User, Depends(require('viewer'))]
DB = Annotated[AsyncConnection, Depends(conn)]

NOTICE = ('등급(A/B/C/U)은 ' + G.DISCLAIMER + ' 일반 민방위 대피시설을 핵폭발 방호시설로 분류하지 않습니다. '
          '실시간 입실 정보가 없는 시설은 잔여 인원을 계산하지 않습니다.')


def protection_label(s: dict[str, Any]) -> str:
    """Legacy label for the older protection_class column (kept for the command center)."""
    if s.get('protection_class') == 'C' and s.get('protection_verified'):
        return 'C형 · 복합방호 성능 검증'
    if s.get('protection_class') == 'B' and s.get('protection_verified'):
        return 'B형 · 낙진 방호성능 검증'
    return 'A형 · 일반 민방위 대피시설 · 핵방호 성능 미확인'


def _csv(v: str | None, allowed: set[str]) -> list[str]:
    if not v:
        return []
    out = [x.strip() for x in v.split(',') if x.strip()]
    bad = [x for x in out if x not in allowed]
    if bad:
        raise HTTPException(422, f'허용되지 않는 값: {", ".join(bad)} (허용: {", ".join(sorted(allowed))})')
    return out


def filters(
    q: str | None = Query(None, max_length=100, description='시설명·주소·관리번호'),
    sido: str | None = Query(None, max_length=20), sigungu: str | None = Query(None, max_length=30),
    underground: bool | None = None,
    area_min: float | None = Query(None, ge=0), area_max: float | None = Query(None, ge=0),
    capacity_min: int | None = Query(None, ge=0), capacity_max: int | None = Query(None, ge=0),
    operating: str | None = Query(None, description='open,closed,full,unknown'),
    accessible: bool | None = None,
    grade: str | None = Query(None, description='A,B,C,U (내부 관리등급)'),
    protection_checked: bool | None = Query(None, description='true → 방호성능 자료가 승인된 시설(A·B)만'),
    emergency_power: bool | None = None, water_supply: bool | None = None,
    type_group: str | None = Query(None, max_length=20),
    lat: float | None = Query(None, ge=-90, le=90), lon: float | None = Query(None, ge=-180, le=180),
    radius_km: float | None = Query(None, gt=0, le=100),
    bbox: str | None = Query(None, description='west,south,east,north'),
) -> S.Filters:
    try:
        bb = S.parse_bbox(bbox)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return S.Filters(q=q, sido=sido, sigungu=sigungu, underground=underground, area_min=area_min, area_max=area_max,
                     cap_min=capacity_min, cap_max=capacity_max, operating=_csv(operating, {'open', 'closed', 'full', 'unknown'}),
                     accessible=accessible, grades=_csv(grade, {'A', 'B', 'C', 'U'}), protection_checked=protection_checked,
                     emergency_power=emergency_power, water_supply=water_supply, type_group=type_group,
                     lat=lat, lon=lon, radius_km=radius_km, bbox=bb)


Flt = Annotated[S.Filters, Depends(filters)]


@router.get('')
async def list_shelters(_: Viewer, c: DB, f: Flt, limit: int = Query(100, ge=1, le=20000), offset: int = Query(0, ge=0),
                        sort: Literal['auto', 'name', 'distance', 'capacity', 'area'] = 'auto') -> dict[str, Any]:
    if f.bbox and limit == 100:
        limit = 3000                      # legacy default of the bbox listing
    res = await S.search(c, f, limit=limit, offset=offset, sort=sort)
    total_db = (await c.execute(text("SELECT count(*) FROM shelters WHERE publish_status = 'published'"))).scalar_one()
    return {**res, 'total_in_db': total_db, 'notice': NOTICE}


@router.get('/nearby')
async def nearby(_: Viewer, c: DB, f: Flt, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180),
                 radius_km: float = Query(2.0, gt=0, le=50), limit: int = Query(30, ge=1, le=200)) -> dict[str, Any]:
    f.lat, f.lon, f.radius_km = lat, lon, radius_km
    res = await S.search(c, f, limit=limit, sort='distance')
    for s in res['items']:
        s['protection_label'] = protection_label(s)
        s['directions'] = {
            'kakao': f"https://map.kakao.com/link/to/{s['name']},{s['lat']},{s['lon']}",
            'naver': f"https://map.naver.com/p/directions/-/{s['lon']},{s['lat']},{s['name']}/-/walk",
        }
    return {'count': res['count'], 'total': res['total'], 'items': res['items'], 'notice': NOTICE,
            'note': '경로는 카카오맵·네이버지도의 실제 도로망 길찾기로 연결됩니다. 통제 정보는 지자체·경찰 발표를 확인하세요.'}


@router.get('/capacity')
async def capacity(_: Viewer, c: DB, f: Flt, ids: str | None = Query(None, description='쉼표로 구분한 시설 id'),
                   limit: int = Query(200, ge=1, le=2000)) -> dict[str, Any]:
    if ids:
        try:
            idl = [int(x) for x in ids.split(',') if x.strip()][:2000]
        except ValueError:
            raise HTTPException(422, 'ids must be integers')
        rs = await c.execute(text(f"SELECT {S.COLS} {S.FROM} WHERE s.publish_status = 'published' AND s.id = ANY(:ids) ORDER BY s.id"), {'ids': idl})
        items = [dict(r._mapping) for r in rs]
    else:
        where, p = f.where()
        items = [dict(r._mapping) for r in await c.execute(text(f'SELECT {S.COLS} {S.FROM}{where} ORDER BY s.id LIMIT :lim'), {**p, 'lim': limit})]
    return {'count': len(items), 'stale_after_min': get_settings().shelter_occupancy_stale_min,
            'items': [{'id': r['id'], 'name': r['name'], 'operating': S.operating_of(r), **S.capacity_of(r)} for r in items],
            'notice': '공시·현장검증·현재 이용 가능·실시간 입실 인원은 서로 다른 값입니다. 실시간 입실 정보가 없는 시설은 잔여 인원을 계산하지 않습니다.'}


@router.get('/geojson')
async def geojson(_: Viewer, c: DB, f: Flt, cluster: Literal['none', 'sido', 'grid'] = 'none',
                  cell_deg: float = Query(0.05, ge=0.001, le=5), limit: int = Query(20000, ge=1, le=50000)) -> dict[str, Any]:
    return await S.geojson(c, f, cluster=None if cluster == 'none' else cluster, cell_deg=cell_deg, limit=limit)


@router.get('/regions')
async def regions(_: Viewer, c: DB) -> dict[str, Any]:
    rs = rows(await c.execute(text("""SELECT sido, sigungu, count(*) AS n FROM shelters WHERE publish_status = 'published' AND sido IS NOT NULL
                                      GROUP BY sido, sigungu ORDER BY sido, sigungu NULLS FIRST""")))
    out: dict[str, dict[str, Any]] = {}
    for r in rs:
        d = out.setdefault(r['sido'], {'sido': r['sido'], 'count': 0, 'sigungu': []})
        d['count'] += r['n']
        if r['sigungu']:
            d['sigungu'].append({'name': r['sigungu'], 'count': r['n']})
    return {'items': list(out.values())}


@router.get('/photos/{pid}')
async def photo(pid: int, _: Viewer, c: DB) -> FileResponse:
    r = (await c.execute(text("""SELECT p.file_path FROM shelter_photos p JOIN shelters s ON s.id = p.shelter_id
        WHERE p.id = :i AND p.status = 'approved' AND p.is_public AND s.publish_status = 'published'"""), {'i': pid})).first()
    if r is None:
        raise HTTPException(404, 'photo not found')
    path = pathlib.Path(r.file_path)
    if not path.is_file():
        raise HTTPException(404, 'photo file missing')
    return FileResponse(path, media_type='image/jpeg', headers={'Cache-Control': 'public, max-age=86400'})


@router.get('/{sid:int}')
async def detail(sid: int, _: Viewer, c: DB) -> dict[str, Any]:
    d = await S.detail(c, sid)
    if d is None:
        raise HTTPException(404, 'shelter not found')
    d['protection_label'] = protection_label(d)
    d['notice'] = NOTICE
    return d
