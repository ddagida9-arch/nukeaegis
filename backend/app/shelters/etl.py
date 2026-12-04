"""Shelter ETL: fetch (official file or OpenAPI) → parse → reproject → validate → upsert with change detection →
mark facilities that disappeared from a full snapshot → recompute internal grade → data-quality checks → sync run record.

The national file (행정안전부 민방위대피시설, LOCALDATA / 공공데이터포털 15044951) is a full daily snapshot with
EPSG:5174 coordinates. Its download URL and CRS are source configuration (data_sources.config), not hard-coded truth.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import zipfile
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..adapters import shelters as adapter
from ..config import get_settings
from ..pipeline.http import get_bytes
from ..pipeline.types import AdapterResult, ShelterRow
from . import grade, quality

log = logging.getLogger('kgdi.shelters')

SIDO = {
    '서울': '서울특별시', '부산': '부산광역시', '대구': '대구광역시', '인천': '인천광역시', '광주': '광주광역시', '대전': '대전광역시',
    '울산': '울산광역시', '세종': '세종특별자치시', '경기': '경기도', '강원': '강원특별자치도', '충북': '충청북도', '충남': '충청남도',
    '전북': '전북특별자치도', '전남': '전라남도', '경북': '경상북도', '경남': '경상남도', '제주': '제주특별자치도',
}
_SIDO_LONG = {
    '강원도': '강원특별자치도', '전라북도': '전북특별자치도', '제주도': '제주특별자치도', '충청북도': '충청북도', '충청남도': '충청남도',
    '경상북도': '경상북도', '경상남도': '경상남도', '전라남도': '전라남도', '경기도': '경기도',
}


def region(address: str | None) -> tuple[str | None, str | None]:
    """(시도, 시군구) from a Korean address; (None, None) when it cannot be read."""
    if not address:
        return None, None
    t = address.replace(',', ' ').split()
    if not t:
        return None, None
    first = t[0]
    sido = _SIDO_LONG.get(first) or next((v for k, v in SIDO.items() if first == v or first == k or first.startswith(k)), None)
    if sido is None:
        return None, None
    if sido == '세종특별자치시':
        return sido, None
    sgg = t[1] if len(t) > 1 and t[1][-1:] in ('시', '군', '구') else None
    return sido, sgg


def type_group(facility_type: str | None, normal_use: str | None, name: str | None, underground: bool | None) -> str:
    """Icon group for the map (display only — never used for protection grading)."""
    s = ' '.join(x for x in (facility_type, normal_use, name) if x)
    for key, words in (('subway', ('지하철', '역사', '전철', '역 ')), ('parking', ('주차',)), ('mall', ('상가', '쇼핑', '백화점')),
                       ('tunnel', ('터널', '지하차도', '보도')), ('apartment', ('아파트', '공동주택')), ('school', ('학교',)),
                       ('public', ('청사', '주민센터', '행정복지', '공공'))):
        if any(w in s + ' ' for w in words):
            return key
    return 'building' if underground else 'other'


def content_hash(r: ShelterRow) -> str:
    d = r.model_dump()
    d['lat'] = round(d['lat'], 6) if d['lat'] is not None else None
    d['lon'] = round(d['lon'], 6) if d['lon'] is not None else None
    return hashlib.sha256(json.dumps(d, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:32]


def unpack(data: bytes) -> bytes:
    """Return the CSV bytes from a CSV or a ZIP containing one CSV."""
    if data[:2] == b'PK':
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = [n for n in z.namelist() if n.lower().endswith('.csv')]
            if not names:
                raise ValueError('ZIP 안에 CSV 파일이 없습니다')
            return z.read(sorted(names, key=lambda n: -z.getinfo(n).file_size)[0])
    return data


UPSERT = text("""
INSERT INTO shelters (source_id, external_id, name, facility_type, address_road, address_jibun, geom, capacity, area_m2, is_underground,
  open_status, normal_use, manager_org, manager_tel, accessibility, data_date, collected_at, license,
  origin, publish_status, sido, sigungu, type_group, coord_source, content_hash, first_seen_at, last_seen_at)
VALUES (:source_id, :external_id, :name, :facility_type, :address_road, :address_jibun,
  CASE WHEN CAST(:lat AS double precision) IS NULL OR CAST(:lon AS double precision) IS NULL THEN NULL
       ELSE ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography END,
  :capacity, :area_m2, :is_underground, :open_status, :normal_use, :manager_org, :manager_tel, :accessibility,
  CAST(:data_date AS date), now(), :license, 'public', 'published', :sido, :sigungu, :type_group, :coord_source, :hash, now(), now())
