"""Synthetic national shelter file for tests. Header names follow the aliases the ETL accepts (LOCALDATA-style
'좌표정보x(epsg5174)' columns); values are invented and placed in 대구 so they do not mix with other fixtures."""
from __future__ import annotations

import csv
import io
import zipfile

from pyproj import Transformer

HEAD = ['관리번호', '민방위대피시설명', '민방위대피시설구분', '도로명전체주소', '소재지전체주소', '시설면적', '대피가능인원수', '영업상태명',
        '평시활용유형', '관리기관명', '관리기관전화번호', '지상지하구분', '데이터갱신일자', '좌표정보x(epsg5174)', '좌표정보y(epsg5174)']
# id, name, type, road address, area, capacity, use, underground, lat, lon
ROWS = [
    ('T-001', '[합성] 반월당역 지하상가', '공공용시설', '대구광역시 중구 달구벌대로 지하 2100', 8250, 10000, '지하상가', '지하', 35.8655, 128.5935),
    ('T-002', '[합성] 동성로 공영주차장', '공공용시설', '대구광역시 중구 동성로 1', 825, 1000, '지하주차장', '지하', 35.8690, 128.5960),
    ('T-003', '[합성] 수성구청 지하', '정부지원시설', '대구광역시 수성구 달구벌대로 2423', 412, 2000, '청사', '지하', 35.8581, 128.6306),  # capacity > area rule
    ('T-004', '[합성] 북구 아파트 지하', '공공용시설', '대구 북구 칠곡중앙대로 1', 1650, 2000, '아파트', '지하', 35.9420, 128.5530),
    ('T-005', '[합성] 지상 체육관', '공공용시설', '대구광역시 달서구 학산로 1', 3000, 3600, '체육관', '지상', 35.8290, 128.5320),
    ('T-006', '[합성] 좌표 없는 시설', '공공용시설', '대구광역시 남구 대명로 1', 100, 121, '주차장', '지하', None, None),
]
_T = Transformer.from_crs('EPSG:4326', 'EPSG:5174', always_xy=True)


def make(rows=ROWS, *, zipped: bool = True, encoding: str = 'cp949', changed: dict[str, dict] | None = None) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(HEAD)
    for r in rows:
        ext, name, typ, road, area, cap, use, ug, lat, lon = r
        ch = (changed or {}).get(ext, {})
        x, y = _T.transform(lon, lat) if lat is not None else ('', '')
        w.writerow([ext, ch.get('name', name), typ, road, '', area, ch.get('capacity', cap), '사용중', use, '대구광역시', '053-000-0000', ug,
                    '2026-10-27', f'{x:.3f}' if x != '' else '', f'{y:.3f}' if y != '' else ''])
    data = buf.getvalue().encode(encoding)
    if not zipped:
        return data
    z = io.BytesIO()
    with zipfile.ZipFile(z, 'w') as f:
        f.writestr('fulldata_civil_defense.csv', data)
    return z.getvalue()
