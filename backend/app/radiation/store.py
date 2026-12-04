"""PostGIS storage for stations, measurements (with QC) and alerts."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Iterable

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from . import qc, units
from .collect import Measurement, Station

SYSTEM_ISSUER = 'NUKE AEGIS 자동 점검 (공식 경보 아님)'


async def upsert_stations(c: AsyncConnection, stations: Iterable[Station], *, source: str, license: str, is_sample: bool) -> dict[str, int]:
    ids: dict[str, int] = {}
    for s in stations:
        r = await c.execute(text("""
            INSERT INTO rad_stations (network, station_id, name, operator, geom, height_m, detector, interval_s, source, license, is_sample)
            VALUES (:n, :sid, :name, :op, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :h, :det, :iv, :src, :lic, :smp)
            ON CONFLICT (network, station_id) DO UPDATE SET name = EXCLUDED.name, geom = EXCLUDED.geom, operator = COALESCE(EXCLUDED.operator, rad_stations.operator),
              updated_at = now()
            RETURNING id"""), {'n': s.network, 'sid': s.station_id, 'name': s.name, 'op': s.operator, 'lat': s.lat, 'lon': s.lon, 'h': s.height_m,
                               'det': s.detector, 'iv': s.interval_s, 'src': source, 'lic': license, 'smp': is_sample})
        ids[f'{s.network}:{s.station_id}'] = r.scalar_one()
    return ids


async def insert_measurements(c: AsyncConnection, ms: list[Measurement], ids: dict[str, int], *, source: str, license: str, is_sample: bool,
                              cfg: qc.QcConfig = qc.QcConfig()) -> dict[str, Any]:
    """Insert in time order per station, QC-checking each value against that station's recent history.
    Spikes raise a SYSTEM alert (never an official one)."""
    stats = {'inserted': 0, 'duplicates': 0, 'suspect': 0, 'fail': 0, 'alerts': 0}
    by_station: dict[int, list[Measurement]] = {}
    for m in ms:
        by_station.setdefault(ids[f'{m.network}:{m.station_id}'], []).append(m)
    for pk, items in by_station.items():
        items.sort(key=lambda m: m.observed_at)
        hist = [r[0] for r in (await c.execute(text("""SELECT value_nsv_h FROM rad_measurements WHERE station_pk = :p AND value_nsv_h IS NOT NULL
            AND observed_at < :t ORDER BY observed_at DESC LIMIT 96"""), {'p': pk, 't': items[0].observed_at})).all()][::-1]
        for m in items:
            nsv = units.to_nsv_h(m.value, m.unit)
            res = qc.check(nsv if nsv is not None else m.value, m.observed_at, hist, cfg)
            r = await c.execute(text("""
                INSERT INTO rad_measurements (station_pk, observed_at, period_s, quantity, value, unit, value_nsv_h, qc_status, qc_flags, source, license, is_sample)
                VALUES (:p, :t, :per, :q, :v, :u, :nsv, :qs, :qf, :src, :lic, :smp)
                ON CONFLICT (station_pk, observed_at, quantity) DO NOTHING RETURNING id"""),
                {'p': pk, 't': m.observed_at, 'per': m.period_s, 'q': m.quantity, 'v': m.value, 'u': m.unit, 'nsv': nsv,
                 'qs': res.status, 'qf': res.flags, 'src': source, 'lic': license, 'smp': is_sample})
            if r.first() is None:
                stats['duplicates'] += 1
                continue
            stats['inserted'] += 1
            if res.status in ('suspect', 'fail'):
                stats[res.status] += 1
            if 'spike' in res.flags or res.status == 'fail':
                stats['alerts'] += await system_alert(
                    c, 'anomaly' if 'spike' in res.flags else 'qc_fail', 'moderate' if 'spike' in res.flags else 'minor',
                    f"관측 이상값 탐지: {m.station_id} {m.value} {m.unit}",
                    f"자동 품질검사 플래그 {', '.join(res.flags)} (최근 중앙값 {res.baseline and round(res.baseline, 1)} nSv/h, robust z={res.robust_z}). "
                    '장비·전송 오류일 수 있으며 공식 판단이 아닙니다. 운영기관 발표를 확인하세요.',
                    dedupe=f'anom:{pk}:{m.observed_at.isoformat()}', station_pk=pk, is_sample=is_sample,
                    detail={'flags': res.flags, 'robust_z': res.robust_z, 'baseline_nsv_h': res.baseline, 'value': m.value, 'unit': m.unit})
            if nsv is not None:
                hist.append(nsv)
                hist = hist[-96:]
    return stats


async def system_alert(c: AsyncConnection, kind: str, severity: str, title: str, body: str, *, dedupe: str, station_pk: int | None = None,
                       run_id: int | None = None, is_sample: bool = False, detail: dict[str, Any] | None = None) -> int:
    r = await c.execute(text("""
        INSERT INTO rad_alerts (origin, kind, severity, title, body, issuer, station_pk, run_id, detail, is_sample, dedupe_key)
        VALUES ('system', :k, :sev, :t, :b, :iss, :sp, :rid, CAST(:d AS jsonb), :smp, :dk)
        ON CONFLICT (dedupe_key) DO NOTHING RETURNING id"""),
        {'k': kind, 'sev': severity, 't': title, 'b': body, 'iss': SYSTEM_ISSUER, 'sp': station_pk, 'rid': run_id,
         'd': json.dumps(detail or {}, default=str, ensure_ascii=False), 'smp': is_sample, 'dk': dedupe})
    return 1 if r.first() else 0


async def resolve(c: AsyncConnection, dedupe_prefix: str) -> int:
    r = await c.execute(text("UPDATE rad_alerts SET resolved_at = now() WHERE resolved_at IS NULL AND dedupe_key LIKE :p"), {'p': dedupe_prefix + '%'})
    return r.rowcount or 0


def _dt(v: Any) -> datetime | None:
    if v is None or isinstance(v, datetime):
        return v
    try:
        d = datetime.fromisoformat(str(v).replace('Z', '+00:00'))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


async def official_alert(c: AsyncConnection, a: dict[str, Any], *, kind: str, is_sample: bool = False) -> int:
    poly = a.get('polygons') or []
    gj = json.dumps({'type': 'MultiPolygon', 'coordinates': [[p] for p in poly]}) if poly else None
    r = await c.execute(text("""
        INSERT INTO rad_alerts (origin, kind, severity, title, body, instruction, issuer, source_url, external_id, geom, issued_at, expires_at, detail, is_sample, dedupe_key)
        VALUES ('official', :k, :sev, :t, :b, :ins, :iss, :url, :ext, CASE WHEN CAST(:g AS text) IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON(:g), 4326) END,
                COALESCE(:ia, now()), :ea, CAST(:d AS jsonb), :smp, :dk)
        ON CONFLICT (dedupe_key) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, instruction = EXCLUDED.instruction, expires_at = EXCLUDED.expires_at
        RETURNING id"""),
        {'k': kind, 'sev': a.get('severity', 'info'), 't': a['title'], 'b': a.get('body', ''), 'ins': a.get('instruction'), 'iss': a.get('issuer'),
         'url': a.get('source_url'), 'ext': a.get('external_id'), 'g': gj, 'ia': _dt(a.get('issued_at')), 'ea': _dt(a.get('expires_at')),
         'd': json.dumps({k: a.get(k) for k in ('msg_type', 'event', 'urgency', 'certainty', 'areas')}, ensure_ascii=False), 'smp': is_sample,
         'dk': f"{kind}:{a.get('external_id') or a['title']}"})
    if a.get('msg_type') == 'Cancel':
        await c.execute(text("UPDATE rad_alerts SET resolved_at = now() WHERE dedupe_key = :dk"), {'dk': f"{kind}:{a.get('external_id')}"})
    return r.scalar_one()


async def stale_scan(c: AsyncConnection, factor: float = 3.0, now: datetime | None = None) -> dict[str, int]:
    """Stations silent for > factor × interval → SYSTEM 'stale_station' alert; resolved automatically when data returns."""
    now = now or datetime.now(timezone.utc)
    rows = (await c.execute(text("""
        SELECT s.id, s.network, s.station_id, s.name, s.interval_s, s.is_sample, max(m.observed_at) AS last
        FROM rad_stations s LEFT JOIN rad_measurements m ON m.station_pk = s.id
        WHERE s.status = 'active' GROUP BY s.id"""))).all()
    opened = closed = 0
    for r in rows:
        silent = r.last is None or (now - r.last).total_seconds() > factor * r.interval_s
        key = f'stale:{r.id}'
        if silent:
            opened += await system_alert(c, 'stale_station', 'minor', f'관측소 자료 수신 지연·중단: {r.name}',
                                         f'마지막 관측 {r.last.isoformat() if r.last else "없음"} — 보고 주기 {r.interval_s // 60}분의 {factor:g}배를 넘었습니다. '
                                         '장비 점검·통신 장애 가능성이 있으며 방사선 상황에 대한 판단이 아닙니다.',
                                         dedupe=f'{key}:{r.last.isoformat() if r.last else "never"}', station_pk=r.id, is_sample=r.is_sample,
                                         detail={'last_observed_at': r.last, 'interval_s': r.interval_s})
        else:
            closed += await resolve(c, key + ':')
    return {'stale_opened': opened, 'stale_resolved': closed}


async def source_delay_scan(c: AsyncConnection, factor: float = 3.0) -> int:
    rows = (await c.execute(text("""SELECT key, name, interval_s, last_success_at FROM data_sources
        WHERE category = 'radiation' AND enabled AND key NOT IN ('rad_health', 'rad_csv')"""))).all()
    n = 0
    now = datetime.now(timezone.utc)
    for r in rows:
        late = r.last_success_at is None or (now - r.last_success_at).total_seconds() > factor * r.interval_s
        if late:
            n += await system_alert(c, 'source_delay', 'minor', f'데이터 수집 지연: {r.name}',
                                    f'마지막 성공 {r.last_success_at.isoformat() if r.last_success_at else "없음"}. 수집 주기 {r.interval_s // 60}분.',
                                    dedupe=f'delay:{r.key}:{r.last_success_at.isoformat() if r.last_success_at else "never"}')
        else:
            await resolve(c, f'delay:{r.key}:')
    return n
