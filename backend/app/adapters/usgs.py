"""USGS earthquakes — GeoJSON summary feed (https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php)
plus an FDSN query for the Korean peninsula at lower magnitudes."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import ValidationError

from ..pipeline import risk
from ..pipeline.http import get
from ..pipeline.types import AdapterResult, GeoEvent
from .common import ms_to_dt

FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/{feed}.geojson'
FDSN = 'https://earthquake.usgs.gov/fdsnws/event/1/query'


def parse(geojson: dict[str, Any] | None) -> AdapterResult:
    res = AdapterResult()
    for f in (geojson or {}).get('features', []) or []:
        try:
            p = f.get('properties') or {}
            lon, lat, depth = (f.get('geometry') or {}).get('coordinates', [None, None, None])[:3]
            mag = p.get('mag')
            pager = p.get('alert')
            tsunami = bool(p.get('tsunami'))
            lvl, why = risk.earthquake(mag, pager, tsunami)
            status = (p.get('status') or '').lower()
            res.events.append(GeoEvent(
                external_id=str(f['id']), domain='disaster', category='earthquake',
                title=p.get('title') or f"M {mag} - {p.get('place') or ''}", place=p.get('place'),
                lat=lat, lon=lon, location_accuracy_km=None if p.get('dmin') is None else round(p['dmin'] * 111.2, 1),
                occurred_at=ms_to_dt(p.get('time')), published_at=ms_to_dt(p.get('time')), source_updated_at=ms_to_dt(p.get('updated')),
                severity_value=mag, severity_unit=p.get('magType') or 'M', severity_text=f"M{mag} {p.get('magType') or ''}".strip(),
                risk_level=lvl, risk_basis=why,
                verification='verified' if status == 'reviewed' else 'in_review',
                url=p.get('url'), raw={'sig': p.get('sig'), 'mmi': p.get('mmi'), 'felt': p.get('felt'), 'net': p.get('net'), 'status': status},
                hazard='earthquake', alert_level=pager, magnitude=mag, depth_km=depth, tsunami=tsunami,
            ))
        except (KeyError, TypeError, ValueError, ValidationError):
            res.rejected += 1
    return res


async def fetch(config: dict[str, Any], api_key: str | None = None) -> AdapterResult:
    data = await get(FEED.format(feed=config.get('feed', '4.5_week')))
    res = parse(data)
    box = config.get('korea_box')
    if box:
        start = (datetime.now(timezone.utc) - timedelta(days=int(config.get('korea_days', 30)))).strftime('%Y-%m-%dT%H:%M:%S')
        kr = await get(FDSN, params={
            'format': 'geojson', 'starttime': start, 'minlatitude': box[0], 'minlongitude': box[1], 'maxlatitude': box[2],
            'maxlongitude': box[3], 'minmagnitude': config.get('korea_min_mag', 2.0), 'orderby': 'time',
        })
        more = parse(kr)
        seen = {e.external_id for e in res.events}
        res.events += [e for e in more.events if e.external_id not in seen]
        res.rejected += more.rejected
    return res
