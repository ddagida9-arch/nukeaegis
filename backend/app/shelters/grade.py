"""Internal management grade (A/B/C/U). NOT an official national certification — internal data management only.

  A  방호성능 검증 자료 확보   approved document of kind 'protection_full'
  B  일부 방호성능 자료 확보   approved 'protection_partial' document, or a legacy protection evidence reference (001)
  C  일반 민방위 대피시설      listed by an official civil-defence shelter dataset (source config designation =
                              'civil_defence') or an approved 'designation' document
  U  방호성능 미확인           anything else (e.g. admin-registered without documents, non-designated datasets)

Only documents approved by a reviewer count. Name, facility type, underground location, area or capacity never
change the grade. Being grade C means "general civil-defence shelter", not nuclear-blast protection.
"""
from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

DISCLAIMER = '내부 데이터 관리 구분이며 국가 공식 인증등급이 아닙니다. 핵폭발·방사선 방호 성능을 보장하지 않습니다.'
LABELS = {
    'A': '방호성능 검증 자료 확보',
    'B': '일부 방호성능 자료 확보',
    'C': '일반 민방위 대피시설',
    'U': '방호성능 미확인',
}
PROTECTION_STATUS = {  # "방호성능 검증 여부" as shown to citizens
    'A': '검증 자료 확보 (내부 검토 승인 · 공식 인증 아님)',
    'B': '일부 자료만 확보 · 전체 성능 미확인',
    'C': '미확인 (일반 민방위 대피시설)',
    'U': '미확인',
}

_SQL = text("""
WITH d AS (
  SELECT s.id,
    bool_or(doc.kind = 'protection_full')    AS full_doc,
    bool_or(doc.kind = 'protection_partial') AS partial_doc,
    bool_or(doc.kind = 'designation')        AS designation_doc
  FROM shelters s LEFT JOIN shelter_documents doc ON doc.shelter_id = s.id AND doc.status = 'approved'
  WHERE (CAST(:sid AS bigint) IS NULL OR s.id = :sid) AND (CAST(:src AS int) IS NULL OR s.source_id = :src)
  GROUP BY s.id
), g AS (
  SELECT s.id,
    CASE WHEN d.full_doc THEN 'A'
         WHEN d.partial_doc OR (s.protection_verified AND s.protection_evidence IS NOT NULL) THEN 'B'
         WHEN d.designation_doc OR (s.origin = 'public' AND src.config->>'designation' = 'civil_defence') THEN 'C'
         ELSE 'U' END AS grade,
    CASE WHEN d.full_doc THEN '승인된 방호성능 검증 문서'
         WHEN d.partial_doc THEN '승인된 일부 방호성능 문서'
         WHEN s.protection_verified AND s.protection_evidence IS NOT NULL THEN '기존 방호 근거 기록 (문서 파일 미등록)'
         WHEN d.designation_doc THEN '승인된 민방위 대피시설 지정 문서'
         WHEN s.origin = 'public' AND src.config->>'designation' = 'civil_defence' THEN '공공데이터 민방위 대피시설 목록: ' || src.name
         ELSE '방호성능·지정 근거 없음' END AS basis
  FROM shelters s JOIN d ON d.id = s.id JOIN data_sources src ON src.id = s.source_id
)
UPDATE shelters s SET mgmt_grade = g.grade, mgmt_grade_basis = g.basis,
  mgmt_grade_at = CASE WHEN s.mgmt_grade IS DISTINCT FROM g.grade OR s.mgmt_grade_at IS NULL THEN now() ELSE s.mgmt_grade_at END
FROM g WHERE g.id = s.id AND (s.mgmt_grade IS DISTINCT FROM g.grade OR s.mgmt_grade_basis IS DISTINCT FROM g.basis)
""")


async def recompute(c: AsyncConnection, *, shelter_id: int | None = None, source_id: int | None = None) -> int:
    r = await c.execute(_SQL, {'sid': shelter_id, 'src': source_id})
    return r.rowcount


def describe(grade: str, basis: str | None) -> dict[str, str | None]:
    return {'code': grade, 'label': LABELS[grade], 'protection_status': PROTECTION_STATUS[grade], 'basis': basis,
            'official_certification': False, 'disclaimer': DISCLAIMER}
