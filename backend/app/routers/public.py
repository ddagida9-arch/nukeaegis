"""Read API for the command center (public when PUBLIC_READ=true, otherwise viewer+)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..adapters import open_meteo
from ..db import conn, rows
from ..pipeline import risk
from ..pipeline.http import UpstreamError
from ..pipeline.runner import api_key_for
from ..security import User, require

router = APIRouter(prefix='/api', tags=['read'])
Viewer = Annotated[User, Depends(require('viewer'))]
DB = Annotated[AsyncConnection, Depends(conn)]

EVENT_COLS = """
  e.id, s.key AS source, s.name AS source_name, s.reliability AS source_reliability, e.external_id, e.domain, e.category, e.title,
  e.description, e.country_iso2, e.place, ST_Y(e.geom::geometry) AS lat, ST_X(e.geom::geometry) AS lon, e.location_accuracy_km,
  e.occurred_at, e.published_at, e.source_updated_at, e.collected_at, e.severity_value, e.severity_unit, e.severity_text,
  e.risk_level, e.risk_basis, e.value_type, e.verification, e.duplicate_of, e.url, e.license,
  d.alert_level, d.magnitude, d.depth_km, d.tsunami, d.is_current, d.affected_countries
"""


def _since(hours: int | None, since: datetime | None) -> datetime:
    if since:
        return since
    return datetime.now(timezone.utc) - timedelta(hours=hours or 168)


@router.get('/meta')
async def meta(_: Viewer) -> dict[str, Any]:
    return {
        'risk_levels': {k: {'ko': v[0], 'en': v[1]} for k, v in risk.LEVELS.items()},
        'risk_disclaimer': {'ko': risk.DISCLAIMER_KO, 'en': risk.DISCLAIMER_EN},
        'value_types': {'measured': '실측값', 'estimated': '추정값', 'simulated': '시뮬레이션값'},
        'verification': {'verified': '검증됨', 'unverified': '미검증', 'in_review': '검증 중'},
        'ai_disclaimer': 'AI 분석은 정부의 공식 재난경보·발표를 대체하지 않습니다.',
    }


@router.get('/events')
async def events(
    _: Viewer, c: DB,
    hours: int | None = Query(None, ge=1, le=24 * 3650), since: datetime | None = None, until: datetime | None = None,
    domain: str | None = None, category: list[str] | None = Query(None), min_risk: int = Query(1, ge=1, le=5),
    bbox: str | None = Query(None, description='west,south,east,north'), country: str | None = None,
    include_duplicates: bool = False, limit: int = Query(2000, ge=1, le=10000),
) -> dict[str, Any]:
    where = ['e.occurred_at >= :since', 'e.risk_level >= :min_risk']
    p: dict[str, Any] = {'since': _since(hours, since), 'min_risk': min_risk, 'limit': limit}
    if until:
        where.append('e.occurred_at <= :until')
        p['until'] = until
    if domain:
        where.append('e.domain = :domain')
        p['domain'] = domain
    if category:
        where.append('e.category = ANY(:cats)')
        p['cats'] = category
    if country:
        where.append('e.country_iso2 = :cty')
        p['cty'] = country.upper()
    if not include_duplicates:
        where.append('e.duplicate_of IS NULL')
    if bbox:
        try:
            w, s, ea, n = (float(x) for x in bbox.split(','))
        except ValueError:
            raise HTTPException(422, 'bbox must be west,south,east,north')
        where.append('ST_Intersects(e.geom::geometry, ST_MakeEnvelope(:w, :s, :e, :n, 4326))')  # planar box: works for any width, incl. > 180°
        p.update(w=w, s=s, e=ea, n=n)
    q = f"""SELECT {EVENT_COLS} FROM geo_events e JOIN data_sources s ON s.id = e.source_id
            LEFT JOIN disaster_events d ON d.geo_event_id = e.id WHERE {' AND '.join(where)}
            ORDER BY e.occurred_at DESC LIMIT :limit"""
    items = rows(await c.execute(text(q), p))
    return {'count': len(items), 'items': items, 'generated_at': datetime.now(timezone.utc)}


@router.get('/events/stats')
async def stats(_: Viewer, c: DB, hours: int = Query(168, ge=1, le=24 * 3650)) -> dict[str, Any]:
    since = _since(hours, None)
    p = {'since': since}
    base = 'FROM geo_events e WHERE e.occurred_at >= :since AND e.duplicate_of IS NULL'
    by_cat = rows(await c.execute(text(f'SELECT category, count(*) AS n, max(risk_level) AS max_risk {base} GROUP BY category ORDER BY n DESC'), p))
    by_country = rows(await c.execute(text(f"""
        SELECT e.country_iso2 AS iso2, coalesce(ct.name_ko, ct.name_en, e.country_iso2) AS name, count(*) AS n, max(e.risk_level) AS max_risk
        FROM geo_events e LEFT JOIN countries ct ON ct.iso2 = e.country_iso2
        WHERE e.occurred_at >= :since AND e.duplicate_of IS NULL AND e.country_iso2 IS NOT NULL
        GROUP BY e.country_iso2, ct.name_ko, ct.name_en ORDER BY max(e.risk_level) DESC, count(*) DESC LIMIT 12"""), p))
    bucket = 'hour' if hours <= 72 else 'day'
    series = rows(await c.execute(text(f"""
        SELECT date_trunc('{bucket}', e.occurred_at) AS t, count(*) AS n, max(e.risk_level) AS max_risk,
               round(avg(e.risk_level)::numeric, 2) AS avg_risk,
               count(*) FILTER (WHERE e.risk_level >= 3) AS n_caution
        {base} GROUP BY 1 ORDER BY 1"""), p))
    by_level = {r['risk_level']: r['n'] for r in rows(await c.execute(text(f'SELECT risk_level, count(*) AS n {base} GROUP BY 1'), p))}
    src = rows(await c.execute(text("""
        SELECT key, name, category, enabled, requires_key, (api_key_enc IS NOT NULL) AS has_key, interval_s, last_run_at,
               last_success_at, last_status, last_error, last_count, last_latency_ms, reliability, license
        FROM data_sources ORDER BY category, key""")))
    return {'since': since, 'bucket': bucket, 'by_category': by_cat, 'by_country': by_country, 'series': series,
            'by_level': by_level, 'sources': src, 'generated_at': datetime.now(timezone.utc)}


@router.get('/events/{event_id}')
async def event(event_id: int, _: Viewer, c: DB) -> dict[str, Any]:
    r = rows(await c.execute(text(f"""SELECT {EVENT_COLS}, e.raw FROM geo_events e JOIN data_sources s ON s.id = e.source_id
        LEFT JOIN disaster_events d ON d.geo_event_id = e.id WHERE e.id = :id"""), {'id': event_id}))
    if not r:
        raise HTTPException(404, 'event not found')
    ev = r[0]
    ev['duplicates'] = rows(await c.execute(text("""SELECT e.id, s.key AS source, e.title, e.url FROM geo_events e
        JOIN data_sources s ON s.id = e.source_id WHERE e.duplicate_of = :id"""), {'id': event_id}))
    return ev


@router.get('/geo/search')
async def geo_search(_: Viewer, c: DB, q: str = Query(..., min_length=1, max_length=80), limit: int = Query(10, ge=1, le=30)) -> dict[str, Any]:
    p = {'q': q.strip().lower(), 'pre': q.strip().lower() + '%', 'any': '%' + q.strip().lower() + '%', 'limit': limit}
    countries = rows(await c.execute(text("""
        SELECT 'country' AS kind, iso2, name_en, name_ko, capital, ST_Y(centroid::geometry) AS lat, ST_X(centroid::geometry) AS lon, area_km2
        FROM countries WHERE lower(name_en) LIKE :any OR lower(coalesce(name_ko, '')) LIKE :any OR lower(official_en) LIKE :any
           OR lower(iso2) = :q OR lower(iso3) = :q
        ORDER BY (lower(name_en) = :q OR lower(coalesce(name_ko,'')) = :q) DESC, (lower(name_en) LIKE :pre) DESC, name_en LIMIT :limit"""), p))
    cities = rows(await c.execute(text("""
        SELECT 'city' AS kind, c.name AS name_en, c.name_ko, c.country_iso2 AS iso2, c.is_capital, c.population,
               ST_Y(c.geom::geometry) AS lat, ST_X(c.geom::geometry) AS lon, ct.name_ko AS country_ko, ct.name_en AS country_en
        FROM cities c LEFT JOIN countries ct ON ct.iso2 = c.country_iso2
        WHERE lower(c.name) LIKE :pre OR lower(coalesce(c.name_ko, '')) LIKE :pre OR lower(c.name) LIKE :any
        ORDER BY (lower(c.name) = :q OR lower(coalesce(c.name_ko,'')) = :q) DESC, (lower(c.name) LIKE :pre) DESC, c.population DESC NULLS LAST
        LIMIT :limit"""), p))
    return {'countries': countries, 'cities': cities}


@router.get('/geo/countries/{iso2}')
async def country(iso2: str, _: Viewer, c: DB, hours: int = Query(168, ge=1, le=24 * 3650)) -> dict[str, Any]:
    r = rows(await c.execute(text("""SELECT iso2, iso3, name_en, name_ko, official_en, capital, region, subregion, area_km2,
        ST_Y(centroid::geometry) AS lat, ST_X(centroid::geometry) AS lon, source, license FROM countries WHERE iso2 = :i"""), {'i': iso2.upper()}))
    if not r:
        raise HTTPException(404, 'country not found')
    info = r[0]
    since = _since(hours, None)
    info['events'] = rows(await c.execute(text("""
        SELECT e.id, e.category, e.title, e.risk_level, e.occurred_at, e.verification, s.key AS source
        FROM geo_events e JOIN data_sources s ON s.id = e.source_id
        WHERE e.duplicate_of IS NULL AND e.occurred_at >= :since
          AND (e.country_iso2 = :i OR EXISTS (SELECT 1 FROM disaster_events d WHERE d.geo_event_id = e.id AND :i3 = ANY(d.affected_countries)))
        ORDER BY e.risk_level DESC, e.occurred_at DESC LIMIT 20"""), {'i': info['iso2'], 'i3': info['iso3'], 'since': since}))
    info['max_risk'] = max((e['risk_level'] for e in info['events']), default=1)
    return info


@router.get('/weather/grid')
async def weather_grid(_: Viewer, c: DB) -> dict[str, Any]:
    items = rows(await c.execute(text("""
        SELECT DISTINCT ON (w.lat, w.lon) w.lat, w.lon, w.valid_at, w.temperature_c, w.wind_speed_ms, w.wind_dir_deg, w.pressure_hpa,
               w.cloud_pct, w.precipitation_mm, w.collected_at
        FROM weather_observations w JOIN data_sources s ON s.id = w.source_id
        WHERE s.key = 'open_meteo_grid' AND w.kind = 'model_current' AND w.valid_at > now() - interval '6 hours'
        ORDER BY w.lat, w.lon, w.valid_at DESC""")))
    return {'kind': 'model_current', 'kind_ko': '모델 현재값 (관측 아님)', 'source': 'Open-Meteo (CC BY 4.0)', 'count': len(items), 'items': items}


@router.get('/weather/korea')
async def weather_korea(_: Viewer, c: DB) -> dict[str, Any]:
    items = rows(await c.execute(text("""
        SELECT DISTINCT ON (w.lat, w.lon) w.lat, w.lon, w.valid_at, w.temperature_c, w.humidity_pct, w.precipitation_mm, w.pressure_hpa,
               w.cloud_pct, w.wind_speed_ms, w.wind_dir_deg, w.pm10, w.pm2_5, w.us_aqi, w.collected_at
        FROM weather_observations w JOIN data_sources s ON s.id = w.source_id
        WHERE s.key = 'open_meteo_korea' AND w.kind = 'model_current'
        ORDER BY w.lat, w.lon, w.valid_at DESC""")))
    return {'kind': 'model_current', 'source': 'Open-Meteo (CC BY 4.0)', 'items': items}


@router.get('/weather/point')
async def weather_point(_: Viewer, c: DB, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)) -> dict[str, Any]:
    key = f'wx:{round(lat, 2)}:{round(lon, 2)}'
    hit = await bus.cache_get(key)
    if hit:
        return {**hit, 'cached': True}
    src = (await c.execute(text("SELECT key, api_key_enc FROM data_sources WHERE key = 'open_meteo_korea'"))).first()
    try:
        data = await open_meteo.point(lat, lon, api_key_for(src) if src else None)
    except UpstreamError as e:
        raise HTTPException(502, f'weather provider unavailable: {e}')
    data['collected_at'] = datetime.now(timezone.utc)
    await bus.cache_set(key, data, 600)
    return {**data, 'cached': False}


# /api/shelters, /api/shelters/nearby and the rest of the shelter read API live in routers/shelters.py


@router.get('/radiation/latest')
async def radiation(_: Viewer, c: DB) -> dict[str, Any]:
    """Summary for the command center. Real observations only; sample-mode stations are excluded here."""
    src = rows(await c.execute(text("SELECT key, name, enabled, last_status, last_success_at FROM data_sources WHERE category = 'radiation' ORDER BY key")))
    items = rows(await c.execute(text("""
        SELECT s.network, s.station_id, s.name AS station_name, s.operator, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon,
               m.observed_at, m.collected_at, m.value AS dose_rate, m.unit, m.value_nsv_h, m.qc_status
        FROM rad_stations s JOIN LATERAL (SELECT * FROM rad_measurements x WHERE x.station_pk = s.id ORDER BY observed_at DESC LIMIT 1) m ON TRUE
        WHERE NOT s.is_sample AND m.observed_at > now() - interval '6 hours' ORDER BY s.network, s.station_id""")))
    connected = len(items) > 0
    return {'connected': connected, 'sources': src, 'items': items, 'detail_page': '/radiation',
            'note': None if connected else '최근 6시간 안의 공식 환경방사선 관측값이 없습니다 (실시간 공개 API 미연동 — 관측 파일 가져오기 또는 기관 연계 필요). 데이터를 생성하지 않습니다. 원자력안전위원회·KINS 공식 발표를 확인하세요.',
            'official_links': [
                {'name': '원자력안전위원회', 'url': 'https://www.nssc.go.kr/'},
                {'name': '국가환경방사선자동감시망 (KINS IERNet)', 'url': 'https://iernet.kins.re.kr/'},
                {'name': '국민재난안전포털 행동요령', 'url': 'https://www.safekorea.go.kr/'},
                {'name': 'IAEA', 'url': 'https://www.iaea.org/'},
            ]}


@router.get('/alerts')
async def alerts(_: Viewer, c: DB, hours: int = Query(72, ge=1, le=720)) -> dict[str, Any]:
    items = rows(await c.execute(text("""
        SELECT a.id, s.key AS source, a.alert_type, a.level, a.official, a.title, a.body, a.area, a.issued_at, a.expires_at, a.url, a.collected_at
        FROM alerts a JOIN data_sources s ON s.id = a.source_id WHERE a.issued_at >= now() - make_interval(hours => :h)
        ORDER BY a.issued_at DESC LIMIT 100"""), {'h': hours}))
    return {'items': items}
