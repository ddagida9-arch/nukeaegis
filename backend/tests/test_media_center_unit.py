"""AI MEDIA CENTER link (v5.7.0) without a database: the router alone, the login and the DB connection replaced.
Runs anywhere:  pytest --noconftest tests/test_media_center_unit.py
No PostgreSQL needed: the audit call is recorded in memory."""
import os

os.environ.setdefault('SECRET_KEY', 'unit-secret-key-0123456789abcdef')

import httpx  # noqa: E402
import pytest  # noqa: E402
import respx  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from httpx import Response  # noqa: E402

from app import security  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.db import conn  # noqa: E402
from app.routers import media_admin  # noqa: E402
from app.site import newsletter as NL  # noqa: E402

MC = 'http://media.test:8790'
JID = '261201-123000-abc123'
EXPORT = {'category': 'dprk', 'kind': 'fact', 'title': '북한 탄도미사일 발사 — 합참 발표 정리', 'summary': '합동참모본부 발표 기준 요약입니다.',
          'sources': [{'title': '합참 발표', 'url': 'https://www.jcs.mil.kr/x', 'publisher': '합동참모본부'}, {'title': '보도', 'url': 'https://news.example/y', 'publisher': '연합뉴스'}],
          'ai_summary': True, 'event_date': '2026-11-30', 'approved': True, 'note': ''}
AUDIT: list[tuple] = []


def make_app(role: str) -> FastAPI:
    app = FastAPI()
    app.include_router(media_admin.router)

    async def fake_user():
        return security.User(id=1, email='admin@test.local', role=role) if role != 'anonymous' else security.User(role='anonymous')

    async def fake_conn():
        yield None
    app.dependency_overrides[security.current_user] = fake_user
    app.dependency_overrides[conn] = fake_conn
    return app


@pytest.fixture(autouse=True)
def _audit(monkeypatch):
    AUDIT.clear()

    async def rec(c, action, **kw):
        AUDIT.append((action, kw.get('target')))
    monkeypatch.setattr(media_admin, 'audit', rec)


@pytest.fixture
def mc(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, 'media_center_url', MC)
    monkeypatch.setattr(s, 'media_center_token', 'mc-viewer-token-0123456789')
    monkeypatch.setattr(s, 'media_center_public_url', 'https://media.example.org/')


def client(role='admin'):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=make_app(role)), base_url='http://t')


async def test_only_admins():
    for role, code in (('anonymous', 401), ('editor', 403), ('viewer', 403)):
        async with client(role) as c:
            for p in ('/status', '/jobs', f'/export/{JID}'):
                assert (await c.get('/api/site/admin/media' + p)).status_code == code, (role, p)


async def test_not_configured(monkeypatch):
    monkeypatch.setattr(get_settings(), 'media_center_url', None)
    monkeypatch.setattr(get_settings(), 'media_center_token', None)
    async with client() as c:
        d = (await c.get('/api/site/admin/media/status')).json()
        assert d['configured'] is False and d['open_url'] is None and 'MEDIA_CENTER_URL' in d['error']
        assert (await c.get('/api/site/admin/media/jobs')).status_code == 503


async def test_bad_url_is_ignored(monkeypatch):
    monkeypatch.setattr(get_settings(), 'media_center_url', 'file:///etc/passwd')
    monkeypatch.setattr(get_settings(), 'media_center_token', 'x' * 30)
    async with client() as c:
        d = (await c.get('/api/site/admin/media/status')).json()
    assert d['url_set'] is False and d['open_url'] is None


async def test_status_counts_token_stays_on_server(mc):
    with respx.mock(assert_all_called=True) as m:
        m.get(f'{MC}/api/health').mock(return_value=Response(200, json={'ok': True, 'version': '1.0.0'}))
        dash = m.get(f'{MC}/api/dashboard').mock(return_value=Response(200, json={
            'generated_at': '2026-12-01 21:00:00', 'jobs': {'review': 2, 'running': 1, 'queued': 3, 'approved': 4, 'failed': 0, 'today_created': 5,
                                                          'today_completed': 2, 'total': 20, 'total_completed': 15, 'avg_render_sec': 80.5, 'avg_video_sec': 60},
            'cost': {'budget_krw': 0, 'spent_krw': 0}, 'usage_month': [{'provider': 'x'}], 'system': {'disk': 1}}))
        async with client() as c:
            r = await c.get('/api/site/admin/media/status')
    d = r.json()
    assert d['configured'] and d['reachable'] and d['version'] == '1.0.0'
    assert d['jobs']['review'] == 2 and d['jobs']['approved'] == 4 and 'usage_month' not in d and 'system' not in d
    assert d['open_url'] == 'https://media.example.org/admin/'
    assert dash.calls.last.request.headers['authorization'] == 'Bearer mc-viewer-token-0123456789'
    assert 'mc-viewer-token' not in r.text


