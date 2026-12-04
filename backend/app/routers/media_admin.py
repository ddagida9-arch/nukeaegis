"""NUKE AEGIS AI MEDIA CENTER link (v5.7.0) — admin only, read-only, server-to-server.

The Media Center (separate program, v1.0.0) runs on an admin PC or a render server. This server calls it with a token
kept in MEDIA_CENTER_TOKEN; browsers never see the token or talk to the Media Center through this server except for the
three read-only calls below. Making, reviewing and approving videos is done in the Media Center's own screen.

  GET /api/site/admin/media/status            configured / reachable / version / job counts / address to open
  GET /api/site/admin/media/jobs?status=&q=   recent jobs (default: approved + published) for "영상에서 가져오기"
  GET /api/site/admin/media/export/{job_id}   one approved job as a newsletter item (this site's 12 categories)
"""
from __future__ import annotations

import re
from typing import Annotated, Any
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn
from ..security import User
from .site_admin import strong_admin

router = APIRouter(prefix='/api/site/admin/media', tags=['media-center'])
Admin = Annotated[User, Depends(strong_admin)]
DB = Annotated[AsyncConnection, Depends(conn)]

JOB_ID = re.compile(r'^\d{6}-\d{6}-[0-9a-f]{6}$')
STATUSES = {'queued', 'scheduled', 'running', 'paused', 'script_review', 'needs_review', 'review', 'approved', 'published', 'failed', 'cancelled'}

# Media Center categories (23) → newsletter categories (12, app/site/newsletter.py)
CATEGORY_MAP: dict[str, str] = {
    'nuclear_security': 'nuclear-security', 'nuclear_threat': 'nuclear-security', 'dprk': 'nuclear-security', 'defense': 'nuclear-security',
    'war': 'war', 'world_affairs': 'geopolitics', 'geopolitics': 'geopolitics', 'climate': 'climate',
    'natural_disaster': 'disaster', 'social_disaster': 'disaster', 'disaster_safety': 'disaster', 'cbrn': 'cbrn',
    'nuclear_shelter': 'shelter', 'bunker': 'shelter', 'civil_shelter': 'shelter',
    'survival_system': 'survival', 'public_guide': 'survival', 'first_aid': 'survival',
    'survival_skill': 'survival-tech', 'safe72': 'survival-tech', 'education': 'research',
    'book_promo': 'aegis-news', 'brand': 'aegis-news',
}


def _base(url: str | None) -> str | None:
    if not url:
        return None
    u = urlparse(url.strip())
    if u.scheme not in ('http', 'https') or not u.netloc or u.username or u.password:
        return None
    return f'{u.scheme}://{u.netloc}{u.path.rstrip("/")}'


def _cfg() -> tuple[str | None, str | None, str | None]:
    s = get_settings()
    base = _base(s.media_center_url)
    public = _base(s.media_center_public_url) or base
    return base, (s.media_center_token or '').strip() or None, (public + '/admin/') if public else None


async def _call(path: str, params: dict[str, Any] | None = None) -> Any:
    base, token, _ = _cfg()
    if not base or not token:
        raise HTTPException(503, 'AI MEDIA CENTER 연결이 설정되지 않았습니다 (서버 환경변수 MEDIA_CENTER_URL · MEDIA_CENTER_TOKEN).')
    try:
        async with httpx.AsyncClient(timeout=get_settings().media_center_timeout, follow_redirects=False) as cli:
            r = await cli.get(base + path, params=params, headers={'Authorization': f'Bearer {token}'})
    except httpx.HTTPError:
        raise HTTPException(502, 'AI MEDIA CENTER에 연결하지 못했습니다. 프로그램이 켜져 있는지, 주소가 맞는지 확인하세요.')
    if r.status_code in (401, 403):
        raise HTTPException(502, 'AI MEDIA CENTER가 토큰을 거부했습니다. MEDIA_CENTER_TOKEN(보기 권한)을 확인하세요.')
    if r.status_code == 404:
        raise HTTPException(404, 'AI MEDIA CENTER에서 찾을 수 없습니다.')
    if r.status_code >= 400:
        raise HTTPException(502, f'AI MEDIA CENTER 오류 ({r.status_code}).')
    try:
        return r.json()
    except ValueError:
        raise HTTPException(502, 'AI MEDIA CENTER 응답을 읽지 못했습니다.')


