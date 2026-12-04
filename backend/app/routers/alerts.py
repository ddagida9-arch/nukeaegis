"""Official disaster messages for the public + Web Push subscriptions.

Everything shown or pushed comes from the official source (행정안전부 긴급재난문자, stored with source, license and
issue time). This API never creates an alert. A push subscription stores the browser endpoint and region names only.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..alerts import push
from ..alerts.disaster_sms import matches
from ..db import conn
from ..pipeline.runner import api_key_for
from ..security import User, require

router = APIRouter(prefix='/api/alerts', tags=['alerts'])
Viewer = Annotated[User, Depends(require('viewer'))]
DB = Annotated[AsyncConnection, Depends(conn)]


def _region(v: str) -> str:
    v = ' '.join(v.split())
    if not 2 <= len(v) <= 40 or any(ch in v for ch in '<>"\'%;'):
        raise ValueError('지역 이름이 올바르지 않습니다')
    return v


@router.get('/disaster')
async def disaster(c: DB, _: Viewer, regions: str = Query('', max_length=800), hours: int = Query(72, ge=1, le=720),
                   limit: int = Query(50, ge=1, le=200)) -> dict[str, Any]:
    """Recent official disaster messages, optionally only those that concern the given regions (comma separated)."""
    chosen = [_region(x) for x in regions.split(',') if x.strip()][:20]
    src = (await c.execute(text("SELECT * FROM data_sources WHERE key = 'mois_disaster_sms'"))).first()
    rs = (await c.execute(text("""
        SELECT a.id, a.title, a.body, a.area, a.level, a.issued_at, a.collected_at, a.url, a.license, s.name AS source, s.provider
        FROM alerts a JOIN data_sources s ON s.id = a.source_id
        WHERE a.alert_type = 'disaster_sms' AND a.official AND a.issued_at >= now() - make_interval(hours => :h)
        ORDER BY a.issued_at DESC LIMIT 500"""), {'h': hours})).all()
    items = [dict(r._mapping) for r in rs if not chosen or matches(r.area or '', chosen)][:limit]
    connected = bool(src and api_key_for(src))
    return {
        'items': items,
        'source': {
            'name': src.name if src else '행정안전부 긴급재난문자', 'provider': src.provider if src else '행정안전부',
            'url': src.url if src else None, 'license': src.license if src else None,
            'configured': connected, 'last_success_at': src.last_success_at if src else None, 'last_status': src.last_status if src else None,
            'last_error': (src.last_error if src and src.last_status != 'ok' else None),
        },
        'note': None if connected else '재난문자 API 키(SAFETYDATA_KEY)가 설정되지 않아 수집하지 않습니다. 빈 목록은 "재난문자 없음"이 아니라 "미연결"입니다.',
        'notice': '이 화면과 알림은 공식 재난문자를 그대로 전달합니다. 휴대폰의 재난문자(CBS) 수신 설정을 끄지 마세요.',
    }


@router.get('/push/key')
async def push_key(_: Viewer) -> dict[str, str]:
    _, pub = await push.keys()
    return {'publicKey': pub}


class Keys(BaseModel):
    p256dh: str = Field(min_length=20, max_length=200)
    auth: str = Field(min_length=8, max_length=100)


class Subscription(BaseModel):
    endpoint: str = Field(min_length=20, max_length=1000)
    keys: Keys

    @field_validator('endpoint')
    @classmethod
    def _https(cls, v: str) -> str:
        if not v.startswith('https://'):
            raise ValueError('endpoint must be https')
        return v


class SubscribeIn(BaseModel):
    subscription: Subscription
    regions: list[str] = Field(min_length=1, max_length=20)
    lang: str = Field('ko', pattern=r'^[a-zA-Z-]{2,8}$')

    @field_validator('regions')
    @classmethod
    def _regions(cls, v: list[str]) -> list[str]:
        out = []
        for x in v:
            r = _region(x)
            if r not in out:
                out.append(r)
        return out


@router.post('/push/subscribe')
async def subscribe(b: SubscribeIn, c: DB, _: Viewer) -> dict[str, Any]:
    await c.execute(text("""
            INSERT INTO push_subscriptions (endpoint, p256dh, auth, regions, lang) VALUES (:e, :p, :a, :r, :l)
            ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, regions = EXCLUDED.regions,
              lang = EXCLUDED.lang, updated_at = now(), failures = 0"""),
        {'e': b.subscription.endpoint, 'p': b.subscription.keys.p256dh, 'a': b.subscription.keys.auth, 'r': b.regions, 'l': b.lang})
    return {'ok': True, 'regions': b.regions, 'privacy': '알림 주소(브라우저 푸시 주소)와 고른 지역 이름만 저장합니다. 위치·계정은 저장하지 않습니다.'}


class EndpointIn(BaseModel):
    endpoint: str = Field(min_length=20, max_length=1000)


@router.post('/push/unsubscribe')
async def unsubscribe(b: EndpointIn, c: DB, _: Viewer) -> dict[str, bool]:
    n = (await c.execute(text('DELETE FROM push_subscriptions WHERE endpoint = :e'), {'e': b.endpoint})).rowcount
    return {'ok': True, 'removed': bool(n)}


@router.post('/push/status')
async def push_status(b: EndpointIn, c: DB, _: Viewer) -> dict[str, Any]:
    r = (await c.execute(text('SELECT regions, created_at, last_sent_at FROM push_subscriptions WHERE endpoint = :e'), {'e': b.endpoint})).first()
    return {'subscribed': bool(r), 'regions': list(r.regions) if r else [], 'created_at': r.created_at if r else None, 'last_sent_at': r.last_sent_at if r else None}


@router.post('/push/test')
async def push_test(b: EndpointIn, _: Viewer) -> dict[str, Any]:
    """Send one clearly-labelled test notification to this subscription (at most once a minute)."""
    if not await bus.lock(f'pushtest:{b.endpoint[-64:]}', 60):
        raise HTTPException(429, '시험 알림은 1분에 한 번 보낼 수 있습니다.', headers={'Retry-After': '60'})
    status, detail = await push.send_test(b.endpoint)
    if status == 'missing':
        raise HTTPException(404, '알림 구독을 찾을 수 없습니다. 알림을 다시 켜 주세요.')
    if status == 'gone':
        raise HTTPException(410, '브라우저 알림 구독이 만료되었습니다. 알림을 다시 켜 주세요.')
    if status != 'sent':
        raise HTTPException(502, f'알림 서비스에 보내지 못했습니다: {detail}')
    return {'ok': True, 'sent_at': datetime.now().astimezone().isoformat()}
