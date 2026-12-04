"""Newsletter & SNS communication (명령서 15–18): e-mail-only sign-up with consent history and wording version,
marketing withdrawal, web unsubscribe through an e-mailed link, RFC 8058 one-click (GET never unsubscribes),
address wiped after unsubscribe, re-subscribe needs new consent, admin approval checks (sources, AI fact-check),
scheduled sending that honours later unsubscribes, advertising only to marketing consent, SNS URL validation,
click counts and statistics without invented numbers."""
import re
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

UA = {'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140 Safari/537.36'}


@pytest.fixture(scope='module', autouse=True)
async def _cleanup(client):
    yield
    # leave the shared session database as the other site tests expect it (they count rows)
    from app import db
    async with db.engine().begin() as c:
        for t in ('mail_outbox', 'newsletter_consent_events', 'newsletter_campaigns', 'newsletter_subscribers', 'sns_clicks', 'site_settings'):
            await c.execute(text(f'DELETE FROM {t}'))
    await clear()


async def q(sql, **p):
    from app import db
    async with db.engine().begin() as c:
        return (await c.execute(text(sql), p)).scalar()


async def clear():
    from app import bus
    for k in await bus.r().keys('kgdi:rl:*'):
        await bus.r().delete(k)


async def last_mail(kind):
    return await q('SELECT body FROM mail_outbox WHERE kind = :k ORDER BY id DESC LIMIT 1', k=kind)


def tok(body):
    return re.search(r'token=([^\s]+)', body).group(1)


async def sign_up(client, email, marketing=True, source='/dashboards'):
    r = await client.post('/api/site/newsletter', json={'email': email, 'consent_privacy': True, 'consent_marketing': marketing, 'source': source})
    assert r.status_code == 200, r.text
    t = tok(await last_mail('confirm'))
    assert (await client.post('/api/site/newsletter/confirm', json={'token': t})).status_code == 200
    return t


async def test_email_only_signup_consent_history_and_withdrawals(client):
    await clear()
    # e-mail only: no name / country needed; required consent must be ticked
    assert (await client.post('/api/site/newsletter', json={'email': 'a@example.com'})).status_code == 422
    assert (await client.post('/api/site/newsletter', json={'email': 'a@example.com', 'consent_privacy': False})).status_code == 422
    # v2: 광고성 정보 이메일 수신 동의도 필수
    r = await client.post('/api/site/newsletter', json={'email': 'a@example.com', 'consent_privacy': True, 'consent_marketing': False})
    assert r.status_code == 422 and '광고성' in r.json()['detail']
    t = await sign_up(client, 'a@example.com', marketing=True, source='header:/dashboards')
    row = 'FROM newsletter_subscribers WHERE consent_version IS NOT NULL'
    assert await q(f"SELECT country {row}") == 'ZZ' and await q(f'SELECT name_enc IS NULL {row}')
    assert await q(f'SELECT consent_version {row}') == '2026-12-01.v2' and await q(f'SELECT source {row}') == 'header:/dashboards'
    events = await q("SELECT string_agg(event, ',' ORDER BY id) FROM newsletter_consent_events")
    assert events == 'signup,privacy_consent,marketing_consent,confirm'
    assert await q("SELECT count(*) FROM newsletter_consent_events WHERE email_hash LIKE '%@%'") == 0   # hash only
    # bad source strings are dropped, not stored
    await client.post('/api/site/newsletter', json={'email': 'b@example.com', 'consent_privacy': True, 'consent_marketing': True, 'source': '<script>'})
    assert await q("SELECT source FROM newsletter_subscribers WHERE status = 'pending'") is None
    # marketing withdrawal keeps the newsletter
    r = (await client.post('/api/site/newsletter/marketing-withdraw', json={'token': t})).json()
    assert r == {'ok': True, 'marketing': False, 'status': 'active'}
    assert await q("SELECT marketing_withdrawn_at IS NOT NULL AND NOT consent_marketing FROM newsletter_subscribers WHERE status = 'active'")


