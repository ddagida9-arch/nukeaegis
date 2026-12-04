from __future__ import annotations

from datetime import datetime, timezone


def ms_to_dt(ms: int | float | None) -> datetime | None:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc) if ms is not None else None


def parse_dt(v: str | None) -> datetime | None:
    """ISO strings; naive values are treated as UTC (GDACS, Open-Meteo with timezone=GMT)."""
    if not v:
        return None
    v = v.strip().replace('Z', '+00:00')
    try:
        d = datetime.fromisoformat(v)
    except ValueError:
        for fmt in ('%Y-%m-%dT%H:%M:%S', '%d/%b/%Y %H:%M:%S', '%Y-%m-%d %H:%M:%S', '%Y-%m-%d'):
            try:
                d = datetime.strptime(v, fmt)
                break
            except ValueError:
                continue
        else:
            return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def fnum(v) -> float | None:
    try:
        if v is None or v == '':
            return None
        f = float(str(v).replace(',', ''))
        return f if f == f else None  # NaN guard
    except (TypeError, ValueError):
        return None