@router.get('/status')
async def status(user: Admin) -> dict[str, Any]:
    base, token, open_url = _cfg()
    out: dict[str, Any] = {'configured': bool(base and token), 'url_set': bool(base), 'token_set': bool(token), 'open_url': open_url,
                           'reachable': False, 'version': None, 'jobs': None, 'error': None}
    if not base:
        out['error'] = 'MEDIA_CENTER_URL이 비어 있습니다.'
        return out
    try:
        async with httpx.AsyncClient(timeout=get_settings().media_center_timeout, follow_redirects=False) as cli:
            h = (await cli.get(base + '/api/health')).json()
        out['reachable'] = bool(h.get('ok'))
        out['version'] = h.get('version')
    except (httpx.HTTPError, ValueError):
        out['error'] = 'AI MEDIA CENTER에 연결하지 못했습니다. 프로그램이 켜져 있는지, 주소가 맞는지 확인하세요.'
        return out
    if not token:
        out['error'] = 'MEDIA_CENTER_TOKEN이 비어 있어 제작 현황을 불러올 수 없습니다.'
        return out
    try:
        d = await _call('/api/dashboard')
        j = d.get('jobs') or {}
        keys = ('today_created', 'today_completed', 'total', 'total_completed', 'running', 'queued', 'review', 'approved', 'failed', 'avg_render_sec', 'avg_video_sec')
        out['jobs'] = {k: j.get(k) for k in keys}
        out['cost'] = {k: (d.get('cost') or {}).get(k) for k in ('budget_krw', 'spent_krw')}
        out['generated_at'] = d.get('generated_at')
    except HTTPException as e:
        out['error'] = e.detail
    return out


@router.get('/jobs')
async def jobs(user: Admin, status: str = 'approved,published', q: str = '') -> dict[str, Any]:
    sts = [x for x in status.split(',') if x in STATUSES] or ['approved', 'published']
    d = await _call('/api/jobs', {'status': ','.join(sts), 'q': q[:80], 'size': 30})
    keep = ('id', 'title', 'category', 'status', 'updated_at', 'duration_sec', 'width', 'height', 'approved_by', 'approved_at')
    return {'total': d.get('total', 0), 'items': [{k: it.get(k) for k in keep} for it in d.get('items', [])]}


@router.get('/export/{job_id}')
async def export(job_id: str, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    if not JOB_ID.fullmatch(job_id):
        raise HTTPException(400, '작업 번호 형식이 아닙니다.')
    d = await _call(f'/api/newsletter/export/{job_id}')
    if not d.get('approved'):
        raise HTTPException(409, 'AI MEDIA CENTER에서 최종 승인된 영상만 가져올 수 있습니다.')
    srcs = [s for s in (d.get('sources') or []) if isinstance(s, dict)]
    first = next((s for s in srcs if str(s.get('url') or '').startswith('https://')), srcs[0] if srcs else {})
    cat = CATEGORY_MAP.get(d.get('category') or '', 'aegis-news')
    warnings = []
    if not srcs and cat != 'aegis-news':
        warnings.append('출처가 없습니다. 원문 출처를 직접 넣어야 승인할 수 있습니다.')
    if not str(d.get('summary') or '').strip():
        warnings.append('요약이 비어 있습니다 (Media Center에서 SNS 문구를 만들지 않은 영상). 본문 요약을 직접 쓰세요.')
    if len(srcs) > 1:
        warnings.append(f'출처가 {len(srcs)}개입니다. 첫 번째(https) 출처만 넣었습니다. 나머지는 요약에서 확인하세요.')
    if not d.get('event_date') and cat != 'aegis-news':
        warnings.append('사건 발생일이 없습니다. 직접 넣어야 승인할 수 있습니다.')
    if d.get('ai_summary'):
        warnings.append('AI가 쓴 대본입니다. 원문과 대조한 뒤 "사실 확인"을 표시해야 승인할 수 있습니다.')
    item = {
        'category': cat, 'kind': d.get('kind') if d.get('kind') in ('fact', 'notice') else 'fact',
        'title': str(d.get('title') or '')[:200], 'summary': str(d.get('summary') or '')[:2000],
        'source_name': str(first.get('publisher') or first.get('title') or '')[:200], 'source_url': str(first.get('url') or '')[:500],
        'event_date': str(d.get('event_date') or '')[:10], 'ai_summary': bool(d.get('ai_summary')), 'fact_checked': False,
    }
    await audit(c, 'media_center.import', user=user, target=job_id, detail={'category': cat}, request=request)
    return {'job_id': job_id, 'item': item, 'sources': srcs[:10], 'warnings': warnings}
