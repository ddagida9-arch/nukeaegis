"""SAFE72 (통합 메뉴 06 생존배낭 SAFE72) — CMS, images, inquiries and the optional AI consultant.

Public
  GET  /api/safe72/content?kind=            published entries whose publish time has passed (data only)
  GET  /api/safe72/media/{id}               an uploaded image
  POST /api/safe72/inquiry                  {topic, product?, name, contact, message, consent:true} → stored encrypted
  GET  /api/safe72/consult/status           {ai: bool} — whether the operator allowed external AI (ZERO COST MODE off …)
  POST /api/safe72/consult                  {question} → AI answer; 503 when AI is not allowed (the page then says
                                            "규칙 기반 안내" — it never pretends an AI answered)
Staff (operator = edit and submit for review · admin = approve / publish / archive / delete; checked on the server)
  GET    /api/safe72/admin/content?kind=&status=
  PUT    /api/safe72/admin/content/{kind}/{key}         {data, publish_at?}   create / update → draft
  POST   /api/safe72/admin/content/{kind}/{key}/submit  → review
  POST   /api/safe72/admin/content/{kind}/{key}/approve {publish_at?} (admin) → published
  POST   /api/safe72/admin/content/{kind}/{key}/reject  {reason} (admin) → draft
  POST   /api/safe72/admin/content/{kind}/{key}/archive (admin)
  DELETE /api/safe72/admin/content/{kind}/{key}         (admin)
  GET    /api/safe72/admin/history?kind=&key=
  POST   /api/safe72/admin/media                        multipart image (PNG/JPEG/WebP ≤ 2 MB, magic bytes checked)
  GET    /api/safe72/admin/inquiries                    decrypted for staff; PATCH …/{id} {status}; DELETE …/{id} (admin)
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..audit import audit, client_ip
from ..config import get_settings
from ..cost import external_ai_allowed
from ..db import conn
from ..security import User, decrypt_secret, encrypt_secret, require

router = APIRouter(prefix='/api/safe72', tags=['safe72'])
DB = Annotated[AsyncConnection, Depends(conn)]
Staff = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]

KINDS = ('product', 'item', 'article', 'course', 'doc', 'question', 'rule', 'notice', 'faq', 'book', 'program', 'price', 'setting')
KEY_RE = re.compile(r'^[a-z0-9][a-z0-9-]{0,79}$')
CTRL = re.compile(r'[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]')
URL_FIELDS = {'url', 'officialUrl', 'buyUrl', 'image', 'photo', 'heroImage', 'inquiry_url'}
MAX_JSON = 64 * 1024
MAX_IMG = 2 * 1024 * 1024


async def _limit(request: Request, bucket: str, n: int) -> None:
    ok, wait = await bus.allow(f'safe72:{bucket}:{client_ip(request) or "?"}', n)
    if not ok:
        raise HTTPException(429, f'too many requests, retry in {wait}s')


def _ok_url(v: Any) -> bool:
    if v in (None, ''):
        return True
    if not isinstance(v, str):
        return False
    return bool(re.match(r'^(https?://[^\s<>"]+|/(?!/)[^\s<>"]*)$', v.strip()))


def _clean(v: Any, depth: int = 0) -> Any:
    """Strings: control characters removed, length-capped. Nested ≤ 6 levels. Only JSON types."""
    if depth > 6:
        raise HTTPException(422, '데이터가 너무 깊게 중첩되어 있습니다.')
    if isinstance(v, str):
        return CTRL.sub('', v)[:20000]
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, (int, float)):
        if v != v or v in (float('inf'), float('-inf')):
            raise HTTPException(422, '숫자 값이 올바르지 않습니다.')
        return v
    if isinstance(v, list):
        return [_clean(x, depth + 1) for x in v[:500]]
    if isinstance(v, dict):
        return {str(k)[:80]: _clean(x, depth + 1) for k, x in list(v.items())[:200]}
    raise HTTPException(422, '지원하지 않는 값 형식입니다.')


def validate(kind: str, key: str, data: dict[str, Any]) -> dict[str, Any]:
    if kind not in KINDS:
        raise HTTPException(404, 'unknown kind')
    if not KEY_RE.match(key):
        raise HTTPException(422, '키는 영문 소문자·숫자·하이픈(최대 80자)만 쓸 수 있습니다.')
    d = _clean(data)
    if len(json.dumps(d, ensure_ascii=False)) > MAX_JSON:
        raise HTTPException(413, '콘텐츠가 너무 큽니다 (최대 64 KB).')
    for f in URL_FIELDS:
        if f in d and not _ok_url(d[f]):
            raise HTTPException(422, f'{f}: http(s) 주소 또는 사이트 내부 경로만 허용됩니다.')
    d['id'] = key if kind != 'article' else d.get('id', key)
    if kind == 'article':
        d['slug'] = key
        if not str(d.get('title', '')).strip():
            raise HTTPException(422, '기사 제목이 필요합니다.')
    if kind in ('price', 'product') and 'price' in d and d['price'] is not None:
        if not isinstance(d['price'], (int, float)) or isinstance(d['price'], bool) or d['price'] < 0 or d['price'] > 100_000_000:
            raise HTTPException(422, 'price는 0 이상의 숫자(원)여야 합니다.')
    if kind == 'price' and d.get('price') is None:
        raise HTTPException(422, 'price 값이 필요합니다.')
    if kind == 'product':
        # a product may only be "on sale" with an official seller (no fake availability)
        if d.get('status') == 'on-sale' and not d.get('officialUrl'):
            raise HTTPException(422, '판매 중으로 표시하려면 공식 구매처(officialUrl)가 필요합니다.')
        if d.get('stock') not in (None, 'in', 'out'):
            raise HTTPException(422, 'stock은 in / out / 비움만 쓸 수 있습니다.')
    if kind == 'question':
        # wording only: point weights are fixed so the 100-point model (명령서 §7 table) cannot be broken from the CMS
        if any(k in d for k in ('w', 'area', 'weight')):
            raise HTTPException(422, '문항 배점·분야는 100점 체계 보호를 위해 코드에서만 바꿀 수 있습니다. 문구(text, tip)만 수정하세요.')
    if kind == 'rule' and key == 'carry-defaults':
        for k in ('adult', 'child', 'senior'):
            v = d.get(k)
            if v is not None and (not isinstance(v, (int, float)) or not 0.5 <= v <= 30):
                raise HTTPException(422, f'{k}: 0.5~30 kg')
    return d


async def _history(c: AsyncConnection, row_id: int | None, kind: str, key: str, action: str, status: str | None, data: Any, actor: str | None) -> None:
    await c.execute(text('INSERT INTO safe72_content_history (content_id, kind, key, action, status, data, actor) VALUES (:i, :k, :key, :a, :s, CAST(:d AS jsonb), :u)'),
                    {'i': row_id, 'k': kind, 'key': key, 'a': action, 's': status, 'd': json.dumps(data, ensure_ascii=False) if data is not None else None, 'u': actor})


# ── public ──────────────────────────────────────────────────────────────────────────────────────────────────────
@router.get('/content')
async def public_content(c: DB, kind: str) -> dict[str, Any]:
    if kind not in KINDS:
        raise HTTPException(404, 'unknown kind')
    rows = (await c.execute(text("SELECT key, data, updated_at FROM safe72_content WHERE kind = :k AND status = 'published' "
                                 "AND (publish_at IS NULL OR publish_at <= now()) ORDER BY COALESCE(publish_at, updated_at) DESC LIMIT 500"), {'k': kind})).all()
    return {'kind': kind, 'items': [{'key': r.key, 'data': r.data, 'updated_at': r.updated_at.isoformat()} for r in rows]}


@router.get('/media/{mid}')
async def media(mid: str, c: DB) -> Response:
    if not re.fullmatch(r'[0-9a-f]{24}', mid):
        raise HTTPException(404)
    r = (await c.execute(text('SELECT mime, bytes FROM safe72_media WHERE id = :i'), {'i': mid})).first()
    if not r:
        raise HTTPException(404)
    return Response(bytes(r.bytes), media_type=r.mime, headers={'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
                                                                'Content-Security-Policy': "default-src 'none'"})


class Inquiry(BaseModel):
    topic: Literal['product', 'corporate', 'education', 'consulting', 'shelter-design', 'other']
    product: str | None = Field(default=None, max_length=40)
    name: str = Field(min_length=1, max_length=60)
    contact: str = Field(min_length=3, max_length=120)
    message: str = Field(min_length=5, max_length=2000)
    consent: bool

    @field_validator('name', 'contact', 'message')
    @classmethod
    def strip_ctrl(cls, v: str) -> str:
        return CTRL.sub('', v).strip()


@router.post('/inquiry', status_code=201)
async def inquiry(body: Inquiry, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'inquiry', 5)
    if not body.consent:
        raise HTTPException(422, '개인정보 수집·이용(문의 답변 목적)에 동의해야 문의를 보낼 수 있습니다.')
    r = (await c.execute(text('INSERT INTO safe72_inquiries (topic, product, name_enc, contact_enc, message, consent_at) VALUES (:t, :p, :n, :ct, :m, now()) RETURNING id'),
                         {'t': body.topic, 'p': body.product, 'n': encrypt_secret(body.name), 'ct': encrypt_secret(body.contact), 'm': body.message})).scalar()
    return {'id': r, 'status': 'received'}


@router.get('/consult/status')
async def consult_status() -> dict[str, Any]:
    return {'ai': external_ai_allowed(), 'mode': 'ai' if external_ai_allowed() else 'rule-based'}


CONSULT_SYSTEM = """당신은 SAFE72 생존 준비 상담 보조자입니다. 규칙:
1. 행정안전부 국민행동요령, Ready.gov, FEMA, CDC, IAEA, 질병관리청 등 공식 재난안전 지침과 일치하는 내용만 답합니다. 모르면 모른다고 말합니다.
2. 실제 긴급 상황으로 보이면 첫 줄에 정부 재난문자·방송 안내와 119·112를 우선하라고 씁니다.
3. 핵·방사능 상황에서는 밖으로 멀리 이동하기보다 가까운 튼튼한 건물 안에서 최소 24시간 머물며 공식 안내를 따르라는 원칙을 지킵니다.
4. 마스크·우의·보호복이 방사선을 막는다고 말하지 않습니다. 의약품(요오드화칼륨 등) 복용은 보건 당국 안내가 있을 때만이라고 씁니다.
5. 무기·공격·표적 관련 질문에는 답하지 않습니다. 특정 상품 구매를 권유하지 않고, 가격을 지어내지 않습니다.
6. 한국어로 8줄 이내, 짧은 문장으로 답합니다. 마지막 줄에 참고한 공식 기관 이름을 씁니다."""


class Ask(BaseModel):
    question: str = Field(min_length=2, max_length=300)


@router.post('/consult')
async def consult(body: Ask, request: Request) -> dict[str, Any]:
    if not external_ai_allowed():
        raise HTTPException(503, 'AI 상담이 연결되어 있지 않습니다 (ZERO COST MODE 또는 AI 미설정). 규칙 기반 안내를 이용하세요.')
    await _limit(request, 'consult', 10)
    s = get_settings()
    payload = {'model': s.anthropic_model, 'max_tokens': 700, 'system': CONSULT_SYSTEM,
               'messages': [{'role': 'user', 'content': CTRL.sub('', body.question)}]}
    try:
        async with httpx.AsyncClient(timeout=40) as cl:
            r = await cl.post('https://api.anthropic.com/v1/messages', json=payload,
                              headers={'x-api-key': s.anthropic_api_key or '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    except httpx.HTTPError:
        raise HTTPException(502, 'AI 제공자에 연결하지 못했습니다.')
    if r.status_code >= 400:
        raise HTTPException(502, f'AI 제공자 오류 (HTTP {r.status_code})')
    out = ''.join(b.get('text', '') for b in r.json().get('content', []) if b.get('type') == 'text').strip()
    if not out:
        raise HTTPException(502, 'AI 답변이 비어 있습니다.')
    return {'answer': out[:4000], 'mode': 'ai', 'model': r.json().get('model', s.anthropic_model)}


# ── staff ───────────────────────────────────────────────────────────────────────────────────────────────────────
class Put(BaseModel):
    data: dict[str, Any]
    publish_at: datetime | None = None


@router.get('/admin/content')
async def admin_list(_: Staff, c: DB, kind: str | None = None, status: str | None = None) -> dict[str, Any]:
    q = 'SELECT id, kind, key, data, status, publish_at, created_by, updated_by, approved_by, created_at, updated_at FROM safe72_content WHERE TRUE'
    p: dict[str, Any] = {}
    if kind:
        q += ' AND kind = :k'; p['k'] = kind
    if status:
        q += ' AND status = :s'; p['s'] = status
    rows = (await c.execute(text(q + ' ORDER BY updated_at DESC LIMIT 1000'), p)).all()
    return {'items': [{**dict(r._mapping), 'publish_at': r.publish_at.isoformat() if r.publish_at else None,
                       'created_at': r.created_at.isoformat(), 'updated_at': r.updated_at.isoformat()} for r in rows]}


async def _row(c: AsyncConnection, kind: str, key: str) -> Any:
    r = (await c.execute(text('SELECT id, status, data FROM safe72_content WHERE kind = :k AND key = :key'), {'k': kind, 'key': key})).first()
    if not r:
        raise HTTPException(404, 'not found')
    return r


@router.put('/admin/content/{kind}/{key}')
async def admin_put(kind: str, key: str, body: Put, user: Staff, c: DB, request: Request) -> dict[str, Any]:
    d = validate(kind, key, body.data)
    who = user.get('email')
    r = (await c.execute(text("INSERT INTO safe72_content (kind, key, data, status, publish_at, created_by, updated_by) VALUES (:k, :key, CAST(:d AS jsonb), 'draft', :pa, :u, :u) "
                              "ON CONFLICT (kind, key) DO UPDATE SET data = EXCLUDED.data, status = 'draft', publish_at = EXCLUDED.publish_at, updated_by = EXCLUDED.updated_by, "
                              "approved_by = NULL, updated_at = now() RETURNING id, (xmax = 0) AS created"),
                         {'k': kind, 'key': key, 'd': json.dumps(d, ensure_ascii=False), 'pa': body.publish_at, 'u': who})).first()
    action = 'create' if r.created else 'update'
    await _history(c, r.id, kind, key, action, 'draft', d, who)
    await audit(c, f'safe72.content.{action}', user=user, target=f'{kind}/{key}', request=request)
    return {'id': r.id, 'kind': kind, 'key': key, 'status': 'draft', 'note': '수정된 콘텐츠는 관리자가 승인해야 공개됩니다.'}


async def _set_status(c: AsyncConnection, user: User, request: Request, kind: str, key: str, to: str, action: str, allowed_from: tuple[str, ...],
                      publish_at: datetime | None = None, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    r = await _row(c, kind, key)
    if r.status not in allowed_from:
        raise HTTPException(409, f'{r.status} 상태에서는 {action}할 수 없습니다.')
    who = user.get('email')
    sets = 'status = :s, updated_at = now()'
    p: dict[str, Any] = {'s': to, 'i': r.id}
    if action == 'approve':
        sets += ', approved_by = :u' + (', publish_at = :pa' if publish_at else '')
        p['u'] = who
        if publish_at:
            p['pa'] = publish_at
    await c.execute(text(f'UPDATE safe72_content SET {sets} WHERE id = :i'), p)
    await _history(c, r.id, kind, key, action, to, extra, who)
    await audit(c, f'safe72.content.{action}', user=user, target=f'{kind}/{key}', detail=extra, request=request)
    return {'kind': kind, 'key': key, 'status': to}


@router.post('/admin/content/{kind}/{key}/submit')
async def admin_submit(kind: str, key: str, user: Staff, c: DB, request: Request) -> dict[str, Any]:
    return await _set_status(c, user, request, kind, key, 'review', 'submit', ('draft',))


class Approve(BaseModel):
    publish_at: datetime | None = None


@router.post('/admin/content/{kind}/{key}/approve')
async def admin_approve(kind: str, key: str, body: Approve, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    return await _set_status(c, user, request, kind, key, 'published', 'approve', ('review', 'draft', 'archived', 'published'), body.publish_at,
                             {'publish_at': body.publish_at.isoformat() if body.publish_at else None})


class Reject(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


@router.post('/admin/content/{kind}/{key}/reject')
async def admin_reject(kind: str, key: str, body: Reject, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    return await _set_status(c, user, request, kind, key, 'draft', 'reject', ('review',), extra={'reason': body.reason})


@router.post('/admin/content/{kind}/{key}/archive')
async def admin_archive(kind: str, key: str, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    return await _set_status(c, user, request, kind, key, 'archived', 'archive', ('published', 'draft', 'review'))


@router.delete('/admin/content/{kind}/{key}')
async def admin_delete(kind: str, key: str, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = await _row(c, kind, key)
    await c.execute(text('DELETE FROM safe72_content WHERE id = :i'), {'i': r.id})
    await _history(c, r.id, kind, key, 'delete', None, r.data, user.get('email'))
    await audit(c, 'safe72.content.delete', user=user, target=f'{kind}/{key}', request=request)
    return {'deleted': True}


@router.get('/admin/history')
async def admin_history(_: Staff, c: DB, kind: str | None = None, key: str | None = None) -> dict[str, Any]:
    q, p = 'SELECT id, kind, key, action, status, actor, at FROM safe72_content_history WHERE TRUE', {}
    if kind:
        q += ' AND kind = :k'; p['k'] = kind
    if key:
        q += ' AND key = :key'; p['key'] = key
    rows = (await c.execute(text(q + ' ORDER BY at DESC LIMIT 300'), p)).all()
    return {'items': [{**dict(r._mapping), 'at': r.at.isoformat()} for r in rows]}


SIGS = ((b'\x89PNG\r\n\x1a\n', 'image/png'), (b'\xff\xd8\xff', 'image/jpeg'))


def sniff(b: bytes) -> str | None:
    for sig, mime in SIGS:
        if b.startswith(sig):
            return mime
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP':
        return 'image/webp'
    return None


@router.post('/admin/media', status_code=201)
async def admin_media(user: Staff, c: DB, request: Request, file: UploadFile = File(...), alt: str = Form('', max_length=200)) -> dict[str, Any]:
    b = await file.read(MAX_IMG + 1)
    if len(b) > MAX_IMG:
        raise HTTPException(413, '이미지는 2 MB 이하만 올릴 수 있습니다.')
    mime = sniff(b)
    if not mime:
        raise HTTPException(415, 'PNG, JPEG, WebP 이미지만 올릴 수 있습니다 (파일 내용 기준 검사).')
    mid = hashlib.sha256(b).hexdigest()[:24]
    await c.execute(text('INSERT INTO safe72_media (id, mime, bytes, size, alt, created_by) VALUES (:i, :m, :b, :s, :a, :u) ON CONFLICT (id) DO NOTHING'),
                    {'i': mid, 'm': mime, 'b': b, 's': len(b), 'a': CTRL.sub('', alt), 'u': user.get('email')})
    await audit(c, 'safe72.media.upload', user=user, target=mid, detail={'mime': mime, 'size': len(b)}, request=request)
    return {'id': mid, 'url': f'/api/monitor/safe72/media/{mid}', 'mime': mime, 'size': len(b)}


@router.get('/admin/inquiries')
async def admin_inquiries(_: Staff, c: DB) -> dict[str, Any]:
    rows = (await c.execute(text('SELECT id, topic, product, name_enc, contact_enc, message, status, created_at FROM safe72_inquiries ORDER BY created_at DESC LIMIT 500'))).all()
    return {'items': [{'id': r.id, 'topic': r.topic, 'product': r.product, 'name': decrypt_secret(r.name_enc), 'contact': decrypt_secret(r.contact_enc),
                       'message': r.message, 'status': r.status, 'created_at': r.created_at.isoformat()} for r in rows]}


class InqStatus(BaseModel):
    status: Literal['new', 'answered', 'closed']


@router.patch('/admin/inquiries/{iid}')
async def admin_inquiry_status(iid: int, body: InqStatus, user: Staff, c: DB, request: Request) -> dict[str, Any]:
    n = (await c.execute(text('UPDATE safe72_inquiries SET status = :s WHERE id = :i'), {'s': body.status, 'i': iid})).rowcount
    if not n:
        raise HTTPException(404)
    await audit(c, 'safe72.inquiry.status', user=user, target=str(iid), detail={'status': body.status}, request=request)
    return {'id': iid, 'status': body.status}


@router.delete('/admin/inquiries/{iid}')
async def admin_inquiry_delete(iid: int, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    n = (await c.execute(text('DELETE FROM safe72_inquiries WHERE id = :i'), {'i': iid})).rowcount
    if not n:
        raise HTTPException(404)
    await audit(c, 'safe72.inquiry.delete', user=user, target=str(iid), request=request)
    return {'deleted': True}
