"""Environmental-radiation data collectors.

What is connected, and how (see docs/RADIATION_KO.md for the review of each source):
  • CSV import with an explicit column mapping — for files exported from the KINS IERNet public site
    (전국 실시간 환경 방사선량률 CSV) or the data.go.kr KINS 환경방사선량률 DB. Their column names are not
    published in a machine-readable schema, so the operator maps the columns; nothing is guessed.
  • OASIS CAP 1.2 feeds — for OFFICIAL alerts from an authority that publishes CAP (configured URL).
  • Sample mode — clearly labelled synthetic stations / measurements for demos and tests (is_sample = TRUE).
Not connected (no public machine interface confirmed): KINS IERNet real-time API, IAEA IRMIS (restricted to
Member States / international organisations), IAEA USIE.
"""
from __future__ import annotations

import csv
import hashlib
import io
import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from defusedxml import ElementTree as DET

from . import units

QUANTITIES = ('ambient_dose_equivalent_rate', 'air_kerma_rate', 'exposure_rate', 'gamma_dose_rate')


class ImportError_(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__('; '.join(errors[:5]))
        self.errors = errors


@dataclass
class Station:
    network: str
    station_id: str
    name: str
    lat: float
    lon: float
    operator: str | None = None
    height_m: float | None = None
    detector: str | None = None
    interval_s: int = 900


@dataclass
class Measurement:
    network: str
    station_id: str
    observed_at: datetime
    value: float | None
    unit: str
    quantity: str = 'ambient_dose_equivalent_rate'
    period_s: int | None = None


@dataclass
class Parsed:
    stations: dict[str, Station] = field(default_factory=dict)
    measurements: list[Measurement] = field(default_factory=list)
    rejected: list[str] = field(default_factory=list)


# ------------------------------------------------------------------ CSV with column mapping
def _decode(data: bytes) -> str:
    for enc in ('utf-8-sig', 'cp949', 'euc-kr'):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise ImportError_(['cannot decode file (tried UTF-8, CP949, EUC-KR)'])


def _num(s: str | None) -> float | None:
    if s is None:
        return None
    t = s.strip().replace(',', '')
    if t in ('', '-', 'NA', 'N/A', 'null', '결측'):
        return None
    try:
        v = float(t)
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def parse_csv(data: bytes, mapping: dict[str, str], *, network: str, unit: str | None = None, quantity: str = 'ambient_dose_equivalent_rate',
              time_format: str | None = None, tz: str = 'Asia/Seoul', period_s: int | None = 900) -> Parsed:
    """mapping: {station_id, name?, lat, lon, time, value, unit?} → CSV header names. Either `unit` (constant) or
    mapping['unit'] (a column) must be given; the unit is never assumed."""
    req = ('station_id', 'lat', 'lon', 'time', 'value')
    miss = [k for k in req if not mapping.get(k)]
    if miss:
        raise ImportError_([f'mapping.{k} is required' for k in miss])
    if quantity not in QUANTITIES:
        raise ImportError_([f'quantity must be one of {QUANTITIES}'])
    if not unit and not mapping.get('unit'):
        raise ImportError_(['declare the unit (constant `unit` or a `unit` column) — it is never guessed'])
    if unit:
        units.parse(unit)
    rd = csv.DictReader(io.StringIO(_decode(data)))
    head = rd.fieldnames or []
    absent = [v for k, v in mapping.items() if v and v not in head]
    if absent:
        raise ImportError_([f'column not found: {c!r} (columns: {", ".join(head[:30])})' for c in absent])
    zone = ZoneInfo(tz)
    out = Parsed()
    for i, row in enumerate(rd, start=2):
        sid = (row.get(mapping['station_id']) or '').strip()
        lat, lon = _num(row.get(mapping['lat'])), _num(row.get(mapping['lon']))
        ts = (row.get(mapping['time']) or '').strip()
        if not sid or lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            out.rejected.append(f'line {i}: station id / coordinates missing or out of range')
            continue
        try:
            dt = datetime.strptime(ts, time_format) if time_format else datetime.fromisoformat(ts.replace('Z', '+00:00'))
        except ValueError:
            out.rejected.append(f'line {i}: time {ts!r} does not match {time_format or "ISO 8601"}')
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=zone)
        u = unit or (row.get(mapping['unit']) or '').strip()
        try:
            units.parse(u)
        except units.UnitError as e:
            out.rejected.append(f'line {i}: {e}')
            continue
        name = (row.get(mapping.get('name') or '') or sid).strip() or sid
        out.stations.setdefault(sid, Station(network, sid, name, lat, lon))
        out.measurements.append(Measurement(network, sid, dt.astimezone(timezone.utc), _num(row.get(mapping['value'])), u, quantity, period_s))
    if not out.measurements:
        raise ImportError_(['no valid rows'] + out.rejected[:10])
    return out


# ------------------------------------------------------------------ OASIS CAP 1.2 (official alerts)
CAP_NS = 'urn:oasis:names:tc:emergency:cap:1.2'
SEVERITY = {'Extreme': 'extreme', 'Severe': 'severe', 'Moderate': 'moderate', 'Minor': 'minor', 'Unknown': 'info'}


