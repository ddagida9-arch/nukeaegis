"""Read model for citizens: search / filters / nearby / detail / capacity / GeoJSON.

Only publish_status = 'published' facilities are returned. Every attribute carries its provenance (public data,
approved admin value, operator report) or '미확인'. Remaining capacity is computed only from a fresh real-time
occupancy report — never estimated.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from . import fields as F
from . import grade as G

AREA = "coalesce((s.admin_attrs->'shelter_area_m2'->>'value')::float8, s.area_m2)"
ACCESSIBLE = "coalesce((s.admin_attrs->'accessible'->>'value')::boolean, st.accessible)"


def adm_bool(key: str) -> str:
    return f"(s.admin_attrs->'{key}'->>'value')::boolean"


COLS = f"""
  s.id, s.external_id, s.name, s.facility_type, s.normal_use, s.address_road, s.address_jibun,
  ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon, s.capacity, s.area_m2, s.is_underground, s.open_status,
  s.manager_org, s.manager_tel, s.accessibility, s.protection_class, s.protection_verified, s.protection_evidence,
  s.data_date, s.collected_at, s.license, s.mgmt_grade, s.mgmt_grade_basis, s.mgmt_grade_at, s.origin, s.publish_status,
  s.sido, s.sigungu, s.type_group, s.coord_source, s.admin_attrs, s.first_seen_at, s.last_seen_at,
  src.key AS source_key, src.name AS source_name, src.provider AS source_provider, src.terms_url AS source_terms_url,
  st.operating, st.occupancy, st.occupancy_at, st.occupancy_source, st.capacity_override, st.available_at,
  st.accessible AS reported_accessible, st.reported_by, st.updated_at AS status_updated_at, {AREA} AS shelter_area
