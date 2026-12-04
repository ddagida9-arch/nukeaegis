"""GDACS event list API (https://www.gdacs.org/gdacsapi/) — GeoJSON features."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import ValidationError

from ..pipeline import risk
from ..pipeline.http import get
from ..pipeline.types import AdapterResult, GeoEvent
from .common import fnum, parse_dt

URL = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH'
HAZARD = {'EQ': 'earthquake', 'TC': 'tropical_cyclone', 'FL': 'flood', 'VO': 'volcano', 'DR': 'drought', 'WF': 'wildfire', 'TS': 'tsunami'}


def _truthy(v: Any) -> bool | None:
    if v is None:
        return None
    return str(v).strip().lower() == 'true'


def parse(geojson: dict[str, Any] | None, iso3_to_iso2: dict[str, str] | None = None) -> AdapterResult:
    res = AdapterResult()
    m = iso3_to_iso2 or {}
    for f in (geojson or {}).get('features', []) or []:
        try:
            p = f.get('properties') or {}
            g = f.get('geometry') or {}
            coords = g.get('coordinates') or [None, None]
            if g.get('type') != 'Point':  # polygons/lines: GDACS also returns a Point feature per event
                continue
            et = str(p.get('eventtype') or '').upper()
            hazard = HAZARD.get(et, et.lower() or 'other')
            sev = p.get('severitydata') or {}
            lvl, why = risk.gdacs(p.get('alertlevel'), p.get('episodealertlevel'), et)
            iso3s = [a.get('iso3') for a in (p.get('affectedcountries') or []) if isinstance(a, dict) and a.get('iso3')]
            first_iso3 = (p.get('iso3') or (iso3s[0] if iso3s else '') or '').upper()
            url = (p.get('url') or {}).get('report') if isinstance(p.get('url'), dict) else None
            mag = fnum(sev.get('severity')) if et == 'EQ' else None
            res.events.append(GeoEvent(
                external_id=f"{et}-{p['eventid']}", domain='disaster', category=hazard,
                title=p.get('name') or p.get('eventname') or f'{et} {p.get("eventid")}',
                description=p.get('description') or '', country_iso2=m.get(first_iso3), place=p.get('country'),
                lat=coords[1], lon=coords[0], location_accuracy_km=None,
                occurred_at=parse_dt(p.get('fromdate')), published_at=parse_dt(p.get('fromdate')),
                source_updated_at=parse_dt(p.get('datemodified')) or parse_dt(p.get('todate')),
                severity_value=fnum(sev.get('severity')), severity_unit=sev.get('severityunit'), severity_text=sev.get('severitytext'),
                risk_level=lvl, risk_basis=why,
                verification='in_review' if _truthy(p.get('istemporary')) else 'verified',
                url=url or f"https://www.gdacs.org/report.aspx?eventtype={et}&eventid={p['eventid']}",
                raw={'alertscore': p.get('alertscore'), 'source': p.get('source'), 'episodeid': p.get('episodeid')},
                hazard=hazard, alert_level=p.get('episodealertlevel') or p.get('alertlevel'), magnitude=mag,
                is_current=_truthy(p.get('iscurrent')), episode_id=str(p.get('episodeid')) if p.get('episodeid') is not None else None,
                affected_countries=iso3s,
            ))
        except (KeyError, TypeError, ValueError, ValidationError):
            res.rejected += 1
    return res


async def fetch(config: dict[str, Any], api_key: str | None = None, iso3_to_iso2: dict[str, str] | None = None) -> AdapterResult:
    today = datetime.now(timezone.utc).date()
    params_base = {
        'eventlist': ';'.join(config.get('eventlist', ['EQ', 'TC', 'FL', 'VO', 'DR', 'WF'])),
        'fromDate': (today - timedelta(days=int(config.get('days', 21)))).isoformat(),
        'toDate': (today + timedelta(days=1)).isoformat(),
        'pageSize': 100,
    }
    out = AdapterResult()
    seen: set[str] = set()
    for level in config.get('levels', ['Green', 'Orange', 'Red']):
        for page in range(1, 11):
            data = await get(URL, params={**params_base, 'alertlevel': level, 'pageNumber': page})
            r = parse(data, iso3_to_iso2)
            out.rejected += r.rejected
            new = [e for e in r.events if e.external_id not in seen]
            seen.update(e.external_id for e in new)
            out.events += new
            if not data or len((data or {}).get('features') or []) < 100:
                break
    return out
