"""Korean civil-defence shelter data: CSV files from data.go.kr (header aliases for the national standard
and municipal variants) and configurable municipal OpenAPIs (e.g. 전주시 getEmergencyShelter, XML/JSON).

Coordinates: WGS84 위도/경도 columns are used as is. Projected columns (e.g. the national LOCALDATA file's
'좌표정보x(epsg5174)'/'좌표정보y(epsg5174)', Bessel 중부원점 TM) are converted to WGS84 with pyproj when the caller
passes the source CRS; without a CRS they are dropped rather than guessed.

Protection class is never inferred: imports always produce class A '핵방호 성능 미확인'. B/C are set by an
operator together with an evidence reference (see /api/shelters/{id}/protection).
"""
from __future__ import annotations

import csv
import hashlib
import io
import xml.etree.ElementTree as ET
from typing import Any

from pydantic import ValidationError

from ..pipeline.http import get
from ..pipeline.types import AdapterResult, ShelterRow
from .common import fnum

ALIASES: dict[str, list[str]] = {
    'external_id': ['관리번호', '시설번호', '시설관리번호', '데이터번호', 'dataSid', '번호', 'id'],
    'name': ['민방위대피시설명', '시설명', '사업장명', '대피시설명', '대피소명', 'civilDefenseNm', 'name'],
    'facility_type': ['민방위대피시설구분', '시설구분', '대피시설구분', '대피시설유형', 'civilDefenseType', 'type'],
    'address_road': ['소재지도로명주소', '도로명전체주소', '도로명주소', '소재지전체주소', 'roadAdd', 'address'],
    'address_jibun': ['소재지지번주소', '지번주소', 'oldAdd'],
    'lat': ['위도', '위도(EPSG4326)', 'lat', 'latitude', 'posX'],
    'lon': ['경도', '경도(EPSG4326)', 'lon', 'lng', 'longitude', 'posY'],
    'x': ['좌표정보x(epsg5174)', '좌표정보(x)', '좌표정보(X)', '좌표정보x', 'X좌표', 'x좌표', 'x', 'X'],
    'y': ['좌표정보y(epsg5174)', '좌표정보(y)', '좌표정보(Y)', '좌표정보y', 'Y좌표', 'y좌표', 'y', 'Y'],
    'capacity': ['대피가능인원수', '최대수용인원', '수용가능인원', '수용인원', 'totalPersonnel', 'capacity'],
    'area_m2': ['민방위대피시설면적', '시설면적', '소재지면적', '시설면적(㎡)', '면적', '면적(㎡)', 'civilDefenseArea', 'area'],
    'open_status': ['개방여부', '운영상태', '영업상태명', 'openStatus'],
    'normal_use': ['평시활용유형', '평시용도', 'normalTime'],
    'manager_org': ['관리기관명', '관리기관', 'facilityManagement'],
    'manager_tel': ['관리기관전화번호', '전화번호', 'tel'],
    'underground': ['지상지하구분', '지상지하구분명', '지하구분', '시설위치', '지상/지하', '위치구분'],
    'accessibility': ['장애인편의시설', '접근성', '편의시설'],
    'data_date': ['데이터기준일자', '기준일자', '데이터갱신일자', '최종수정시점', 'regDate'],
}


def _pick(row: dict[str, Any], key: str) -> str | None:
    for a in ALIASES[key]:
        v = row.get(a)
        if v not in (None, ''):
            return str(v).strip()
    return None


def _underground(v: str | None) -> bool | None:
    if not v:
        return None
    if '지하' in v:
        return True
    if '지상' in v:
        return False
    return None


def _date(v: str | None) -> str | None:
    if not v:
        return None
    d = ''.join(ch for ch in v if ch.isdigit())
    return f'{d[:4]}-{d[4:6]}-{d[6:8]}' if len(d) >= 8 else None


_TRANSFORMERS: dict[str, Any] = {}


def project(x: float, y: float, crs: str) -> tuple[float, float] | None:
    """Projected (x, y) in `crs` → (lat, lon) WGS84; None when the result is outside the Korean peninsula area."""
    from pyproj import Transformer
    t = _TRANSFORMERS.get(crs)
    if t is None:
        t = _TRANSFORMERS[crs] = Transformer.from_crs(crs, 'EPSG:4326', always_xy=True)
    lon, lat = t.transform(x, y)
    if not (32.5 <= lat <= 39.5 and 123.5 <= lon <= 132.5):
        return None
    return lat, lon


def to_row(raw: dict[str, Any], crs: str | None = None) -> ShelterRow:
    row, _ = to_row_ex(raw, crs)
    return row