"""
FROM = 'FROM shelters s JOIN data_sources src ON src.id = s.source_id LEFT JOIN shelter_status st ON st.shelter_id = s.id'


@dataclass
class Filters:
    q: str | None = None
    sido: str | None = None
    sigungu: str | None = None
    underground: bool | None = None
    area_min: float | None = None
    area_max: float | None = None
    cap_min: int | None = None
    cap_max: int | None = None
    operating: list[str] = field(default_factory=list)       # open | closed | full | unknown
    accessible: bool | None = None
    grades: list[str] = field(default_factory=list)          # A B C U
    protection_checked: bool | None = None                   # True → A or B (some verification document approved)
    emergency_power: bool | None = None
    water_supply: bool | None = None
    type_group: str | None = None
    lat: float | None = None
    lon: float | None = None
    radius_km: float | None = None
    bbox: tuple[float, float, float, float] | None = None
    include_unpublished: bool = False

    def where(self) -> tuple[str, dict[str, Any]]:
        w: list[str] = []
        p: dict[str, Any] = {}
        if not self.include_unpublished:
            w.append("s.publish_status = 'published'")
        if self.q:
            w.append("(s.name ILIKE :q OR coalesce(s.address_road, '') ILIKE :q OR coalesce(s.address_jibun, '') ILIKE :q OR s.external_id = :qe)")
            p['q'] = '%' + self.q.replace('%', r'\%').replace('_', r'\_') + '%'
            p['qe'] = self.q
        if self.sido:
            w.append('s.sido = :sido')
            p['sido'] = self.sido
        if self.sigungu:
            w.append('s.sigungu = :sgg')
            p['sgg'] = self.sigungu
        if self.underground is not None:
            w.append('s.is_underground = :ug')
            p['ug'] = self.underground
        if self.area_min is not None:
            w.append(f'{AREA} >= :amin')
            p['amin'] = self.area_min
        if self.area_max is not None:
            w.append(f'{AREA} <= :amax')
            p['amax'] = self.area_max
        if self.cap_min is not None:
            w.append('s.capacity >= :cmin')
            p['cmin'] = self.cap_min
        if self.cap_max is not None:
            w.append('s.capacity <= :cmax')
            p['cmax'] = self.cap_max
        if self.operating:
            w.append("coalesce(st.operating, 'unknown') = ANY(:ops)")
            p['ops'] = self.operating
        if self.accessible is not None:
            w.append(f'{ACCESSIBLE} = :acc')
            p['acc'] = self.accessible
        grades = set(self.grades)
        if self.protection_checked is True:
            grades = (grades & {'A', 'B'}) if grades else {'A', 'B'}
        elif self.protection_checked is False:
            grades = (grades & {'C', 'U'}) if grades else {'C', 'U'}
        if grades or self.protection_checked is not None:
            w.append('s.mgmt_grade = ANY(:grades)')
            p['grades'] = sorted(grades)
        for key in ('emergency_power', 'water_supply'):
            v = getattr(self, key)
            if v is not None:
                w.append(f'{adm_bool(key)} = :{key}')
                p[key] = v
        if self.type_group:
            w.append('s.type_group = :tg')
            p['tg'] = self.type_group
        if self.lat is not None and self.lon is not None and self.radius_km:
            w.append('s.geom IS NOT NULL AND ST_DWithin(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r)')
            p.update(lat=self.lat, lon=self.lon, r=self.radius_km * 1000)
        if self.bbox:
            w.append('s.geom IS NOT NULL AND ST_Intersects(s.geom::geometry, ST_MakeEnvelope(:w, :s, :e, :n, 4326))')
            p.update(w=self.bbox[0], s=self.bbox[1], e=self.bbox[2], n=self.bbox[3])
        return (' WHERE ' + ' AND '.join(w)) if w else '', p


def parse_bbox(b: str | None) -> tuple[float, float, float, float] | None:
    if not b:
        return None
    try:
        w, s, e, n = (float(x) for x in b.split(','))
    except ValueError:
        raise ValueError('bbox must be west,south,east,north')
    return w, s, e, n


def _iso(v: Any) -> Any:
    return v.isoformat() if isinstance(v, datetime) else v


def capacity_of(r: dict[str, Any]) -> dict[str, Any]:
    """Four separate capacity values, each with its own time and source. Never fills a gap by estimation."""
    stale_min = get_settings().shelter_occupancy_stale_min
    now = datetime.now(timezone.utc)
    adm = (r.get('admin_attrs') or {}).get('capacity_verified')
    pub = r.get('capacity')
    out: dict[str, Any] = {
        'published': {'value': pub, 'display': F.display(F.BY_KEY['capacity_published'], pub), 'source': r.get('source_name'),
                      'data_date': _iso(r.get('data_date')), 'collected_at': _iso(r.get('collected_at')), 'label': '공시 수용인원'},
        'field_verified': {'value': adm.get('value') if adm else None, 'display': F.display(F.BY_KEY['capacity_verified'], adm.get('value') if adm else None),
                           'observed_on': adm.get('observed_on') if adm else None, 'evidence': adm.get('evidence') if adm else None,
                           'approved_at': adm.get('approved_at') if adm else None, 'label': '현장 검증 수용인원'},
        'available_now': {'value': r.get('capacity_override'), 'updated_at': _iso(r.get('available_at') or (r.get('status_updated_at') if r.get('capacity_override') is not None else None)),
                          'reported_by': r.get('reported_by') if r.get('capacity_override') is not None else None, 'label': '현재 이용 가능 인원',
                          'display': F.UNKNOWN if r.get('capacity_override') is None else f"{r['capacity_override']:,}명"},
    }
    occ = r.get('occupancy')
    occ_at = r.get('occupancy_at') or (r.get('status_updated_at') if occ is not None else None)
    stale = bool(occ is not None and occ_at and now - occ_at > timedelta(minutes=stale_min))
    out['realtime_occupancy'] = {
        'value': occ, 'measured_at': _iso(occ_at), 'source': r.get('occupancy_source') or ('manual_report' if occ is not None else None),
        'provided': occ is not None, 'stale': stale, 'stale_after_min': stale_min, 'label': '실시간 입실 인원',
        'display': '실시간 입실 정보 미제공' if occ is None else f'{occ:,}명' + (' (갱신 지연)' if stale else ''),
    }
    base, basis = None, None
    for key, label in (('available_now', '현재 이용 가능 인원'), ('field_verified', '현장 검증 수용인원'), ('published', '공시 수용인원')):
        if out[key]['value'] is not None:
            base, basis = out[key]['value'], label
            break
    if occ is None:
        rem = {'value': None, 'reason': '실시간 입실 정보가 제공되지 않아 잔여 인원을 계산하지 않습니다'}
    elif stale:
        rem = {'value': None, 'reason': f'입실 정보가 {stale_min}분 이상 갱신되지 않아 잔여 인원을 계산하지 않습니다'}
    elif base is None:
        rem = {'value': None, 'reason': '기준 수용인원이 없어 잔여 인원을 계산하지 않습니다'}
    else:
        rem = {'value': max(0, base - occ), 'basis': f'{basis} − 실시간 입실 인원', 'as_of': _iso(occ_at)}
    out['remaining'] = rem
    times = [t for t in (r.get('collected_at'), r.get('available_at'), occ_at) if t]
    out['updated_at'] = _iso(max(times)) if times else None
    return out


def operating_of(r: dict[str, Any]) -> dict[str, Any]:
    op = r.get('operating') or 'unknown'
    label = {'open': '개방', 'closed': '운영 중단', 'full': '만원', 'unknown': '미확인'}[op]
    return {'code': op, 'label': label, 'updated_at': _iso(r.get('status_updated_at')), 'reported_by': r.get('reported_by'),
            'published_status': r.get('open_status') or F.UNKNOWN}


def summary(r: dict[str, Any]) -> dict[str, Any]:
    """Compact list item (also keeps the legacy keys used by the command center and evacuation pages)."""
    acc = F.value(r, 'accessible')
    acc_origin = 'admin' if acc is not None else None
    if acc is None and r.get('reported_accessible') is not None:
        acc, acc_origin = r['reported_accessible'], 'operator_report'
    out = {k: r.get(k) for k in ('id', 'external_id', 'name', 'facility_type', 'normal_use', 'address_road', 'address_jibun', 'lat', 'lon',
                                  'capacity', 'area_m2', 'is_underground', 'open_status', 'manager_org', 'manager_tel', 'accessibility',
                                  'protection_class', 'protection_verified', 'protection_evidence', 'data_date', 'collected_at', 'license',
                                  'sido', 'sigungu', 'type_group', 'origin', 'source_key', 'source_name', 'coord_source')}
    if 'distance_m' in r:
        out['distance_m'] = r['distance_m']
    out['grade'] = G.describe(r['mgmt_grade'], r.get('mgmt_grade_basis'))
    out['operating'] = operating_of(r)
    out['capacity_info'] = capacity_of(r)
    out['facilities'] = {k: {'value': (acc if k == 'accessible' else F.value(r, k)),
                             'display': F.display(F.BY_KEY[k], acc if k == 'accessible' else F.value(r, k)),
                             'origin': (acc_origin if k == 'accessible' else ('admin' if F.value(r, k) is not None else None)) or 'unknown'}
                         for k in ('accessible', 'emergency_power', 'water_supply', 'ventilation', 'toilet', 'access_open', 'underground_floors')}
    out['shelter_area_m2'] = r.get('shelter_area')
    return out


async def search(c: AsyncConnection, f: Filters, *, limit: int, offset: int = 0, sort: str = 'auto') -> dict[str, Any]:
    where, p = f.where()
    dist = ''
    order = 's.name, s.id'
    if f.lat is not None and f.lon is not None:
        dist = ', ST_Distance(s.geom, ST_SetSRID(ST_MakePoint(:olon, :olat), 4326)::geography) AS distance_m'
        p.update(olat=f.lat, olon=f.lon)
        if sort in ('auto', 'distance'):
            order = 'distance_m NULLS LAST, s.id'
    if sort == 'capacity':
        order = 's.capacity DESC NULLS LAST, s.id'
    elif sort == 'area':
        order = f'{AREA} DESC NULLS LAST, s.id'
    total = (await c.execute(text(f'SELECT count(*) {FROM}{where}'), p)).scalar_one()
    rs = await c.execute(text(f'SELECT {COLS}{dist} {FROM}{where} ORDER BY {order} LIMIT :lim OFFSET :off'), {**p, 'lim': limit, 'off': offset})
    items = [summary(dict(r._mapping)) for r in rs]
    return {'total': total, 'count': len(items), 'offset': offset, 'items': items}


async def detail(c: AsyncConnection, sid: int, *, admin: bool = False) -> dict[str, Any] | None:
    f = Filters(include_unpublished=admin)
    where, p = f.where()
    where = (where + ' AND ' if where else ' WHERE ') + 's.id = :id'
    r = (await c.execute(text(f'SELECT {COLS} {FROM}{where}'), {**p, 'id': sid})).first()
    if r is None:
        return None
    r = dict(r._mapping)
    out = summary(r)
    flds = F.resolve(r)
    for it in flds:
        if it['key'] == 'accessible' and it['origin'] == 'unknown' and r.get('reported_accessible') is not None:
            it.update(value=r['reported_accessible'], display=F.display(F.BY_KEY['accessible'], r['reported_accessible']), origin='operator_report',
                      updated_at=_iso(r.get('status_updated_at')))
    out['fields'] = flds
    out['publish_status'] = r['publish_status']
    out['first_seen_at'], out['last_seen_at'] = r['first_seen_at'], r['last_seen_at']
    pub_only = '' if admin else " AND status = 'approved'"
    out['entrances'] = [dict(x._mapping) for x in await c.execute(text(f"""
        SELECT id, label, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lon, step_free, note, status, reviewed_at
        FROM shelter_entrances WHERE shelter_id = :id{pub_only} ORDER BY id"""), {'id': sid})]
    out['photos'] = [dict(x._mapping) for x in await c.execute(text(f"""
        SELECT id, caption, taken_on, width, height, status, is_public FROM shelter_photos
        WHERE shelter_id = :id{'' if admin else " AND status = 'approved' AND is_public"} ORDER BY id"""), {'id': sid})]
    docs = [dict(x._mapping) for x in await c.execute(text(f"""
        SELECT id, kind, title, issuer, doc_no, issued_on, sensitivity, status, file_name, size_bytes, sha256, submitted_at, reviewed_at
        FROM shelter_documents WHERE shelter_id = :id{pub_only} ORDER BY id"""), {'id': sid})]
    if admin:
        out['documents'] = docs
    else:
        # citizens see that approved documents exist; details only for documents marked public. Files are never served.
        out['documents'] = {'approved_count': len(docs), 'by_kind': {k: sum(1 for d in docs if d['kind'] == k) for k in {d['kind'] for d in docs}},
                            'public': [{k: d[k] for k in ('kind', 'title', 'issuer', 'issued_on')} for d in docs if d['sensitivity'] == 'public'],
                            'note': '방호성능 문서 원본과 내부 도면은 공개하지 않습니다.'}
    out['models'] = [dict(x._mapping) for x in await c.execute(text(f"""
        SELECT id, format, url, detail_level, provenance, height_offset_m, status FROM shelter_models WHERE shelter_id = :id{pub_only} ORDER BY id"""), {'id': sid})]
    floors = F.value(r, 'underground_floors')
    area = r.get('shelter_area')
    out['underground'] = {
        'is_underground': r.get('is_underground'), 'display': F.display(F.BY_KEY['is_underground'], r.get('is_underground')),
        'floors': floors, 'floors_display': F.display(F.BY_KEY['underground_floors'], floors), 'shelter_area_m2': area,
        'schematic': ({'floors': floors, 'area_m2': area, 'assumed_floor_height_m': 3.5,
                       'note': '면적·층수로 그린 개략 도식입니다. 실제 구조·깊이·평면이 아닙니다.'}
                      if r.get('is_underground') and floors and area else None),
    }
    out['provenance'] = {'source_key': r['source_key'], 'source': r['source_name'], 'provider': r['source_provider'], 'license': r['license'],
                         'terms_url': r['source_terms_url'], 'data_date': r['data_date'], 'collected_at': r['collected_at'], 'origin': r['origin'],
                         'coord_source': r['coord_source'] or F.UNKNOWN}
    if admin:
        out['quality_issues'] = [dict(x._mapping) for x in await c.execute(text(
            'SELECT code, severity, detail, detected_at FROM shelter_quality_issues WHERE shelter_id = :id ORDER BY severity, code'), {'id': sid})]
        out['admin_attrs'] = r['admin_attrs']
    return out


async def geojson(c: AsyncConnection, f: Filters, *, cluster: str | None, cell_deg: float, limit: int) -> dict[str, Any]:
    where, p = f.where()
    geo = (where + ' AND ' if where else ' WHERE ') + 's.geom IS NOT NULL'
    if cluster == 'sido':
        rs = await c.execute(text(f"""SELECT coalesce(s.sido, '지역 미상') AS key, count(*) AS n, avg(ST_X(s.geom::geometry)) AS lon,
              avg(ST_Y(s.geom::geometry)) AS lat, count(*) FILTER (WHERE s.mgmt_grade IN ('A', 'B')) AS checked, sum(s.capacity) AS cap
            {FROM}{geo} GROUP BY 1 ORDER BY n DESC"""), p)
        feats = [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [r.lon, r.lat]},
                  'properties': {'cluster': True, 'level': 'sido', 'key': r.key, 'count': r.n, 'protection_checked': r.checked, 'capacity_published_sum': r.cap}}
                 for r in rs]
    elif cluster == 'grid':
        rs = await c.execute(text(f"""SELECT count(*) AS n, avg(ST_X(s.geom::geometry)) AS lon, avg(ST_Y(s.geom::geometry)) AS lat,
              min(s.id) AS any_id, count(*) FILTER (WHERE s.mgmt_grade IN ('A', 'B')) AS checked
            {FROM}{geo} GROUP BY floor(ST_X(s.geom::geometry) / :cell), floor(ST_Y(s.geom::geometry) / :cell) LIMIT :lim"""), {**p, 'cell': cell_deg, 'lim': limit})
        feats = [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [r.lon, r.lat]},
                  'properties': {'cluster': r.n > 1, 'level': 'grid', 'count': r.n, 'protection_checked': r.checked, **({'id': r.any_id} if r.n == 1 else {})}}
                 for r in rs]
    else:
        rs = await c.execute(text(f"""SELECT s.id, s.name, ST_X(s.geom::geometry) AS lon, ST_Y(s.geom::geometry) AS lat, s.mgmt_grade, s.type_group,
              s.is_underground, s.capacity, coalesce(st.operating, 'unknown') AS operating, s.sido, s.origin
            {FROM}{geo} ORDER BY s.id LIMIT :lim"""), {**p, 'lim': limit})
        feats = [{'type': 'Feature', 'id': r.id, 'geometry': {'type': 'Point', 'coordinates': [round(r.lon, 6), round(r.lat, 6)]},
                  'properties': {'id': r.id, 'name': r.name, 'grade': r.mgmt_grade, 'type_group': r.type_group, 'underground': r.is_underground,
                                 'capacity_published': r.capacity, 'operating': r.operating, 'sido': r.sido, 'origin': r.origin}}
                 for r in rs]
    return {'type': 'FeatureCollection', 'features': feats,
            'metadata': {'cluster': cluster, 'count': len(feats), 'grade_disclaimer': G.DISCLAIMER,
                         'note': '내부 방호시설 도면·민감 보안정보는 포함하지 않습니다.'}}
