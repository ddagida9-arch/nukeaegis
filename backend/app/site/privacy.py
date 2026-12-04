"""Privacy helpers: keyed hashes, daily-rotating visitor key, masking, country header, bot detection."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Request

from .. import bus
from ..config import get_settings

KST = timezone(timedelta(hours=9))
EMAIL_RE = re.compile(r'^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?)+$')
BOT_RE = re.compile(r'bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python-|httpx|go-http|java/|okhttp|scrapy|facebookexternalhit|bingpreview|phantom|selenium|puppeteer|playwright', re.I)
COUNTRY_HEADERS = ('cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-country-code', 'x-geoip-country')


def today_kst():  # -> datetime.date (KST calendar day)
    return datetime.now(KST).date()


def valid_email(e: str) -> bool:
    return len(e) <= 254 and bool(EMAIL_RE.match(e))


def email_hash(email: str) -> str:
    key = hashlib.sha256(('kgdi-newsletter:' + get_settings().secret_key).encode()).digest()
    return hmac.new(key, email.strip().lower().encode(), hashlib.sha256).hexdigest()


def mask_email(email: str) -> str:
    local, _, dom = email.partition('@')
    head = local[:2] if len(local) > 2 else local[:1]
    return f'{head}{"•" * max(1, min(6, len(local) - len(head)))}@{dom}'


def mask_name(name: str) -> str:
    return name[:1] + '•' * max(1, len(name) - 1) if name else ''


def new_token() -> tuple[str, str]:
    t = secrets.token_urlsafe(32)
    return t, sha256(t)


def sha256(v: str) -> str:
    return hashlib.sha256(v.encode()).hexdigest()


def country_of(request: Request) -> str:
    """Two-letter country from the hosting proxy (Cloudflare / Vercel / CloudFront / nginx GeoIP2). The app never
    looks the IP up itself; without such a header the visit is counted as ZZ (unknown)."""
    for h in COUNTRY_HEADERS:
        v = (request.headers.get(h) or '').strip().upper()
        if re.fullmatch(r'[A-Z]{2}', v) and v not in ('XX', 'T1', 'ZZ'):
            return v
    return 'ZZ'


def is_bot(ua: str) -> bool:
    return not ua or bool(BOT_RE.search(ua))


async def daily_key(day: object) -> bytes:
    """Random key per KST day, kept only in Redis for 48 h. Once it expires the day's visitor hashes cannot be
    recomputed from an IP address, and no two days share a key, so visitors cannot be followed across days."""
    k = f'kgdi:visitkey:{day}'
    cur = await bus.r().get(k)
    if cur:
        return cur if isinstance(cur, bytes) else str(cur).encode()
    new = secrets.token_hex(32)
    await bus.r().set(k, new, nx=True, ex=48 * 3600)
    cur = await bus.r().get(k)
    return cur if isinstance(cur, bytes) else str(cur).encode()


async def visitor_hash(ip: str, ua: str, day: object) -> str:
    return hmac.new(await daily_key(day), f'{ip}|{ua}'.encode(), hashlib.sha256).hexdigest()[:16]