ON CONFLICT (source_id, external_id) DO UPDATE SET name = EXCLUDED.name, facility_type = EXCLUDED.facility_type,
  address_road = EXCLUDED.address_road, address_jibun = EXCLUDED.address_jibun, geom = EXCLUDED.geom, capacity = EXCLUDED.capacity,
  area_m2 = EXCLUDED.area_m2, is_underground = EXCLUDED.is_underground, open_status = EXCLUDED.open_status,
  normal_use = EXCLUDED.normal_use, manager_org = EXCLUDED.manager_org, manager_tel = EXCLUDED.manager_tel,
  accessibility = coalesce(EXCLUDED.accessibility, shelters.accessibility), data_date = EXCLUDED.data_date,
  collected_at = now(), license = EXCLUDED.license, sido = EXCLUDED.sido, sigungu = EXCLUDED.sigungu, type_group = EXCLUDED.type_group,
  coord_source = EXCLUDED.coord_source, content_hash = EXCLUDED.content_hash, last_seen_at = now(),
  publish_status = CASE WHEN shelters.publish_status = 'removed' THEN 'published' ELSE shelters.publish_status END
""")
# protection_class/…, mgmt_grade (recomputed below), admin_attrs and all admin tables are never written by the ETL.


def license_allowed(src: Any) -> tuple[bool, str | None]:
    flags = (src.config or {}).get('license_flags') or {}
    if flags.get('noncommercial') and not get_settings().shelter_allow_noncommercial:
        return False, (f'이 데이터의 이용허락은 "{src.license}" 입니다(상업적 이용 금지). 상용 서비스에서는 수집하지 않습니다. '
                       '비영리 운영이면 SHELTER_ALLOW_NONCOMMERCIAL=true 로 허용할 수 있습니다.')
    return True, None


async def ingest(c: AsyncConnection, src: Any, res: AdapterResult, *, coord_how: dict[str, str] | None = None,
                 full_snapshot: bool = False, triggered_by: str = 'system') -> dict[str, Any]:
    """Store parsed rows for one source and run the post-processing. Returns run statistics."""
    run_id = (await c.execute(text("INSERT INTO shelter_sync_runs (source_key, triggered_by) VALUES (:k, :t) RETURNING id"),
                              {'k': src.key, 't': triggered_by})).scalar_one()
    ok, why = license_allowed(src)
    if not ok:
        await _finish(c, run_id, 'error', {'fetched': len(res.shelters)}, res.notes, why)
        return {'run_id': run_id, 'status': 'error', 'error': why}
    existing = {r.external_id: r.content_hash for r in await c.execute(
        text('SELECT external_id, content_hash FROM shelters WHERE source_id = :s'), {'s': src.id})}
    seen: dict[str, ShelterRow] = {}
    dup_ids = 0
    for r in res.shelters:
        if r.external_id in seen:
            dup_ids += 1
        seen[r.external_id] = r   # last one wins inside a file
    stats = {'fetched': len(res.shelters) + res.rejected, 'valid': len(seen), 'rejected': res.rejected, 'duplicate_ids_in_file': dup_ids,
             'inserted': 0, 'updated': 0, 'unchanged': 0, 'no_coordinates': 0, 'reprojected': 0, 'removed': 0}
    params = []
    for r in seen.values():
        h = content_hash(r)
        old = existing.get(r.external_id, '__new__')
        stats['inserted' if old == '__new__' else 'unchanged' if old == h else 'updated'] += 1
        if r.lat is None:
            stats['no_coordinates'] += 1
        how = (coord_how or {}).get(r.external_id)
        if how and '변환' in how:
            stats['reprojected'] += 1
        sido, sgg = region(r.address_road or r.address_jibun)
        d = r.model_dump()
        try:
            d['data_date'] = date.fromisoformat(d['data_date']) if d['data_date'] else None
        except ValueError:
            d['data_date'] = None
        params.append({**d, 'source_id': src.id, 'license': src.license, 'sido': sido, 'sigungu': sgg, 'hash': h,
                       'type_group': type_group(r.facility_type, r.normal_use, r.name, r.is_underground),
                       'coord_source': how if r.lat is not None else None})
    for i in range(0, len(params), 2000):
        await c.execute(UPSERT, params[i:i + 2000])
    if full_snapshot and existing:
        # a facility missing from a complete official snapshot is marked 'removed' (kept for history, hidden from citizens);
        # guard against truncated downloads wiping the map
        if len(seen) >= 0.5 * len(existing):
            gone = [k for k in existing if k not in seen]
            if gone:
                r = await c.execute(text("""UPDATE shelters SET publish_status = 'removed' WHERE source_id = :s AND external_id = ANY(:ids)
                                            AND publish_status = 'published'"""), {'s': src.id, 'ids': gone})
                stats['removed'] = r.rowcount
        else:
            res.notes.append(f'받은 시설 수({len(seen)})가 기존({len(existing)})의 절반 미만이라 누락 시설 정리를 건너뜀 — 파일 손상 여부 확인 필요')
    await grade.recompute(c, source_id=src.id)
    q = await quality.check(c, source_id=src.id)
    stats['quality'] = q
    status = 'ok' if not res.rejected else 'partial'
    await _finish(c, run_id, status, stats, res.notes, None)
    await c.execute(text("""UPDATE data_sources SET last_run_at = now(), last_success_at = now(), last_status = :st, last_error = NULL,
                            last_count = :n WHERE id = :i"""), {'st': status, 'n': len(seen), 'i': src.id})
    return {'run_id': run_id, 'status': status, **stats, 'notes': res.notes}


async def _finish(c: AsyncConnection, run_id: int, status: str, stats: dict[str, Any], notes: list[str], error: str | None) -> None:
    await c.execute(text("""UPDATE shelter_sync_runs SET finished_at = now(), status = :st, stats = CAST(:s AS jsonb),
                            notes = CAST(:n AS jsonb), error = :e WHERE id = :i"""),
                    {'st': status, 's': json.dumps(stats, ensure_ascii=False, default=str), 'n': json.dumps(notes, ensure_ascii=False),
                     'e': error, 'i': run_id})


def parse_file(src: Any, data: bytes) -> tuple[AdapterResult, dict[str, str]]:
    how: dict[str, str] = {}
    res = adapter.parse_csv(unpack(data), crs=(src.config or {}).get('crs'), coord_how=how)
    return res, how


async def sync_source(c: AsyncConnection, src: Any, *, data: bytes | None = None, triggered_by: str = 'system',
                      api_key: str | None = None) -> dict[str, Any]:
    """Run one shelter source. `data` = an uploaded file (otherwise the configured URL / API is fetched)."""
    cfg = src.config or {}
    kind = cfg.get('kind', 'file')
    if data is None and kind == 'pending':
        return {'status': 'skipped', 'reason': cfg.get('pending_reason', '공식 API 필드가 확인되지 않아 연동하지 않았습니다 (미구현)')}
    try:
        if data is not None or kind == 'file':
            if data is None:
                if not cfg.get('url'):
                    return {'status': 'skipped', 'reason': '다운로드 URL이 설정되지 않았습니다 (파일 업로드로 동기화하세요)'}
                data = await get_bytes(cfg['url'], max_bytes=int(cfg.get('max_mb', 100)) * 1024 * 1024)
            res, how = parse_file(src, data)
        else:  # data.go.kr-style OpenAPI with a verified field mapping
            res, how = await adapter.fetch_api(cfg, api_key), {}
    except Exception as e:  # noqa: BLE001 — record the failure on the source and the run
        msg = f'{type(e).__name__}: {e}'[:500]
        await c.execute(text("INSERT INTO shelter_sync_runs (source_key, triggered_by, finished_at, status, error) VALUES (:k, :t, now(), 'error', :e)"),
                        {'k': src.key, 't': triggered_by, 'e': msg})
        await c.execute(text("UPDATE data_sources SET last_run_at = now(), last_status = 'error', last_error = :e WHERE id = :i"), {'e': msg, 'i': src.id})
        return {'status': 'error', 'error': msg}
    if not res.shelters and res.notes:
        await c.execute(text("INSERT INTO shelter_sync_runs (source_key, triggered_by, finished_at, status, error, notes) VALUES (:k, :t, now(), 'error', :e, CAST(:n AS jsonb))"),
                        {'k': src.key, 't': triggered_by, 'e': res.notes[0][:500], 'n': json.dumps(res.notes, ensure_ascii=False)})
        return {'status': 'error', 'error': res.notes[0]}
    return await ingest(c, src, res, coord_how=how, full_snapshot=bool(cfg.get('full_snapshot')) and data is not None, triggered_by=triggered_by)


def now() -> datetime:
    return datetime.now(timezone.utc)