async def test_web_unsubscribe_request_one_click_and_resubscribe(client):
    await clear()
    t = await sign_up(client, 'c@example.com')
    # unknown and known address get the same answer; only the known one gets a mail
    n = await q("SELECT count(*) FROM mail_outbox WHERE kind = 'unsubscribe_confirm'")
    a = (await client.post('/api/site/newsletter/unsubscribe-request', json={'email': 'nobody@example.com'})).json()
    b = (await client.post('/api/site/newsletter/unsubscribe-request', json={'email': 'C@example.com'})).json()
    assert a['message'] == b['message']
    assert await q("SELECT count(*) FROM mail_outbox WHERE kind = 'unsubscribe_confirm'") == n + 1
    ut = tok(await last_mail('unsubscribe_confirm'))
    # one-click: GET (link scanner) only redirects to the page with the button
    g = await client.get(f'/api/site/newsletter/one-click?token={ut}', follow_redirects=False)
    assert g.status_code == 303 and '/newsletter/unsubscribe?token=' in g.headers['location']
    h = "FROM newsletter_subscribers WHERE source = '/dashboards' AND status"
    assert await q(f"SELECT count(*) {h} = 'active'") >= 1
    # POST without the RFC 8058 body is refused; with it, unsubscribed and the address wiped
    assert (await client.post(f'/api/site/newsletter/one-click?token={ut}', content=b'x')).status_code == 400
    p = await client.post(f'/api/site/newsletter/one-click?token={ut}', content=b'List-Unsubscribe=One-Click',
                          headers={'content-type': 'application/x-www-form-urlencoded'})
    assert p.status_code == 200
    assert await q("SELECT email_enc IS NULL FROM newsletter_subscribers WHERE email_hash = (SELECT email_hash FROM newsletter_consent_events WHERE event = 'unsubscribe' ORDER BY id DESC LIMIT 1)")
    # the old token no longer works; re-subscribing is a fresh consent (pending until confirmed again)
    assert (await client.post('/api/site/newsletter/unsubscribe', json={'token': t})).status_code == 404
    await client.post('/api/site/newsletter', json={'email': 'c@example.com', 'consent_privacy': True, 'consent_marketing': True})
    assert await q("SELECT status FROM newsletter_subscribers WHERE email_enc IS NOT NULL ORDER BY updated_at DESC LIMIT 1") == 'pending'


async def test_admin_approval_schedule_and_send_rules(client, admin_token):
    await clear()
    H = {'authorization': f'Bearer {admin_token}'}
    t_ad = await sign_up(client, 'ad@example.com', marketing=True)
    t_plain = await sign_up(client, 'plain@example.com')
    await client.post('/api/site/newsletter/marketing-withdraw', json={'token': t_plain})   # keeps the newsletter, no ads
    good = {'category': 'nuclear-security', 'kind': 'fact', 'title': 'IAEA 이사회 개막', 'summary': '정기 이사회가 열렸습니다.',
            'source_name': 'IAEA', 'source_url': 'https://www.iaea.org/newscenter/pressreleases', 'event_date': '2026-11-24'}
    # missing source / AI summary not fact-checked → cannot be approved
    d = (await client.post('/api/site/admin/campaigns', json={'subject': '오늘의 브리핑', 'items': [{**good, 'source_url': ''}, {**good, 'ai_summary': True}]}, headers=H)).json()
    assert d['status'] == 'draft' and len(d['problems']) == 2
    r = await client.post(f"/api/site/admin/campaigns/{d['id']}/approve", json={'when': 'now'}, headers=H)
    assert r.status_code == 422 and len(r.json()['detail']['problems']) == 2
    # fix → schedule at the next daily slot (KST); nothing is sent before it is due
    assert (await client.put(f"/api/site/admin/campaigns/{d['id']}", json={'subject': '오늘의 브리핑', 'items': [good, {**good, 'ai_summary': True, 'fact_checked': True}]}, headers=H)).json()['problems'] == []
    r = (await client.post(f"/api/site/admin/campaigns/{d['id']}/approve", json={'when': 'next'}, headers=H)).json()
    assert r['status'] == 'approved' and datetime.fromisoformat(r['scheduled_at']) > datetime.now(timezone.utc)
    assert (await client.put(f"/api/site/admin/campaigns/{d['id']}", json={'subject': '수정 시도', 'items': [good]}, headers=H)).status_code == 409   # approved = locked
    from app import db
    from app.site import newsletter as NL
    async with db.engine().begin() as c:
        assert await NL.run_due(c) == 0
    # someone unsubscribes after scheduling → skipped at send time
    await client.post('/api/site/newsletter/unsubscribe', json={'token': t_plain})
    await q("UPDATE newsletter_campaigns SET scheduled_at = now() - interval '1 minute' WHERE id = :i RETURNING id", i=d['id'])
    async with db.engine().begin() as c:
        assert await NL.run_due(c) == 1
    camp = await q('SELECT row_to_json(x)::text FROM (SELECT status, recipients, delivered FROM newsletter_campaigns WHERE id = :i) x', i=d['id'])
    assert '"status":"sent"' in camp
    active = await q("SELECT count(*) FROM newsletter_subscribers WHERE status = 'active' AND email_enc IS NOT NULL")
    assert f'"recipients":{active}' in camp
    body = await q('SELECT body FROM mail_outbox WHERE campaign_id = :i ORDER BY id DESC LIMIT 1', i=d['id'])
    for s in ['발행일:', '사건 발생일: 2026-11-24', '[핵안보 NUCLEAR SECURITY] [사실]', '출처: IAEA https://www.iaea.org/', 'AI가 작성한 요약',
              '공식 재난경보가 아닙니다', '뉴스레터 구독 해지:', '광고성 정보 수신 철회:', '개인정보처리방침:', '홈페이지:']:
        assert s in body, s
    # advertising → only active marketing consent, (광고) prefix; withdrawing marketing removes the person
    ad = (await client.post('/api/site/admin/campaigns', json={'subject': 'SAFE72 신제품', 'is_ad': True,
                                                               'items': [{**good, 'category': 'aegis-news', 'kind': 'notice', 'source_url': '', 'source_name': '', 'event_date': ''}]}, headers=H)).json()
    n_marketing = await q("SELECT count(*) FROM newsletter_subscribers WHERE status = 'active' AND consent_marketing AND email_enc IS NOT NULL")
    r = (await client.post(f"/api/site/admin/campaigns/{ad['id']}/approve", json={'when': 'now'}, headers=H)).json()
    assert r['subject'].startswith('(광고)') and r['recipients'] == n_marketing
    await client.post('/api/site/newsletter/marketing-withdraw', json={'token': tok(await q("SELECT body FROM mail_outbox WHERE campaign_id = :i ORDER BY id DESC LIMIT 1", i=ad['id']))})
    ad2 = (await client.post('/api/site/admin/campaigns', json={'subject': '두 번째 광고', 'is_ad': True, 'body': '본문'}, headers=H)).json()
    assert (await client.post(f"/api/site/admin/campaigns/{ad2['id']}/approve", json={'when': 'now'}, headers=H)).json()['recipients'] == n_marketing - 1
    # past time cannot be scheduled; sent campaigns cannot be canceled
    d3 = (await client.post('/api/site/admin/campaigns', json={'subject': '예약', 'body': '본문'}, headers=H)).json()
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    assert (await client.post(f"/api/site/admin/campaigns/{d3['id']}/approve", json={'when': past}, headers=H)).status_code == 422
    assert (await client.post(f"/api/site/admin/campaigns/{d3['id']}/cancel", headers=H)).json()['status'] == 'canceled'
    assert (await client.post(f"/api/site/admin/campaigns/{ad['id']}/cancel", headers=H)).status_code == 409