def to_row_ex(raw: dict[str, Any], crs: str | None = None) -> tuple[ShelterRow, str | None]:
    """Like to_row, also returning how the coordinates were obtained (None = no usable coordinates)."""
    name = _pick(raw, 'name')
    road, jibun = _pick(raw, 'address_road'), _pick(raw, 'address_jibun')
    ext = _pick(raw, 'external_id') or hashlib.sha1(f'{name}|{road or jibun}'.encode()).hexdigest()[:16]
    lat, lon = fnum(_pick(raw, 'lat')), fnum(_pick(raw, 'lon'))
    how: str | None = 'WGS84 (원자료)' if lat is not None and lon is not None else None
    if lat is not None and lon is not None and not (30 <= lat <= 45 and 120 <= lon <= 135):
        if 30 <= lon <= 45 and 120 <= lat <= 135:  # swapped columns
            lat, lon, how = lon, lat, 'WGS84 (위도·경도 열 교차 보정)'
        elif crs:  # projected values in the lat/lon columns
            p = project(lon, lat, crs)
            lat, lon, how = (p[0], p[1], f'{crs} → WGS84 변환') if p else (None, None, None)
        else:  # projected coordinates without a declared CRS — not usable as WGS84
            lat = lon = how = None
    if (lat is None or lon is None) and crs:
        x, y = fnum(_pick(raw, 'x')), fnum(_pick(raw, 'y'))
        if x is not None and y is not None:
            p = project(x, y, crs)
            if p:
                lat, lon, how = p[0], p[1], f'{crs} → WGS84 변환'
    cap = fnum(_pick(raw, 'capacity'))
    return ShelterRow(
        external_id=ext, name=name or '', facility_type=_pick(raw, 'facility_type'), address_road=road, address_jibun=jibun,
        lat=lat, lon=lon, capacity=int(cap) if cap is not None else None, area_m2=fnum(_pick(raw, 'area_m2')),
        is_underground=_underground(_pick(raw, 'underground')), open_status=_pick(raw, 'open_status'), normal_use=_pick(raw, 'normal_use'),
        manager_org=_pick(raw, 'manager_org'), manager_tel=_pick(raw, 'manager_tel'), accessibility=_pick(raw, 'accessibility'),
        data_date=_date(_pick(raw, 'data_date')),
    ), how


def decode(data: bytes) -> str:
    for enc in ('utf-8-sig', 'cp949', 'euc-kr'):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode('utf-8', errors='replace')


def parse_csv(data: bytes, crs: str | None = None, coord_how: dict[str, str] | None = None) -> AdapterResult:
    """Parse a shelter CSV. `coord_how` (optional) receives external_id → how coordinates were obtained."""
    res = AdapterResult()
    reader = csv.DictReader(io.StringIO(decode(data)))
    headers = set(h.strip() for h in (reader.fieldnames or []) if h)
    if crs is None:  # a CRS is used only when declared — by the source config or explicitly in a column name like 'x(epsg5174)'
        import re
        m = next((re.search(r'epsg[ :_]?(\d{4,5})', h, re.I) for h in headers if re.search(r'epsg[ :_]?\d{4,5}', h, re.I)), None)
        if m and m.group(1) != '4326':
            crs = f'EPSG:{m.group(1)}'
    if not any(a in headers for a in ALIASES['name']):
        res.notes.append('시설명 열을 찾을 수 없습니다: ' + ', '.join(sorted(headers))[:300])
        return res
    nogeo = 0
    for raw in reader:
        try:
            row, how = to_row_ex({k.strip() if k else k: v for k, v in raw.items()}, crs)
            if coord_how is not None and how:
                coord_how[row.external_id] = how
            if row.lat is None:
                nogeo += 1
            res.shelters.append(row)
        except (ValidationError, ValueError, TypeError):
            res.rejected += 1
    if nogeo:
        res.notes.append(f'좌표(WGS84 위도·경도)가 없는 시설 {nogeo}곳은 지도에 표시되지 않습니다')
    return res


def parse_api(body: Any, fields: dict[str, str], fmt: str) -> tuple[list[dict[str, Any]], int | None]:
    """Return (items, totalCount) from a data.go.kr-style response, mapped to our alias names."""
    items: list[dict[str, Any]] = []
    total = None
    if fmt == 'xml':
        root = ET.fromstring(body)
        t = root.find('.//totalCount')
        total = int(t.text) if t is not None and (t.text or '').isdigit() else None
        for it in root.iter('item'):
            items.append({c.tag: (c.text or '').strip() for c in it})
    else:
        b = body.get('response', body).get('body', body) if isinstance(body, dict) else {}
        total = b.get('totalCount') if isinstance(b, dict) else None
        its = (b.get('items') or {}) if isinstance(b, dict) else {}
        lst = its.get('item', its) if isinstance(its, dict) else its
        items = lst if isinstance(lst, list) else [lst] if lst else []
    # map provider field names → canonical alias names understood by to_row
    canon = {'external_id': 'id', 'name': 'name', 'facility_type': 'type', 'address_road': 'address', 'address_jibun': 'oldAdd',
             'lat': 'lat', 'lon': 'lon', 'capacity': 'capacity', 'area_m2': 'area', 'open_status': 'openStatus',
             'normal_use': 'normalTime', 'manager_org': 'facilityManagement', 'manager_tel': 'tel', 'data_date': 'regDate'}
    mapped = [{canon[k]: it.get(src) for k, src in fields.items() if k in canon} for it in items]
    return mapped, int(total) if total is not None else None


async def fetch_api(config: dict[str, Any], api_key: str | None = None) -> AdapterResult:
    res = AdapterResult()
    if not api_key:
        res.notes.append('공공데이터포털 서비스키가 설정되지 않았습니다')
        return res
    fmt = config.get('format', 'xml')
    size = int(config.get('page_size', 100))
    for page in range(1, int(config.get('max_pages', 50)) + 1):
        params = {config.get('key_param', 'ServiceKey'): api_key, config.get('page_param', 'pageNo'): page, config.get('size_param', 'numOfRows'): size}
        if fmt == 'json':
            params[config.get('type_param', 'type')] = 'json'
        body = await get(config['url'], params=params, expect='text' if fmt == 'xml' else 'json')
        items, total = parse_api(body, config['fields'], fmt)
        for it in items:
            try:
                res.shelters.append(to_row(it))
            except (ValidationError, ValueError, TypeError):
                res.rejected += 1
        if len(items) < size or (total is not None and page * size >= total):
            break
    return res