def _t(el: Any, name: str) -> str | None:
    x = el.find(f'{{{CAP_NS}}}{name}')
    return x.text.strip() if x is not None and x.text else None


def parse_cap(xml: bytes | str, *, keywords: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    """Every <alert> in a CAP 1.2 document or feed. If keywords are given, keep alerts whose event/headline/
    description contains one of them (e.g. 방사능, 방사선, 원전, radiolog, nuclear)."""
    root = DET.fromstring(xml.encode() if isinstance(xml, str) else xml, forbid_dtd=True)
    alerts = [root] if root.tag == f'{{{CAP_NS}}}alert' else list(root.iter(f'{{{CAP_NS}}}alert'))
    out = []
    for a in alerts:
        if (_t(a, 'status') or '') != 'Actual':  # Exercise / System / Test / Draft are not shown as real alerts
            continue
        for info in a.findall(f'{{{CAP_NS}}}info'):
            text_all = ' '.join(filter(None, [_t(info, 'event'), _t(info, 'headline'), _t(info, 'description')]))
            if keywords and not any(k.lower() in text_all.lower() for k in keywords):
                continue
            polys, areas = [], []
            for ar in info.findall(f'{{{CAP_NS}}}area'):
                areas.append(_t(ar, 'areaDesc') or '')
                for p in ar.findall(f'{{{CAP_NS}}}polygon'):
                    pts = [tuple(map(float, xy.split(','))) for xy in (p.text or '').split()]
                    if len(pts) >= 4:
                        polys.append([[lon, lat] for lat, lon in pts])  # CAP is "lat,lon"
            out.append({
                'external_id': f"{_t(a, 'identifier')}|{_t(info, 'language') or ''}",
                'issuer': _t(info, 'senderName') or _t(a, 'sender'),
                'issued_at': _t(a, 'sent'), 'expires_at': _t(info, 'expires'),
                'msg_type': _t(a, 'msgType'), 'event': _t(info, 'event'),
                'severity': SEVERITY.get(_t(info, 'severity') or 'Unknown', 'info'),
                'urgency': _t(info, 'urgency'), 'certainty': _t(info, 'certainty'),
                'title': _t(info, 'headline') or _t(info, 'event') or '(no headline)',
                'body': _t(info, 'description') or '', 'instruction': _t(info, 'instruction'),
                'source_url': _t(info, 'web'), 'areas': [x for x in areas if x], 'polygons': polys,
            })
    return out


# ------------------------------------------------------------------ SAMPLE MODE (clearly labelled synthetic data)
SAMPLE_NETWORK = 'SAMPLE'
SAMPLE_LICENSE = '샘플 데이터 — 실측값 아님'
_SAMPLE_SITES = [
    ('S01', 37.57, 126.98), ('S02', 37.46, 126.71), ('S03', 37.27, 127.03), ('S04', 36.35, 127.38), ('S05', 35.87, 128.60),
    ('S06', 35.18, 129.08), ('S07', 35.54, 129.31), ('S08', 35.16, 126.85), ('S09', 35.82, 127.15), ('S10', 37.88, 127.73),
    ('S11', 37.75, 128.88), ('S12', 33.50, 126.53), ('S13', 36.02, 129.34), ('S14', 36.64, 127.49),
]


def sample_stations() -> list[Station]:
    return [Station(SAMPLE_NETWORK, sid, f'샘플 관측소 {sid[1:]} (실측 아님)', lat, lon, operator='샘플 데이터 생성기', detector='(샘플)', interval_s=900)
            for sid, lat, lon in _SAMPLE_SITES]


def _noise(*parts: Any) -> float:
    h = hashlib.sha256('|'.join(map(str, parts)).encode()).digest()
    return int.from_bytes(h[:4], 'big') / 2**32 - 0.5


def sample_value(sid: str, t: datetime) -> float:
    """Deterministic synthetic dose rate in nSv/h: a site-specific background (illustrative, not a statistic of any
    real network), a small daily cycle and noise. Station S07 carries one synthetic excursion every day at 03 UTC so
    the anomaly detector can be demonstrated."""
    base = 80 + 70 * (_noise(sid, 'base') + 0.5)
    day = 4 * math.sin(2 * math.pi * (t.hour + t.minute / 60) / 24)
    v = base + day + 6 * _noise(sid, t.isoformat())
    if sid == 'S07' and t.hour == 3:
        v += 260
    return round(v, 1)


def sample_measurements(now: datetime, hours: int = 24) -> list[Measurement]:
    end = now.replace(minute=(now.minute // 15) * 15, second=0, microsecond=0)
    out = []
    for sid, _, _ in _SAMPLE_SITES:
        if sid == 'S12':
            continue  # this sample station stops reporting → demonstrates the stale-station alert
        for k in range(hours * 4, -1, -1):
            t = end - timedelta(minutes=15 * k)
            out.append(Measurement(SAMPLE_NETWORK, sid, t, sample_value(sid, t), 'nSv/h', 'ambient_dose_equivalent_rate', 900))
    for k in range(hours * 4, 20, -1):  # S12 last reported 5 hours ago
        t = end - timedelta(minutes=15 * k)
        out.append(Measurement(SAMPLE_NETWORK, 'S12', t, sample_value('S12', t), 'nSv/h', 'ambient_dose_equivalent_rate', 900))
    return out