async def test_sns_settings_public_config_clicks_and_stats(client, admin_token):
    await clear()
    H = {'authorization': f'Bearer {admin_token}'}
    # nothing registered → empty URLs (the site shows "준비 중"), never an invented address
    cfg = (await client.get('/api/site/sns')).json()
    assert all(cfg[k]['url'] == '' for k in ('kakao', 'youtube', 'instagram', 'tiktok')) and cfg['newsletter']['enabled']
    bad = {'kakao': {'url': 'https://evil.example.com/kakao', 'enabled': True}}
    assert (await client.put('/api/site/admin/settings', json=bad, headers=H)).status_code == 422
    assert (await client.put('/api/site/admin/settings', json={'youtube': {'url': 'http://www.youtube.com/@x'}}, headers=H)).status_code == 422   # not https
    ok = {'kakao': {'url': 'https://pf.kakao.com/_test', 'enabled': True}, 'youtube': {'url': 'https://www.youtube.com/@test', 'enabled': True},
          'instagram': {'url': 'https://www.instagram.com/test', 'enabled': False}, 'tiktok': {'url': '', 'enabled': True},
          'newsletter_enabled': True, 'send_time': '06:30'}
    r = (await client.put('/api/site/admin/settings', json=ok, headers=H)).json()
    assert r['kakao']['url'] == 'https://pf.kakao.com/_test' and r['instagram']['enabled'] is False and r['send_time'] == '06:30'
    cfg = (await client.get('/api/site/sns')).json()
    assert cfg['youtube']['url'] == 'https://www.youtube.com/@test' and cfg['tiktok']['url'] == ''
    assert (await client.get('/api/site/sns')).headers['cache-control'].startswith('public')
    # newsletter switched off → sign-up refused
    await client.put('/api/site/admin/settings', json={**ok, 'newsletter_enabled': False}, headers=H)
    assert (await client.post('/api/site/newsletter', json={'email': 'z@example.com', 'consent_privacy': True, 'consent_marketing': True})).status_code == 503
    await client.put('/api/site/admin/settings', json=ok, headers=H)
    # clicks: counted without IP; bots ignored; unknown channel refused
    for ch, pl in [('youtube', 'header'), ('youtube', 'footer'), ('kakao', 'menu')]:
        assert (await client.post('/api/site/sns-click', json={'channel': ch, 'place': pl}, headers=UA)).status_code == 204
    await client.post('/api/site/sns-click', json={'channel': 'youtube'}, headers={'user-agent': 'Googlebot/2.1'})
    assert (await client.post('/api/site/sns-click', json={'channel': 'facebook'}, headers=UA)).status_code == 422
    cols = await q("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_name = 'sns_clicks'")
    assert 'ip' not in cols.split(',')
    st = (await client.get('/api/site/admin/newsletter/stats', headers=H)).json()
    yt = sum(x['n'] for x in st['sns_clicks'] if x['channel'] == 'youtube')
    assert yt == 2
    s = st['subscribers']
    assert s['total'] >= s['active'] + s['unsubscribed'] and s['verified'] >= s['active'] and s['marketing_withdrawn'] >= 1
    assert st['daily'] and any(x['signups'] for x in st['daily']) and st['send']['recipients'] >= 1
    assert any('반송' in n for n in st['notes'])
    meta = (await client.get('/api/site/admin/newsletter/meta', headers=H)).json()
    assert len(meta['categories']) == 12 and meta['send_time'] == '06:30' and meta['consent_version'] == '2026-12-01.v2'
    # non-admins get nothing
    assert (await client.get('/api/site/admin/settings')).status_code == 401
