"""Korea Meteorological Administration adapters — only endpoints and fields confirmed in the official docs.

API허브 (https://apihub.kma.go.kr, key: KMA_APIHUB_KEY → `authKey`)
  • 관측소 정보   typ01/url/stn_inf.php      inf=SFC|AWS, tm, stn, help
      columns: STN_ID LON LAT STN_SP HT HT_PA HT_TA HT_WD HT_RN STN_CD STN_KO STN_EN STN_AD FCT_ID LAW_ID BASIN
  • AWS 정시자료  typ01/url/awsh.php         tm (KST), stn, help
      columns used: TM STN TA WD WS WD_MAX WS_MAX WS1_MAX RN_HR1 RN_DAY HM PA PS (+ others kept raw)
  • 특보현황      typ01/url/wrn_now_data.php fe=f|e, tm, help
      columns: REG_UP REG_UP_KO REG_ID REG_KO TM_FC TM_EF WRN LVL CMD
  • 동네예보      typ02/openApi/VilageFcstInfoService_2.0/{getUltraSrtNcst|getUltraSrtFcst|getVilageFcst}

공공데이터포털 (https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0, key: DATA_GO_KR_KEY → `ServiceKey`)
  • same three operations, same parameters (pageNo, numOfRows, dataType, base_date, base_time, nx, ny)

Not implemented (not confirmed in official docs): instantaneous gust from station data (순간최대풍속),
meaning of warning LVL/CMD codes, warning-zone polygons. They are shown as unavailable / raw codes.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

from ..pipeline.http import UpstreamError, get

KST = timezone(timedelta(hours=9))
APIHUB = 'https://apihub.kma.go.kr/api'
DATAGOKR = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0'
OPS = {'ultra_ncst': 'getUltraSrtNcst', 'ultra_fcst': 'getUltraSrtFcst', 'vilage_fcst': 'getVilageFcst'}
STN_INF_COLS = ['STN_ID', 'LON', 'LAT', 'STN_SP', 'HT', 'HT_PA', 'HT_TA', 'HT_WD', 'HT_RN', 'STN_CD', 'STN_KO', 'STN_EN', 'STN_AD', 'FCT_ID', 'LAW_ID', 'BASIN']
WRN_COLS = ['REG_UP', 'REG_UP_KO', 'REG_ID', 'REG_KO', 'TM_FC', 'TM_EF', 'WRN', 'LVL', 'CMD']

# 특보종류 (API허브 특보 API 'wrn' parameter description)
WRN_NAMES = {'W': '강풍', 'R': '호우', 'C': '한파', 'D': '건조', 'O': '폭풍해일', 'N': '지진해일', 'V': '풍랑', 'T': '태풍',
             'S': '대설', 'Y': '황사', 'H': '폭염', 'F': '안개', 'K': '열대야'}

# category meanings / units (공공데이터포털·기상청 데이터 안내: 단기예보 요소, 초단기 요소)
CATEGORY = {
    'T1H': ('기온', '℃'), 'TMP': ('1시간 기온', '℃'), 'TMN': ('일 최저기온', '℃'), 'TMX': ('일 최고기온', '℃'),
    'RN1': ('1시간 강수량', 'mm'), 'PCP': ('1시간 강수량', 'mm'), 'SNO': ('1시간 신적설', 'cm'), 'POP': ('강수확률', '%'),
    'REH': ('습도', '%'), 'UUU': ('동서바람성분(동+)', 'm/s'), 'VVV': ('남북바람성분(북+)', 'm/s'), 'VEC': ('풍향', 'deg'),
    'WSD': ('풍속', 'm/s'), 'SKY': ('하늘상태', '코드'), 'PTY': ('강수형태', '코드'), 'WAV': ('파고', 'm'), 'LGT': ('낙뢰', None),
}
SKY_CODES = {'1': '맑음', '3': '구름많음', '4': '흐림'}
PTY_CODES = {'0': '없음', '1': '비', '2': '비/눈', '3': '눈', '4': '소나기', '5': '빗방울', '6': '빗방울/눈날림', '7': '눈날림'}


class KmaError(Exception):
    pass


# ---------------------------------------------------------------- text (typ01) parsing
def _num(v: str | None) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except ValueError:
        return None
    # KMA text products mark missing values with large negative sentinels (e.g. -99.0, -999)
    return None if f <= -90 else f


def parse_typ01(text: str, columns: list[str] | None = None) -> list[dict[str, str]]:
    """Fixed-width / whitespace text with '#' comment lines. Column names come from the header line
    when present (default help=0 prints variable names), otherwise from `columns`."""
    if text is None:
        return []
    lines = text.replace('\r', '').split('\n')
    header: list[str] | None = None
    data: list[list[str]] = []
    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        if s.startswith('#'):
            toks = s.lstrip('#').strip().replace(',', ' ').split()
            if columns is None and len(toks) >= 3 and all(re.fullmatch(r'[A-Z][A-Z0-9_\-]*', t) for t in toks) and ('STN' in toks or 'STN_ID' in toks or 'REG_ID' in toks):
                header = toks
            continue
        data.append([t.strip() for t in (s.split(',') if ',' in s else s.split())])
    cols = header or columns
    if not cols:
        raise KmaError('no column header in KMA response')
    out = []
    for toks in data:
        toks = [t for t in toks if t != '=']
        if len(toks) < len(cols):
            continue
        if len(toks) > len(cols):  # free text with spaces (names/addresses): keep the leading columns intact
            toks = toks[: len(cols) - 1] + [' '.join(toks[len(cols) - 1:])]
        out.append(dict(zip(cols, toks)))
    return out


def kst(s: str) -> datetime | None:
    s = re.sub(r'\D', '', s or '')
    for fmt in ('%Y%m%d%H%M', '%Y%m%d%H'):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=KST).astimezone(timezone.utc)
        except ValueError:
            continue
    return None


def _check_text(text: str) -> str:
    t = (text or '').strip()
    if not t:
        raise KmaError('empty response')
    low = t[:400].lower()
    if t.startswith('<') or 'error' in low[:120] or '인증' in t[:200]:
        raise KmaError(t[:200])
    return t


# ---------------------------------------------------------------- 관측소
def parse_stations(text: str, network: str) -> list[dict[str, Any]]:
    rows = parse_typ01(text, STN_INF_COLS)
    out = []
    for r in rows:
        lat, lon = _num(r.get('LAT')), _num(r.get('LON'))
        if lat is None or lon is None or not (30 <= lat <= 45 and 120 <= lon <= 135):
            continue
        out.append({'network': network, 'stn_id': r['STN_ID'], 'lat': lat, 'lon': lon, 'height_m': _num(r.get('HT')),
                    'name_ko': r.get('STN_KO'), 'name_en': r.get('STN_EN'), 'address': r.get('STN_AD')})
    return out


async def fetch_stations(auth_key: str, network: str = 'AWS') -> list[dict[str, Any]]:
    text = await get(f'{APIHUB}/typ01/url/stn_inf.php', params={'inf': network, 'stn': '', 'help': 0, 'authKey': auth_key}, expect='text')
    return parse_stations(_check_text(text), network)


# ---------------------------------------------------------------- AWS 정시자료
AWS_FIELDS = {'TA': 'ta_c', 'HM': 'hm_pct', 'WD': 'wd_deg', 'WS': 'ws_ms', 'WD_MAX': 'wd_max_deg', 'WS_MAX': 'ws_max_ms',
              'WS1_MAX': 'ws1_max_ms', 'RN_HR1': 'rn_hr1_mm', 'RN_DAY': 'rn_day_mm', 'PA': 'pa_hpa', 'PS': 'ps_hpa'}


def parse_aws_hourly(text: str, fallback_tm: datetime | None = None) -> list[dict[str, Any]]:
    rows = parse_typ01(text)
    out = []
    for r in rows:
        stn = r.get('STN')
        t = kst(r.get('TM', '')) or fallback_tm
        if not stn or t is None:
            continue
        rec: dict[str, Any] = {'stn_id': stn, 'observed_at': t, 'raw': r}
        for k, col in AWS_FIELDS.items():
            rec[col] = _num(r.get(k))
        if rec['wd_deg'] is not None and not 0 <= rec['wd_deg'] <= 360:
            rec['wd_deg'] = None
        out.append(rec)
    return out


def latest_hour_kst(now: datetime | None = None, lag_min: int = 15) -> datetime:
    n = (now or datetime.now(timezone.utc)).astimezone(KST) - timedelta(minutes=lag_min)
    return n.replace(minute=0, second=0, microsecond=0)


async def fetch_aws_hourly(auth_key: str, tm_kst: datetime | None = None) -> list[dict[str, Any]]:
    tm = tm_kst or latest_hour_kst()
    text = await get(f'{APIHUB}/typ01/url/awsh.php', params={'tm': tm.strftime('%Y%m%d%H00'), 'stn': 0, 'help': 0, 'authKey': auth_key}, expect='text')
    return parse_aws_hourly(_check_text(text), tm.astimezone(timezone.utc))


# ---------------------------------------------------------------- 특보현황
def parse_warnings(text: str) -> list[dict[str, Any]]:
    rows = parse_typ01(text, WRN_COLS)
    out = []
    for r in rows:
        if not r.get('REG_ID') or not r.get('WRN'):
            continue
        wrn = r['WRN']
        out.append({
            'reg_id': r['REG_ID'], 'reg_ko': r.get('REG_KO'), 'reg_up': r.get('REG_UP'), 'reg_up_ko': r.get('REG_UP_KO'),
            'issued_at': kst(r.get('TM_FC', '')), 'effective_at': kst(r.get('TM_EF', '')),
            'wrn': wrn, 'wrn_name': WRN_NAMES.get(wrn), 'lvl': r.get('LVL'), 'cmd': r.get('CMD'), 'raw': r,
        })
    return out


async def fetch_warnings(auth_key: str) -> list[dict[str, Any]]:
    text = await get(f'{APIHUB}/typ01/url/wrn_now_data.php', params={'fe': 'f', 'tm': '', 'help': 0, 'authKey': auth_key}, expect='text')
    return parse_warnings(_check_text(text))


# ---------------------------------------------------------------- 동네예보 (초단기실황 / 초단기예보 / 단기예보)
VILAGE_BASES = (2, 5, 8, 11, 14, 17, 20, 23)


def base_time(product: str, now: datetime | None = None) -> datetime:
    """Latest issue time that is safely available (KST).
    초단기실황: hourly, available ~40 min after the hour → use the hour once 45 min have passed.
    초단기예보: issued at HH30, available ~HH45 → use the HH30 issue from HH:50 on.
    단기예보: 02, 05, ..., 23 h → use once 15 min have passed."""
    n = (now or datetime.now(timezone.utc)).astimezone(KST)
    if product == 'ultra_ncst':
        t = n - timedelta(minutes=45)
        return t.replace(minute=0, second=0, microsecond=0)
    if product == 'ultra_fcst':
        t = n - timedelta(minutes=20)  # HH:50 → HH:30
        return t.replace(minute=30, second=0, microsecond=0) if t.minute >= 30 else (t - timedelta(hours=1)).replace(minute=30, second=0, microsecond=0)
    if product == 'vilage_fcst':
        t = n - timedelta(minutes=15)
        for h in reversed(VILAGE_BASES):
            if t.hour >= h:
                return t.replace(hour=h, minute=0, second=0, microsecond=0)
        return (t - timedelta(days=1)).replace(hour=23, minute=0, second=0, microsecond=0)
    raise ValueError(product)


def _value(category: str, raw: Any) -> tuple[float | None, str]:
    txt = str(raw).strip()
    try:
        v = float(txt)
    except ValueError:
        m = re.fullmatch(r'([\d.]+)\s*(mm|cm)', txt)
        v = float(m.group(1)) if m else None  # '1.5mm' → 1.5; range texts ('1mm 미만', '30.0~50.0mm') stay text only
    if v is not None and v <= -900:  # missing
        v = None
    return v, txt


def parse_vilage(product: str, body: Any) -> list[dict[str, Any]]:
    if not isinstance(body, dict) or 'response' not in body:
        raise KmaError(f'unexpected response: {str(body)[:200]}')
    hdr = body['response'].get('header', {})
    if str(hdr.get('resultCode')) != '00':
        raise KmaError(f"{hdr.get('resultCode')} {hdr.get('resultMsg')}")
    items = (((body['response'].get('body') or {}).get('items') or {}).get('item')) or []
    out = []
    for it in items:
        base = kst(f"{it.get('baseDate', '')}{it.get('baseTime', '')}")
        if product == 'ultra_ncst':
            valid, raw = base, it.get('obsrValue')
        else:
            valid, raw = kst(f"{it.get('fcstDate', '')}{it.get('fcstTime', '')}"), it.get('fcstValue')
        if base is None or valid is None or raw is None:
            continue
        num, txt = _value(it.get('category', ''), raw)
        out.append({'product': product, 'nx': int(it['nx']), 'ny': int(it['ny']), 'base_at': base, 'valid_at': valid,
                    'category': it.get('category'), 'value_num': num, 'value_text': txt})
    return out


async def fetch_vilage(product: str, nx: int, ny: int, *, apihub_key: str | None = None, datagokr_key: str | None = None,
                       base: datetime | None = None) -> list[dict[str, Any]]:
    b = (base or base_time(product)).astimezone(KST)
    params = {'pageNo': 1, 'numOfRows': 1000, 'dataType': 'JSON', 'base_date': b.strftime('%Y%m%d'), 'base_time': b.strftime('%H%M'), 'nx': nx, 'ny': ny}
    if apihub_key:
        url, params['authKey'] = f'{APIHUB}/typ02/openApi/VilageFcstInfoService_2.0/{OPS[product]}', apihub_key
    elif datagokr_key:
        url, params['ServiceKey'] = f'{DATAGOKR}/{OPS[product]}', datagokr_key
    else:
        raise KmaError('KMA_APIHUB_KEY or DATA_GO_KR_KEY required')
    try:
        body = await get(url, params=params)
    except ValueError as e:  # XML error page instead of JSON (e.g. key not registered)
        raise KmaError(f'non-JSON response: {e}')
    return parse_vilage(product, body)


def describe(category: str, value_text: str) -> dict[str, Any]:
    name, unit = CATEGORY.get(category, (category, None))
    label = None
    if category == 'SKY':
        label = SKY_CODES.get(value_text)
    elif category == 'PTY':
        label = PTY_CODES.get(value_text)
    return {'name': name, 'unit': unit, 'label': label}


__all__ = ['KmaError', 'UpstreamError']
