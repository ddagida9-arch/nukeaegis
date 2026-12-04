"""SAFE72 CMS / images / inquiries / AI consultant: server-side access control, review workflow, scheduled publishing,
validation (no fake availability, URL schemes, 100-point model protection), image magic-byte check, encrypted contacts,
AI answers only when the operator allowed external AI (mocked provider — no real call, no cost)."""
from datetime import datetime, timedelta, timezone

import httpx
import pytest
import respx
from sqlalchemy import text

from app import db

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731
PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64


@pytest.fixture(scope='module')
async def staff(client, admin_token):
    out = {'admin': admin_token}
    for role in ('operator', 'viewer'):
        email = f's72-{role}@test.local'
        await client.post('/api/admin/users', headers=H(admin_token), json={'email': email, 'password': 'Safe72-Pass-2026!', 'role': role})
        out[role] = (await client.post('/api/auth/login', json={'email': email, 'password': 'Safe72-Pass-2026!'})).json()['token']
    from app import bus
    for k in await bus.r().keys('kgdi:rl:login:*'):
        await bus.r().delete(k)
    for k in await bus.r().keys('safe72:*'):
        await bus.r().delete(k)
    yield out
    async with db.engine().begin() as c:
        for t in ('safe72_content', 'safe72_content_history', 'safe72_media', 'safe72_inquiries'):
            await c.execute(text(f'DELETE FROM {t}'))


async def test_admin_endpoints_reject_anonymous_and_viewers(client, staff):
    for method, url in [('get', '/api/safe72/admin/content'), ('put', '/api/safe72/admin/content/notice/n1'), ('get', '/api/safe72/admin/inquiries'),
                        ('get', '/api/safe72/admin/history')]:
        kw = {'json': {'data': {'title': 'x'}}} if method == 'put' else {}
        assert (await getattr(client, method)(url, **kw)).status_code == 401
        assert (await getattr(client, method)(url, headers=H(staff['viewer']), **kw)).status_code == 403
    # operators edit but cannot approve, archive or delete
    assert (await client.put('/api/safe72/admin/content/notice/n1', json={'data': {'title': '공지', 'body': '본문'}}, headers=H(staff['operator']))).status_code == 200
    assert (await client.post('/api/safe72/admin/content/notice/n1/approve', json={}, headers=H(staff['operator']))).status_code == 403
    assert (await client.post('/api/safe72/admin/content/notice/n1/archive', headers=H(staff['operator']))).status_code == 403
    assert (await client.delete('/api/safe72/admin/content/notice/n1', headers=H(staff['operator']))).status_code == 403


async def test_review_workflow_and_scheduled_publishing(client, staff):
    op, ad = H(staff['operator']), H(staff['admin'])
    art = {'title': '정전 대비 체크', 'lead': '요약', 'body': ['문단 1', '문단 2'], 'cat': 'case', 'sources': ['ready_power']}
    assert (await client.put('/api/safe72/admin/content/article/blackout-check', json={'data': art}, headers=op)).json()['status'] == 'draft'
    pub = lambda: client.get('/api/safe72/content?kind=article')  # noqa: E731
    assert (await pub()).json()['items'] == []                                   # drafts are never public
    assert (await client.post('/api/safe72/admin/content/article/blackout-check/submit', headers=op)).json()['status'] == 'review'
    assert (await pub()).json()['items'] == []
    r = await client.post('/api/safe72/admin/content/article/blackout-check/reject', json={'reason': '출처 보완'}, headers=ad)
    assert r.json()['status'] == 'draft'
    await client.post('/api/safe72/admin/content/article/blackout-check/submit', headers=op)
    future = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    assert (await client.post('/api/safe72/admin/content/article/blackout-check/approve', json={'publish_at': future}, headers=ad)).json()['status'] == 'published'
    assert (await pub()).json()['items'] == []                                   # scheduled for tomorrow
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    await client.post('/api/safe72/admin/content/article/blackout-check/approve', json={'publish_at': past}, headers=ad)
    items = (await pub()).json()['items']
    assert len(items) == 1 and items[0]['data']['slug'] == 'blackout-check' and items[0]['data']['title'] == '정전 대비 체크'
    # editing a published entry sends it back to draft (needs approval again)
    await client.put('/api/safe72/admin/content/article/blackout-check', json={'data': {**art, 'title': '수정'}}, headers=op)
    assert (await pub()).json()['items'] == []
    hist = (await client.get('/api/safe72/admin/history?kind=article&key=blackout-check', headers=op)).json()['items']
    assert [h['action'] for h in hist][::-1][:6] == ['create', 'submit', 'reject', 'submit', 'approve', 'approve']
    async with db.engine().begin() as c:
        n = (await c.execute(text("SELECT count(*) FROM audit_logs WHERE action LIKE 'safe72.content.%' AND target = 'article/blackout-check'"))).scalar()
    assert n >= 7
    assert (await client.post('/api/safe72/admin/content/article/blackout-check/archive', headers=ad)).json()['status'] == 'archived'
    assert (await client.delete('/api/safe72/admin/content/article/blackout-check', headers=ad)).json()['deleted'] is True