async def test_unreachable_and_refused_token(mc):
    with respx.mock() as m:
        m.get(f'{MC}/api/health').mock(side_effect=httpx.ConnectError('down'))
        async with client() as c:
            d = (await c.get('/api/site/admin/media/status')).json()
    assert d['reachable'] is False and '연결하지 못했습니다' in d['error'] and d['jobs'] is None
    with respx.mock() as m:
        m.get(f'{MC}/api/health').mock(return_value=Response(200, json={'ok': True, 'version': '1.0.0'}))
        m.get(f'{MC}/api/dashboard').mock(return_value=Response(401, json={'detail': 'x'}))
        async with client() as c:
            d = (await c.get('/api/site/admin/media/status')).json()
    assert d['reachable'] is True and d['jobs'] is None and '토큰' in d['error']


async def test_jobs_list_filters_and_trims(mc):
    with respx.mock() as m:
        route = m.get(f'{MC}/api/jobs').mock(return_value=Response(200, json={'total': 1, 'items': [
            {'id': JID, 'title': '영상', 'category': 'dprk', 'status': 'approved', 'updated_at': 1, 'duration_sec': 60, 'width': 1080, 'height': 1920,
             'approved_by': 'a', 'approved_at': 1, 'created_by': 'secret-name', 'message': 'internal'}]}))
        async with client() as c:
            r = await c.get('/api/site/admin/media/jobs?status=approved,evil&q=북한')
    assert route.calls.last.request.url.params['status'] == 'approved'
    it = r.json()['items'][0]
    assert it['id'] == JID and 'created_by' not in it and 'message' not in it


async def test_export_maps_and_keeps_approval_rules(mc):
    with respx.mock() as m:
        m.get(f'{MC}/api/newsletter/export/{JID}').mock(return_value=Response(200, json=EXPORT))
        async with client() as c:
            r = await c.get(f'/api/site/admin/media/export/{JID}')
    assert r.status_code == 200, r.text
    d = r.json()
    it = d['item']
    assert it['category'] == 'nuclear-security' and it['category'] in NL.CAT_KEYS and it['kind'] in NL.KINDS
    assert it['source_name'] == '합동참모본부' and it['source_url'] == 'https://www.jcs.mil.kr/x' and it['event_date'] == '2026-11-30'
    assert it['ai_summary'] is True and it['fact_checked'] is False
    assert any('출처가 2개' in w for w in d['warnings']) and any('사실 확인' in w for w in d['warnings'])
    assert AUDIT == [('media_center.import', JID)]
    # the imported item goes through the normal newsletter checks: only the AI fact check is missing
    probs = NL.problems([it], '영상 기사 시험')
    assert len(probs) == 1 and 'AI 요약' in probs[0], probs
    assert NL.problems([{**it, 'fact_checked': True}], '영상 기사 시험') == []


async def test_every_category_maps_to_a_newsletter_category():
    mc_cats = ['nuclear_security', 'nuclear_threat', 'dprk', 'defense', 'war', 'world_affairs', 'geopolitics', 'climate', 'natural_disaster',
               'social_disaster', 'disaster_safety', 'cbrn', 'nuclear_shelter', 'bunker', 'civil_shelter', 'survival_system', 'survival_skill',
               'safe72', 'first_aid', 'public_guide', 'education', 'book_promo', 'brand']
    assert set(mc_cats) == set(media_admin.CATEGORY_MAP)
    assert set(media_admin.CATEGORY_MAP.values()) <= NL.CAT_KEYS


async def test_export_refuses_unapproved_and_bad_ids(mc):
    with respx.mock() as m:
        m.get(f'{MC}/api/newsletter/export/{JID}').mock(return_value=Response(200, json={**EXPORT, 'approved': False}))
        async with client() as c:
            assert (await c.get(f'/api/site/admin/media/export/{JID}')).status_code == 409
            for bad in ('..%2F..%2Fapi%2Fusers', '261201-123000-ABC123', 'x'):
                assert (await c.get(f'/api/site/admin/media/export/{bad}')).status_code in (400, 404), bad
    assert AUDIT == []


async def test_brand_category_needs_no_source(mc):
    with respx.mock() as m:
        m.get(f'{MC}/api/newsletter/export/{JID}').mock(return_value=Response(200, json={
            **EXPORT, 'category': 'book_promo', 'kind': 'notice', 'sources': [], 'event_date': None, 'ai_summary': False}))
        async with client() as c:
            d = (await c.get(f'/api/site/admin/media/export/{JID}')).json()
    assert d['item']['category'] == 'aegis-news' and d['item']['kind'] == 'notice'
    assert not any('발생일' in w or '출처가 없습니다' in w for w in d['warnings'])
    assert NL.problems([d['item']], '공지') == []


async def test_empty_summary_warns(mc):
    with respx.mock() as m:
        m.get(f'{MC}/api/newsletter/export/{JID}').mock(return_value=Response(200, json={**EXPORT, 'summary': ''}))
        async with client() as c:
            d = (await c.get(f'/api/site/admin/media/export/{JID}')).json()
    assert any('요약이 비어' in w for w in d['warnings'])
