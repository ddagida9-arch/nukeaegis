"""행정안전부 긴급재난문자 — 재난안전데이터공유플랫폼 (safetydata.go.kr) API DSSP-IF-00247.

Request:  GET https://www.safetydata.go.kr/V2/api/DSSP-IF-00247?serviceKey=…&pageNo=1&numOfRows=…&returnType=json
Response: JSON {"body": [ {...}, … ]}  or XML <row>…</row> items, with the fields
          MSG_CN (message text), RCPTN_RGN_NM (receiving region), CRT_DT (created time),
          EMRG_STEP_NM (emergency step, e.g. 안전안내 / 긴급재난 / 위급재난), DST_SE_NM (disaster type), SN (serial, if present).
The endpoint and field names follow the platform's dataset page and a public open-source client
(github.com/redchupa/kr_component_kit, disaster/api.py); they must be re-checked against the official
specification when a service key is issued. Nothing is invented: unparsable items are skipped and counted.
"""
from __future__ import annotations

import hashlib
import json
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from ..config import get_settings

URL = 'https://www.safetydata.go.kr/V2/api/DSSP-IF-00247'
PAGE_URL = 'https://www.safetydata.go.kr/'
KST = timezone(timedelta(hours=9))
FIELDS = ('MSG_CN', 'RCPTN_RGN_NM', 'CRT_DT', 'EMRG_STEP_NM', 'DST_SE_NM', 'SN')
_FORMATS = ('%Y/%m/%d %H:%M:%S', '%Y-%m-%d %H:%M:%S', '%Y%m%d%H%M%S', '%Y/%m/%d %H:%M', '%Y-%m-%d %H:%M', '%Y-%m-%dT%H:%M:%S')


def parse_time(v: str | None) -> datetime | None:
    """CRT_DT in KST → aware datetime (several observed formats)."""
    s = (v or '').strip()
    if not s:
        return None
    s = s.split('.')[0]
    for f in _FORMATS:
        try:
            return datetime.strptime(s, f).replace(tzinfo=KST)
        except ValueError:
            continue
    return None


def parse_payload(text: str) -> list[dict[str, str]]:
    """Raw items (field → text) from a JSON or XML response. Raises ValueError for an error/unknown body."""
    t = text.lstrip()
    if t.startswith('<'):
        root = ET.fromstring(t)
        err = root.findtext('.//returnAuthMsg') or root.findtext('.//resultMsg')
        rows = root.findall('.//row') or root.findall('.//item')
        if not rows and err and err.upper() not in ('NORMAL SERVICE', 'NORMAL_SERVICE', 'OK'):
            raise ValueError(f'API 오류: {err}')
        return [{f: (r.findtext(f) or '').strip() for f in FIELDS} for r in rows]
    data = json.loads(t)
    if not isinstance(data, dict):
        raise ValueError('JSON 응답이 객체가 아닙니다')
    body = data.get('body')
    if body is None:
        hdr = data.get('header') or {}
        msg = hdr.get('resultMsg') or data.get('message') or 'body 없음'
        raise ValueError(f'API 오류: {msg}')
    if isinstance(body, dict):   # some gateways wrap the list
        body = body.get('items') or body.get('item') or []
    if not isinstance(body, list):
        raise ValueError('body가 목록이 아닙니다')
    return [{f: str(i.get(f) or '').strip() for f in FIELDS} for i in body if isinstance(i, dict)]


def normalize(raw: list[dict[str, str]]) -> tuple[list[dict[str, Any]], int]:
    """Items ready for the alerts table, and the number skipped (no text / no time)."""
    out, skipped = [], 0
    for r in raw:
        when = parse_time(r.get('CRT_DT'))
        msg = r.get('MSG_CN') or ''
        if not when or not msg:
            skipped += 1
            continue
        ext = r.get('SN') or hashlib.sha1(f"{r.get('CRT_DT')}|{r.get('RCPTN_RGN_NM')}|{msg}".encode()).hexdigest()[:24]
        out.append({
            'external_id': ext, 'issued_at': when, 'message': msg[:2000],
            'area': (r.get('RCPTN_RGN_NM') or '')[:500], 'level': r.get('EMRG_STEP_NM') or None, 'kind': r.get('DST_SE_NM') or None, 'raw': r,
        })
    return out, skipped


async def fetch(service_key: str, rows: int = 50) -> str:
    s = get_settings()
    params = {'serviceKey': service_key, 'pageNo': '1', 'numOfRows': str(rows), 'returnType': 'json'}
    async with httpx.AsyncClient(timeout=20, headers={'User-Agent': s.user_agent, 'Accept': 'application/json, text/xml;q=0.8'}) as cl:
        r = await cl.get(URL, params=params)
        r.raise_for_status()
        return r.text


def regions_of(area: str) -> list[str]:
    """'서울특별시 강남구,서울특별시 서초구' → ['서울특별시 강남구', '서울특별시 서초구']."""
    return [a.strip() for a in area.replace('/', ',').split(',') if a.strip()]


def matches(area: str, chosen: list[str]) -> bool:
    """Does a message for `area` concern someone who subscribed to any of `chosen`?
    Same region, a sub-region of the chosen one ('서울특별시' ← '서울특별시 강남구'), or a message for the whole
    parent region of the chosen one ('서울특별시 전체' → '서울특별시 강남구')."""
    for a in regions_of(area):
        base = a.replace('전체', '').strip()
        if not base:
            continue
        for w in (x.strip() for x in chosen):
            if w and (base == w or base.startswith(w + ' ') or w.startswith(base + ' ')):
                return True
    return False
