"""NASA FIRMS area API (CSV): /api/area/csv/{MAP_KEY}/{SOURCE}/{west,south,east,north}/{DAY_RANGE}."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from ..pipeline import risk
from ..pipeline.http import get
from ..pipeline.types import AdapterResult, GeoEvent
from .common import fnum

URL = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/{product}/{area}/{days}'


def parse(text: str, product: str, min_frp: float = 0, max_rows: int = 3000) -> AdapterResult:
    res = AdapterResult()
    if not text or text.lstrip().lower().startswith(('invalid', 'error', '<')):
        res.notes.append((text or 'empty')[:200])
        return res
    rows = list(csv.DictReader(io.StringIO(text)))
    rows.sort(key=lambda r: (r.get('acq_date', ''), r.get('acq_time', '')), reverse=True)
    for r in rows:
        try:
            frp = fnum(r.get('frp'))
            if frp is not None and frp < min_frp:
                continue
            t = (r.get('acq_time') or '0').zfill(4)
            at = datetime.strptime(f"{r['acq_date']} {t}", '%Y-%m-%d %H%M').replace(tzinfo=timezone.utc)
            lat, lon = float(r['latitude']), float(r['longitude'])
            conf = r.get('confidence')
            lvl, why = risk.wildfire(frp, conf)
            res.events.append(GeoEvent(
                external_id=f"{product}-{r['acq_date']}-{t}-{lat:.4f}-{lon:.4f}", domain='disaster', category='wildfire',
                title=f'위성 열점 탐지 (FRP {frp or 0:.0f} MW)', lat=lat, lon=lon,
                location_accuracy_km=0.375 if 'VIIRS' in product else 1.0, occurred_at=at, published_at=at,
                severity_value=frp, severity_unit='MW (FRP)', severity_text=f'confidence {conf}', risk_level=lvl, risk_basis=why,
                verification='unverified' if (conf or '').lower() in ('l', 'low') else 'verified',
                url='https://firms.modaps.eosdis.nasa.gov/map/', raw={'satellite': r.get('satellite'), 'daynight': r.get('daynight')},
                hazard='wildfire',
            ))
            if len(res.events) >= max_rows:
                res.notes.append(f'truncated at {max_rows} rows')
                break
        except (KeyError, TypeError, ValueError, ValidationError):
            res.rejected += 1
    return res


async def fetch(config: dict[str, Any], api_key: str | None = None) -> AdapterResult:
    if not api_key:
        r = AdapterResult()
        r.notes.append('NASA FIRMS MAP_KEY not configured')
        return r
    product = config.get('product', 'VIIRS_SNPP_NRT')
    text = await get(URL.format(key=api_key, product=product, area=config.get('area', 'world'), days=int(config.get('days', 1))), expect='text')
    return parse(text, product, float(config.get('min_frp', 0)), int(config.get('max_rows', 3000)))
