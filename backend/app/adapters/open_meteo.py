"""Open-Meteo forecast + air-quality APIs (https://open-meteo.com/en/docs).

`current` values are model analysis values (not station observations) → stored as kind='model_current'.
Hourly values are forecasts → kind='forecast'. Free endpoint is for non-commercial use; with an API key
the commercial `customer-` hosts are used.
"""
from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from ..pipeline.http import get
from ..pipeline.sources import KOREA_CITIES
from ..pipeline.types import AdapterResult, WeatherRow
from .common import fnum, parse_dt

CURRENT = 'temperature_2m,relative_humidity_2m,precipitation,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m'
HOURLY = CURRENT
AQ = 'pm10,pm2_5,us_aqi'
MODEL = 'open-meteo best_match'


def hosts(api_key: str | None) -> tuple[str, str, dict[str, str]]:
    if api_key:
        return ('https://customer-api.open-meteo.com/v1/forecast', 'https://customer-air-quality-api.open-meteo.com/v1/air-quality', {'apikey': api_key})
    return ('https://api.open-meteo.com/v1/forecast', 'https://air-quality-api.open-meteo.com/v1/air-quality', {})


def grid(step: float, lat_min: float = -60, lat_max: float = 75) -> list[tuple[float, float]]:
    pts = []
    lat = lat_min
    while lat <= lat_max + 1e-9:
        lon = -180.0
        while lon < 180 - 1e-9:
            pts.append((round(lat, 3), round(lon, 3)))
            lon += step
        lat += step
    return pts


def _row(lat: float, lon: float, block: dict[str, Any], kind: str, i: int | None = None) -> WeatherRow:
    pick = (lambda k: (block.get(k) or [None])[i] if i is not None else block.get(k))
    t = pick('time')
    wd = fnum(pick('wind_direction_10m'))
    return WeatherRow(
        lat=lat, lon=lon, valid_at=parse_dt(t), kind=kind, model=MODEL,
        temperature_c=fnum(pick('temperature_2m')), humidity_pct=fnum(pick('relative_humidity_2m')),
        precipitation_mm=fnum(pick('precipitation')), pressure_hpa=fnum(pick('pressure_msl')), cloud_pct=fnum(pick('cloud_cover')),
        wind_speed_ms=fnum(pick('wind_speed_10m')), wind_dir_deg=None if wd is None else wd % 360,
    )


def parse_multi(points: list[tuple[float, float]], data: Any, hours: int = 0) -> AdapterResult:
    """Open-Meteo returns an object for one location and an array (same order) for several."""
    res = AdapterResult()
    items = data if isinstance(data, list) else [data] if data else []
    for (lat, lon), item in zip(points, items):
        try:
            if item.get('current'):
                res.weather.append(_row(lat, lon, item['current'], 'model_current'))
            hb = item.get('hourly') or {}
            for i in range(min(hours, len(hb.get('time') or []))):
                res.weather.append(_row(lat, lon, hb, 'forecast', i))
        except (KeyError, TypeError, ValueError, ValidationError):
            res.rejected += 1
    if len(items) != len(points):
        res.notes.append(f'location count mismatch {len(items)}/{len(points)}')
    return res


def merge_air(rows: list[WeatherRow], points: list[tuple[float, float]], data: Any) -> None:
    items = data if isinstance(data, list) else [data] if data else []
    cur = {(lat, lon): (it or {}).get('current') or {} for (lat, lon), it in zip(points, items)}
    for r in rows:
        if r.kind == 'model_current' and (r.lat, r.lon) in cur:
            c = cur[(r.lat, r.lon)]
            r.pm10, r.pm2_5, r.us_aqi = fnum(c.get('pm10')), fnum(c.get('pm2_5')), fnum(c.get('us_aqi'))


async def _batch(url: str, extra: dict[str, str], points: list[tuple[float, float]], params: dict[str, Any]) -> list[Any]:
    out: list[Any] = []
    for i in range(0, len(points), 100):  # keep URLs short; API accepts up to 1000 locations
        chunk = points[i:i + 100]
        d = await get(url, params={'latitude': ','.join(str(p[0]) for p in chunk), 'longitude': ','.join(str(p[1]) for p in chunk), **params, **extra})
        out += d if isinstance(d, list) else [d]
    return out


async def fetch_grid(config: dict[str, Any], api_key: str | None = None) -> AdapterResult:
    fc, _, extra = hosts(api_key)
    pts = grid(float(config.get('step_deg', 15.0)), config.get('lat_min', -60), config.get('lat_max', 75))
    data = await _batch(fc, extra, pts, {'current': CURRENT, 'wind_speed_unit': 'ms', 'timezone': 'GMT'})
    return parse_multi(pts, data)


async def fetch_korea(config: dict[str, Any], api_key: str | None = None) -> AdapterResult:
    fc, aq, extra = hosts(api_key)
    pts = [(c[2], c[3]) for c in KOREA_CITIES]
    hours = int(config.get('hours', 48))
    data = await _batch(fc, extra, pts, {'current': CURRENT, 'hourly': HOURLY, 'forecast_days': max(1, (hours + 23) // 24), 'wind_speed_unit': 'ms', 'timezone': 'GMT'})
    res = parse_multi(pts, data, hours)
    try:
        air = await _batch(aq, extra, pts, {'current': AQ, 'timezone': 'GMT'})
        merge_air(res.weather, pts, air)
    except Exception as e:  # air quality is optional
        res.notes.append(f'air-quality unavailable: {e}')
    return res


async def point(lat: float, lon: float, api_key: str | None = None, hours: int = 24) -> dict[str, Any]:
    """On-demand weather panel for any selected place."""
    fc, aq, extra = hosts(api_key)
    lat, lon = round(lat, 3), round(lon, 3)
    d = await get(fc, params={'latitude': lat, 'longitude': lon, 'current': CURRENT, 'hourly': HOURLY, 'forecast_days': 2,
                              'wind_speed_unit': 'ms', 'timezone': 'GMT', **extra})
    res = parse_multi([(lat, lon)], d, hours)
    air: dict[str, Any] = {}
    try:
        a = await get(aq, params={'latitude': lat, 'longitude': lon, 'current': AQ, 'timezone': 'GMT', **extra})
        air = (a or {}).get('current') or {}
    except Exception:
        air = {}
    cur = next((w for w in res.weather if w.kind == 'model_current'), None)
    return {
        'lat': lat, 'lon': lon, 'elevation_m': (d or {}).get('elevation'),
        'current': cur.model_dump() if cur else None,
        'current_kind': '모델 현재값 (관측소 실측 아님)',
        'forecast': [w.model_dump() for w in res.weather if w.kind == 'forecast'],
        'forecast_note': 'Open-Meteo 예보모델 값. 모델 발표시각은 API 응답에 포함되지 않아 수집시각을 함께 표시합니다.',
        'air': {'pm10': fnum(air.get('pm10')), 'pm2_5': fnum(air.get('pm2_5')), 'us_aqi': fnum(air.get('us_aqi')), 'time': air.get('time')},
        'source': 'Open-Meteo (CC BY 4.0)', 'source_url': 'https://open-meteo.com/',
    }