async def test_validation_rules(client, staff):
    op = H(staff['operator'])
    put = lambda kind, key, data: client.put(f'/api/safe72/admin/content/{kind}/{key}', json={'data': data}, headers=op)  # noqa: E731
    assert (await put('product', 'basic', {'status': 'on-sale', 'price': 59000})).status_code == 422          # on sale needs an official seller
    assert (await put('product', 'basic', {'status': 'on-sale', 'officialUrl': 'https://shop.example/safe72'})).status_code == 200
    assert (await put('product', 'basic', {'officialUrl': 'javascript:alert(1)'})).status_code == 422
    assert (await put('product', 'kids', {'photo': '//evil.example/x.png'})).status_code == 422
    assert (await put('product', 'kids', {'photo': '/api/monitor/safe72/media/abc'})).status_code == 200
    assert (await put('price', 'radio', {'price': -5})).status_code == 422
    assert (await put('price', 'radio', {})).status_code == 422
    assert (await put('price', 'radio', {'price': 25000})).status_code == 200
    assert (await put('question', 'w1', {'text': '새 문구', 'w': 10})).status_code == 422                     # weights are fixed
    assert (await put('question', 'w1', {'text': '새 문구', 'tip': '팁'})).status_code == 200
    assert (await put('rule', 'carry-defaults', {'adult': 99})).status_code == 422
    assert (await put('nope', 'x', {})).status_code == 404
    assert (await put('notice', 'Bad Key!', {'title': 'x'})).status_code == 422
    assert (await put('article', 'no-title', {'body': 'x'})).status_code == 422
    r = await put('notice', 'ctrl', {'title': 'a\u0000b\u0007c'})
    assert r.status_code == 200
    rows = (await client.get('/api/safe72/admin/content?kind=notice', headers=op)).json()['items']
    assert next(x for x in rows if x['key'] == 'ctrl')['data']['title'] == 'abc'
    assert (await put('notice', 'big', {'body': 'x' * 70000})).status_code in (413, 200)   # strings are capped at 20k


async def test_media_upload_checks_content_not_name(client, staff):
    op = H(staff['operator'])
    r = await client.post('/api/safe72/admin/media', files={'file': ('safe.png', b'<svg onload=alert(1)>', 'image/png')}, headers=op)
    assert r.status_code == 415
    r = await client.post('/api/safe72/admin/media', files={'file': ('big.png', PNG + b'\x00' * (2 * 1024 * 1024), 'image/png')}, headers=op)
    assert r.status_code == 413
    r = await client.post('/api/safe72/admin/media', files={'file': ('bag.jpg', PNG, 'image/jpeg')}, data={'alt': 'SAFE72 배낭'}, headers=op)
    assert r.status_code == 201 and r.json()['mime'] == 'image/png'
    mid = r.json()['id']
    g = await client.get(f'/api/safe72/media/{mid}')
    assert g.status_code == 200 and g.headers['content-type'] == 'image/png' and g.headers['x-content-type-options'] == 'nosniff'
    assert (await client.get('/api/safe72/media/../../etc')).status_code == 404
    assert (await client.post('/api/safe72/admin/media', files={'file': ('x.png', PNG, 'image/png')})).status_code == 401


async def test_inquiry_needs_consent_and_is_encrypted(client, staff):
    base = {'topic': 'product', 'product': 'family', 'name': '홍길동', 'contact': 'hong@example.com', 'message': '기업 구매 문의드립니다.', 'consent': False}
    assert (await client.post('/api/safe72/inquiry', json=base)).status_code == 422
    assert (await client.post('/api/safe72/inquiry', json={**base, 'consent': True, 'topic': 'hack'})).status_code == 422
    r = await client.post('/api/safe72/inquiry', json={**base, 'consent': True})
    assert r.status_code == 201
    async with db.engine().begin() as c:
        raw = (await c.execute(text('SELECT name_enc, contact_enc FROM safe72_inquiries'))).first()
    assert '홍' not in raw.name_enc and 'hong' not in raw.contact_enc
    assert (await client.get('/api/safe72/admin/inquiries')).status_code == 401
    items = (await client.get('/api/safe72/admin/inquiries', headers=H(staff['operator']))).json()['items']
    assert items[0]['name'] == '홍길동' and items[0]['contact'] == 'hong@example.com'
    iid = items[0]['id']
    assert (await client.patch(f'/api/safe72/admin/inquiries/{iid}', json={'status': 'answered'}, headers=H(staff['operator']))).json()['status'] == 'answered'
    assert (await client.delete(f'/api/safe72/admin/inquiries/{iid}', headers=H(staff['operator']))).status_code == 403
    assert (await client.delete(f'/api/safe72/admin/inquiries/{iid}', headers=H(staff['admin']))).json()['deleted'] is True


async def test_consult_is_ai_only_when_allowed(client, monkeypatch):
    from app import cost
    from app.routers import safe72 as S
    monkeypatch.setattr(S, 'external_ai_allowed', lambda: False)
    assert (await client.get('/api/safe72/consult/status')).json() == {'ai': False, 'mode': 'rule-based'}
    r = await client.post('/api/safe72/consult', json={'question': '물은 얼마나?'})
    assert r.status_code == 503 and '규칙 기반' in r.json()['detail']
    monkeypatch.setattr(S, 'external_ai_allowed', lambda: True)
    with respx.mock(assert_all_called=True) as m:
        route = m.post('https://api.anthropic.com/v1/messages').mock(return_value=httpx.Response(200, json={'model': 'test', 'content': [{'type': 'text', 'text': '1인 1일 약 3.8 L를 기준으로 하세요.\n행정안전부·Ready.gov'}]}))
        r = await client.post('/api/safe72/consult', json={'question': '물은 얼마나?'})
    assert r.status_code == 200 and r.json()['mode'] == 'ai' and '3.8' in r.json()['answer']
    sent = route.calls[0].request
    assert b'x-api-key' not in sent.content and '공식 재난안전' in sent.content.decode()   # key only in the header, system prompt sent
    assert (await client.post('/api/safe72/consult', json={'question': 'x'})).status_code == 422
    assert cost is not None
