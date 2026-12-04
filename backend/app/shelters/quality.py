"""Data-quality validation for shelter records. Issues are stored per facility (shelter_quality_issues) and
recomputed after every sync. They are flags for administrators to verify — nothing is auto-corrected.

Rule references:
  * 1인당 0.825㎡ — 민방위 대피시설 "1인당 소요 전용 면적 기준" (서울특별시 안전누리집, https://news.seoul.go.kr/safe/archives/2094).
    Published capacity well above area ÷ 0.825 is flagged as '확인 필요', never rewritten.
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

M2_PER_PERSON = 0.825
STALE_DAYS = 400

CHECKS: list[tuple[str, str, str, str]] = [
    # code, severity, description, SQL condition on shelters s
    ('no_coordinates', 'error', '좌표 없음 — 지도·반경 검색에서 제외됨', 's.geom IS NULL'),
    ('outside_korea', 'error', '좌표가 대한민국 범위 밖', "s.geom IS NOT NULL AND NOT ST_Intersects(s.geom::geometry, ST_MakeEnvelope(124, 33, 132, 39, 4326))"),
    ('no_address', 'warning', '도로명·지번 주소 없음', "coalesce(s.address_road, '') = '' AND coalesce(s.address_jibun, '') = ''"),
    ('no_region', 'info', '주소에서 시도를 읽을 수 없음 (지역 검색 제외)', 's.sido IS NULL'),
    ('capacity_missing', 'warning', '공시 수용인원 없음', 's.capacity IS NULL'),
    ('capacity_zero', 'warning', '공시 수용인원 0명', 's.capacity = 0'),
    ('capacity_vs_area', 'warning', f'공시 수용인원이 면적 기준(1인당 {M2_PER_PERSON}㎡)보다 5% 이상 많음 — 확인 필요',
     f's.capacity IS NOT NULL AND s.area_m2 > 0 AND s.capacity > (s.area_m2 / {M2_PER_PERSON}) * 1.05'),
    ('area_missing', 'info', '대피 가능 면적 없음', 's.area_m2 IS NULL'),
    ('underground_unknown', 'info', '지상·지하 구분 미확인', 's.is_underground IS NULL'),
    ('no_contact', 'info', '관리기관 연락처 없음', "coalesce(s.manager_tel, '') = ''"),
    ('stale_data_date', 'warning', f'데이터 기준일이 {STALE_DAYS}일 이상 지남', f"s.data_date IS NOT NULL AND s.data_date < current_date - {STALE_DAYS}"),
    ('legacy_evidence_without_document', 'warning', '방호 근거 기록은 있으나 검증 문서 파일이 등록되지 않음',
     "s.protection_verified AND NOT EXISTS (SELECT 1 FROM shelter_documents d WHERE d.shelter_id = s.id AND d.status = 'approved' AND d.kind LIKE 'protection_%')"),
]


async def check(c: AsyncConnection, *, source_id: int | None = None, shelter_id: int | None = None) -> dict[str, int]:
    scope = '(CAST(:src AS int) IS NULL OR s.source_id = :src) AND (CAST(:sid AS bigint) IS NULL OR s.id = :sid)'
    p = {'src': source_id, 'sid': shelter_id}
    await c.execute(text(f'DELETE FROM shelter_quality_issues q USING shelters s WHERE q.shelter_id = s.id AND {scope}'), p)
    counts: dict[str, int] = {}
    for code, sev, desc, cond in CHECKS:
        r = await c.execute(text(f"""INSERT INTO shelter_quality_issues (shelter_id, code, severity, detail)
            SELECT s.id, :code, :sev, :desc FROM shelters s WHERE {scope} AND ({cond}) ON CONFLICT (shelter_id, code) DO NOTHING"""),
            {**p, 'code': code, 'sev': sev, 'desc': desc})
        if r.rowcount:
            counts[code] = r.rowcount
    # possible duplicates across sources: same normalised name within 30 m
    r = await c.execute(text(f"""INSERT INTO shelter_quality_issues (shelter_id, code, severity, detail)
        SELECT DISTINCT s.id, 'possible_duplicate', 'warning', '다른 출처에 같은 이름의 시설이 30m 안에 있음 (#' || o.id || ')'
        FROM shelters s JOIN shelters o ON o.id <> s.id AND o.source_id <> s.source_id AND o.geom IS NOT NULL
          AND replace(o.name, ' ', '') = replace(s.name, ' ', '') AND ST_DWithin(o.geom, s.geom, 30)
        WHERE s.geom IS NOT NULL AND {scope} ON CONFLICT (shelter_id, code) DO NOTHING"""), p)
    if r.rowcount:
        counts['possible_duplicate'] = r.rowcount
    return counts


async def summary(c: AsyncConnection) -> dict[str, Any]:
    rs = await c.execute(text("""SELECT code, severity, max(detail) AS detail, count(*) AS n FROM shelter_quality_issues
                                 GROUP BY code, severity ORDER BY CASE severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, n DESC"""))
    total = (await c.execute(text('SELECT count(*) FROM shelters'))).scalar_one()
    return {'total_facilities': total, 'issues': [dict(r._mapping) for r in rs]}
