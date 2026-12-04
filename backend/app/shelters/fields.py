"""Field registry for the shelter digital twin.

Each field says where its value may come from:
  public  — a column filled by the official public-data ETL (shelters.<column>)
  admin   — only from an administrator proposal approved by another person (shelters.admin_attrs)
Fields that have a public column can also be corrected by an approved admin value; the response then carries both the
published value and the corrected one, so citizens can see which is which. A field with no value is '미확인'.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

UNKNOWN = '미확인'


@dataclass(frozen=True)
class Field:
    key: str
    label: str
    kind: str                 # text | int | float | bool | enum
    column: str | None = None  # public column (None → admin-only)
    choices: tuple[str, ...] = ()
    unit: str = ''


FIELDS: tuple[Field, ...] = (
    Field('name', '시설명', 'text', 'name'),
    Field('address_road', '도로명주소', 'text', 'address_road'),
    Field('address_jibun', '지번주소', 'text', 'address_jibun'),
    Field('facility_type', '시설 구분(공시)', 'text', 'facility_type'),
    Field('normal_use', '평시 용도(공시)', 'text', 'normal_use'),
    Field('is_underground', '지상·지하 구분', 'bool', 'is_underground'),
    Field('underground_floors', '지하 층수', 'int', None, unit='층'),
    Field('total_area_m2', '시설 전체 면적', 'float', None, unit='㎡'),
    Field('shelter_area_m2', '대피 가능 면적', 'float', 'area_m2', unit='㎡'),
    Field('capacity_published', '공시 수용인원', 'int', 'capacity', unit='명'),
    Field('capacity_verified', '현장 검증 수용인원', 'int', None, unit='명'),
    Field('manager_org', '운영(관리)기관', 'text', 'manager_org'),
    Field('manager_tel', '연락처', 'text', 'manager_tel'),
    Field('open_status', '운영 상태(공시)', 'text', 'open_status'),
    Field('access_open', '접근 가능 여부', 'bool', None),
    Field('accessible', '장애인 접근성', 'bool', None),
    Field('emergency_power', '비상전원', 'bool', None),
    Field('ventilation', '환기설비', 'bool', None),
    Field('water_supply', '급수설비', 'bool', None),
    Field('toilet', '화장실', 'bool', None),
)
BY_KEY = {f.key: f for f in FIELDS}
# fields an admin may propose; coordinates are changed through the dedicated location endpoint
EDITABLE = {f.key for f in FIELDS}
FILTERABLE_BOOL = ('accessible', 'emergency_power', 'water_supply', 'ventilation', 'toilet', 'access_open')


def coerce(f: Field, v: Any) -> Any:
    """Validate an admin-proposed value. None resets the field to 미확인."""
    if v is None:
        return None
    if f.kind == 'bool':
        if isinstance(v, bool):
            return v
        s = str(v).strip().lower()
        if s in ('true', '1', 'y', 'yes', '예', '있음', '가능'):
            return True
        if s in ('false', '0', 'n', 'no', '아니오', '없음', '불가'):
            return False
        raise ValueError(f'{f.label}: 예/아니오 값이 필요합니다')
    if f.kind == 'int':
        n = int(float(v))
        if n < 0 or n > 10_000_000:
            raise ValueError(f'{f.label}: 범위를 벗어난 값')
        return n
    if f.kind == 'float':
        x = float(v)
        if x < 0 or x > 10_000_000:
            raise ValueError(f'{f.label}: 범위를 벗어난 값')
        return x
    s = str(v).strip()
    if not s or len(s) > 300:
        raise ValueError(f'{f.label}: 1~300자 문자열이 필요합니다')
    return s


def display(f: Field, v: Any) -> str:
    if v is None:
        return UNKNOWN
    if f.kind == 'bool':
        if f.key == 'is_underground':
            return '지하' if v else '지상'
        if f.key in ('emergency_power', 'ventilation', 'water_supply', 'toilet'):
            return '있음' if v else '없음'
        return '가능' if v else '불가'
    if f.kind in ('int', 'float'):
        n = float(v)
        s = f'{int(n):,}' if n.is_integer() else f'{n:,.1f}'
        return f'{s}{f.unit}'
    return str(v)


def resolve(row: dict[str, Any], license: str | None = None) -> list[dict[str, Any]]:
    """Field-by-field values with provenance: public value, approved admin value, or 미확인."""
    attrs = row.get('admin_attrs') or {}
    out = []
    for f in FIELDS:
        pub = row.get(f.column) if f.column else None
        adm = attrs.get(f.key)
        if adm is not None:
            val, origin = adm.get('value'), 'admin'
        elif pub is not None and pub != '':
            val, origin = pub, ('public' if row.get('origin') == 'public' else 'admin')
        else:
            val, origin = None, 'unknown'
        item: dict[str, Any] = {'key': f.key, 'label': f.label, 'value': val, 'display': display(f, val), 'origin': origin}
        if origin == 'admin' and adm is not None:
            item.update(evidence=adm.get('evidence'), observed_on=adm.get('observed_on'), approved_at=adm.get('approved_at'))
            if f.column:
                item['public_value'] = pub
                item['public_display'] = display(f, pub)
        if origin == 'public':
            item.update(source=row.get('source_name'), data_date=row.get('data_date'), collected_at=row.get('collected_at'), license=license or row.get('license'))
        out.append(item)
    return out


def value(row: dict[str, Any], key: str) -> Any:
    f = BY_KEY[key]
    adm = (row.get('admin_attrs') or {}).get(key)
    if adm is not None:
        return adm.get('value')
    return row.get(f.column) if f.column else None
