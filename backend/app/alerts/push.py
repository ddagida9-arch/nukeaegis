"""Web Push (RFC 8030/8291, VAPID RFC 8292) for official disaster messages.

The server keeps one VAPID key pair (generated on first use, private key encrypted with SECRET_KEY).
A subscription stores only the browser's push endpoint/keys and the region names the user picked — no account,
no location. Delivery failures 404/410 (subscription gone) delete the subscription.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
from typing import Any

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid01
from pywebpush import WebPushException, webpush
from sqlalchemy import text

from ..config import get_settings
from ..db import engine
from ..security import decrypt_secret, encrypt_secret
from .disaster_sms import matches

log = logging.getLogger('kgdi.push')
SOURCE_LABEL = '행정안전부 긴급재난문자'
_vapid: Vapid01 | None = None
_public: str | None = None


def _b64url(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


async def keys() -> tuple[Vapid01, str]:
    """(signing key, applicationServerKey) — created once and stored."""
    global _vapid, _public
    if _vapid and _public:
        return _vapid, _public
    async with engine().begin() as c:
        row = (await c.execute(text('SELECT public_key, private_key_enc FROM push_keys WHERE id = 1'))).first()
        if row is None:
            v = Vapid01()
            v.generate_keys()
            pem = v.private_pem().decode()
            pub = _b64url(v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
            await c.execute(text('INSERT INTO push_keys (id, public_key, private_key_enc) VALUES (1, :p, :k) ON CONFLICT (id) DO NOTHING'),
                            {'p': pub, 'k': encrypt_secret(pem)})
            row = (await c.execute(text('SELECT public_key, private_key_enc FROM push_keys WHERE id = 1'))).first()
    _vapid = Vapid01.from_pem(decrypt_secret(row.private_key_enc).encode())
    _public = row.public_key
    return _vapid, _public


def _claims() -> dict[str, str]:
    s = get_settings()
    sub = s.vapid_subject or (f'mailto:{s.admin_email}' if s.admin_email else 'mailto:ops@example.com')
    return {'sub': sub}


def _send(sub: dict[str, Any], payload: dict[str, Any], vapid: Vapid01) -> tuple[str, str | None]:
    info = {'endpoint': sub['endpoint'], 'keys': {'p256dh': sub['p256dh'], 'auth': sub['auth']}}
    try:
        webpush(info, json.dumps(payload, ensure_ascii=False), vapid_private_key=vapid, vapid_claims=dict(_claims()), ttl=3600,
                headers={'Urgency': 'high'}, timeout=15)
        return 'sent', None
    except WebPushException as e:
        code = getattr(e.response, 'status_code', None)
        if code in (404, 410):
            return 'gone', f'HTTP {code}'
        return 'error', str(e)[:300]
    except Exception as e:  # noqa: BLE001 — network etc.; recorded, retried on the next new alert
        return 'error', f'{type(e).__name__}: {e}'[:300]


def payload_for(a: Any) -> dict[str, Any]:
    issued = a.issued_at.astimezone().isoformat() if a.issued_at else None
    return {
        'title': f'{SOURCE_LABEL} · {a.level or "재난문자"}',
        'body': (a.body or a.title)[:600],
        'area': a.area or '',
        'issued_at': issued,
        'source': SOURCE_LABEL,
        'official': True,
        'tag': f'alert-{a.id}',
        'url': f'/alerts?id={a.id}',
    }


async def dispatch(alert_ids: list[int]) -> dict[str, int]:
    """Push each new official message to subscriptions whose regions match. Never sends twice (push_log)."""
    out = {'sent': 0, 'gone': 0, 'errors': 0}
    if not alert_ids:
        return out
    vapid, _ = await keys()
    async with engine().connect() as c:
        alerts = (await c.execute(text("SELECT id, title, body, area, level, issued_at FROM alerts WHERE id = ANY(:ids) AND official"), {'ids': alert_ids})).all()
        subs = (await c.execute(text('SELECT id, endpoint, p256dh, auth, regions FROM push_subscriptions'))).all()
        done = {(r.alert_id, r.subscription_id) for r in (await c.execute(text('SELECT alert_id, subscription_id FROM push_log WHERE alert_id = ANY(:ids)'), {'ids': alert_ids})).all()}
    sem = asyncio.Semaphore(8)

    async def one(a: Any, s: Any) -> None:
        async with sem:
            status, detail = await asyncio.to_thread(_send, dict(s._mapping), payload_for(a), vapid)
        async with engine().begin() as c:
            if status == 'gone':
                await c.execute(text('DELETE FROM push_subscriptions WHERE id = :id'), {'id': s.id})
                out['gone'] += 1
                return
            await c.execute(text('INSERT INTO push_log (alert_id, subscription_id, status, detail) VALUES (:a, :s, :st, :d) ON CONFLICT DO NOTHING'),
                            {'a': a.id, 's': s.id, 'st': status, 'd': detail})
            if status == 'sent':
                await c.execute(text('UPDATE push_subscriptions SET last_sent_at = now(), failures = 0 WHERE id = :id'), {'id': s.id})
                out['sent'] += 1
            else:
                await c.execute(text('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = :id'), {'id': s.id})
                out['errors'] += 1

    await asyncio.gather(*(one(a, s) for a in alerts for s in subs if (a.id, s.id) not in done and matches(a.area or '', list(s.regions))))
    if out['sent'] or out['errors']:
        log.info('push %s', out)
    return out


async def send_test(endpoint: str) -> tuple[str, str | None]:
    """A clearly-labelled test notification to one subscription (the user checks that alerts reach the device)."""
    vapid, _ = await keys()
    async with engine().connect() as c:
        s = (await c.execute(text('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = :e'), {'e': endpoint})).first()
    if s is None:
        return 'missing', None
    payload = {'title': 'NUKE AEGIS 시험 알림', 'body': '알림이 정상적으로 도착했습니다. 실제 경보가 아닙니다.', 'source': 'NUKE AEGIS', 'official': False,
               'tag': 'aegis-test', 'url': '/alerts'}
    status, detail = await asyncio.to_thread(_send, dict(s._mapping), payload, vapid)
    if status == 'gone':
        async with engine().begin() as c:
            await c.execute(text('DELETE FROM push_subscriptions WHERE id = :id'), {'id': s.id})
    return status, detail
