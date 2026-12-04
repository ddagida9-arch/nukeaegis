"""Upstream HTTP: timeouts, retries with exponential backoff + jitter, Retry-After, per-host pacing."""
from __future__ import annotations

import asyncio
import random
import time
from typing import Any

import httpx

from ..config import get_settings

_last_call: dict[str, float] = {}
_host_lock: dict[str, asyncio.Lock] = {}
# minimum spacing between calls to the same host (seconds); respects provider fair-use
MIN_INTERVAL = {'api.open-meteo.com': 1.0, 'air-quality-api.open-meteo.com': 1.0, 'www.gdacs.org': 1.0, 'firms.modaps.eosdis.nasa.gov': 2.0}


class UpstreamError(Exception):
    def __init__(self, msg: str, status: int | None = None):
        super().__init__(msg)
        self.status = status


async def _pace(host: str) -> None:
    lock = _host_lock.setdefault(host, asyncio.Lock())
    async with lock:
        wait = MIN_INTERVAL.get(host, 0.3) - (time.monotonic() - _last_call.get(host, 0))
        if wait > 0:
            await asyncio.sleep(wait)
        _last_call[host] = time.monotonic()


async def get(url: str, *, params: dict[str, Any] | None = None, expect: str = 'json', client: httpx.AsyncClient | None = None) -> Any:
    s = get_settings()
    own = client is None
    cl = client or httpx.AsyncClient(timeout=s.http_timeout_s, headers={'User-Agent': s.user_agent}, follow_redirects=True)
    try:
        last: Exception | None = None
        for attempt in range(s.http_retries + 1):
            await _pace(httpx.URL(url).host)
            try:
                resp = await cl.get(url, params=params)
                if resp.status_code == 429 or resp.status_code >= 500:
                    ra = resp.headers.get('retry-after')
                    delay = float(ra) if ra and ra.isdigit() else min(30, 2 ** attempt + random.random())
                    last = UpstreamError(f'HTTP {resp.status_code}', resp.status_code)
                    if attempt < s.http_retries:
                        await asyncio.sleep(delay)
                        continue
                    raise last
                if resp.status_code >= 400:
                    raise UpstreamError(f'HTTP {resp.status_code}: {resp.text[:200]}', resp.status_code)
                if expect == 'bytes':
                    return resp.content
                if expect == 'json':
                    if not resp.content.strip():
                        return None
                    return resp.json()
                return resp.text
            except (httpx.TimeoutException, httpx.TransportError) as e:
                last = UpstreamError(f'{type(e).__name__}: {e}')
                if attempt < s.http_retries:
                    await asyncio.sleep(min(30, 2 ** attempt + random.random()))
                    continue
                raise last
        raise last or UpstreamError('unknown')
    finally:
        if own:
            await cl.aclose()


async def get_bytes(url: str, *, max_bytes: int, params: dict[str, Any] | None = None) -> bytes:
    """Download a file (official CSV/ZIP) with the same retry policy; refuses bodies larger than max_bytes."""
    data = await get(url, params=params, expect='bytes')
    if len(data) > max_bytes:
        raise UpstreamError(f'file too large ({len(data)} bytes > {max_bytes})')
    return data
