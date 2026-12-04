"""Redis: shared cache, per-IP rate limit, worker locks and the event pub/sub channel."""
from __future__ import annotations

import json
import time
from typing import Any

import redis.asyncio as aioredis

from .config import get_settings

CHANNEL = 'kgdi:events'
_r: aioredis.Redis | None = None


def r() -> aioredis.Redis:
    global _r
    if _r is None:
        _r = aioredis.from_url(get_settings().redis_url, decode_responses=True)
    return _r


async def close() -> None:
    global _r
    if _r is not None:
        await _r.aclose()
        _r = None


async def publish(kind: str, payload: dict[str, Any]) -> None:
    await r().publish(CHANNEL, json.dumps({'kind': kind, 'at': time.time(), **payload}, ensure_ascii=False, default=str))


async def cache_get(key: str) -> Any | None:
    v = await r().get('kgdi:cache:' + key)
    return json.loads(v) if v else None


async def cache_set(key: str, value: Any, ttl_s: int) -> None:
    await r().set('kgdi:cache:' + key, json.dumps(value, ensure_ascii=False, default=str), ex=ttl_s)


async def allow(ip: str, per_minute: int) -> tuple[bool, int]:
    """Fixed-window counter per client IP. Returns (allowed, seconds_to_reset)."""
    window = int(time.time() // 60)
    k = f'kgdi:rl:{ip}:{window}'
    pipe = r().pipeline()
    pipe.incr(k)
    pipe.expire(k, 70)
    n, _ = await pipe.execute()
    return n <= per_minute, 60 - int(time.time() % 60)


async def lock(name: str, ttl_s: int) -> bool:
    """Best-effort distributed lock so two workers never run the same source at once."""
    return bool(await r().set('kgdi:lock:' + name, '1', nx=True, ex=ttl_s))


async def unlock(name: str) -> None:
    await r().delete('kgdi:lock:' + name)
