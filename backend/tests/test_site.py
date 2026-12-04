"""Site operation: visitor stats (privacy, bots, reloads), newsletter (validation, consent, duplicates, double opt-in,
unsubscribe, deletion), paid reports (DEMO + Toss with a mocked PG: success, failure, cancel, amount tampering,
duplicate payment, download gating, refund), admin access control and TOTP 2-step login."""
import re
import time

import httpx
import pytest
import respx
from sqlalchemy import text

UA = {'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'}
CONTENT = {'kind': 'carbon', 'title': '대한민국 탄소배출 분석 (2024)', 'subtitle': 'OWID CO₂ 자료', 'generated_at': '2026-11-22 10:00 KST',
           'sections': [{'heading': '요약', 'rows': [['CO₂ (Mt)', '575.9'], ['1인당 (t)', '11.1']], 'notes': ['토지이용 변화 제외']}],
           'sources': ['Our World in Data CO₂ dataset (CC BY 4.0)'], 'caveats': ['연간 통계이며 실시간 값이 아님']}


async def db_scalar(q, **p):
    from app import db
    async with db.engine().begin() as c:
        return (await c.execute(text(q), p)).scalar()


async def test_visit_counts_without_ip_and_skips_bots_and_reloads(client):
    for _ in range(3):
        assert (await client.post('/api/site/visit', json={'path': '/nuclear/', 'returning': False}, headers={**UA, 'cf-ipcountry': 'KR'})).status_code == 204
    await client.post('/api/site/visit', json={'path': '/climate'}, headers={'user-agent': 'Googlebot/2.1', 'x-vercel-ip-country': 'US'})
    await client.post('/api/site/visit', json={'path': '/carbon?x=1', 'returning': True}, headers={**UA, 'x-vercel-ip-country': 'jp'})
    assert await db_scalar("SELECT count(*) FROM site_visits WHERE path = '/nuclear' AND is_dup") == 2   # reloads within 30 min
    assert await db_scalar("SELECT count(*) FROM site_visits WHERE is_bot") == 1
    assert await db_scalar("SELECT country FROM site_visits WHERE path = '/carbon'") == 'JP'
    # no column holds an IP address; visitor is a 16-hex daily hash
    cols = await db_scalar("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_name = 'site_visits'")
    assert 'ip' not in cols.split(',')
    v = await db_scalar('SELECT visitor FROM site_visits LIMIT 1')
    assert re.fullmatch(r'[0-9a-f]{16}', v) and '127.0.0.1' not in v
    assert (await client.post('/api/site/visit', json={'path': 'x' * 300})).status_code == 422
    assert (await client.post('/api/site/event', json={'kind': 'sim_nuclear'}, headers=UA)).status_code == 204
    assert (await client.post('/api/site/event', json={'kind': 'hack'}, headers=UA)).status_code == 422


async def test_newsletter_signup_validation_consent_duplicates_and_lifecycle(client):
    base = {'country': 'KR', 'name': '홍길동', 'email': 'hong@example.com', 'consent_newsletter': True, 'consent_marketing': True}
    assert (await client.post('/api/site/newsletter', json={**base, 'email': 'not-an-email'})).status_code == 422
    assert (await client.post('/api/site/newsletter', json={**base, 'consent_newsletter': False})).status_code == 422
    assert (await client.post('/api/site/newsletter', json={**base, 'consent_marketing': False})).status_code == 422   # 광고성 정보 수신 동의도 필수 (v2)
    r = await client.post('/api/site/newsletter', json=base)
    assert r.status_code == 200 and r.json()['mail_mode'] == 'outbox'
    r2 = await client.post('/api/site/newsletter', json={**base, 'email': 'HONG@example.com'})   # same address, other case
    assert r2.status_code == 200
    assert await db_scalar("SELECT count(*) FROM newsletter_subscribers") == 1
    # stored encrypted, not as plaintext
    assert await db_scalar("SELECT count(*) FROM newsletter_subscribers WHERE email_enc LIKE '%hong%' OR name_enc LIKE '%홍%'") == 0
    body = await db_scalar("SELECT body FROM mail_outbox WHERE kind = 'confirm' ORDER BY id DESC LIMIT 1")
    token = re.search(r'token=([^\s]+)', body).group(1)
    assert await db_scalar("SELECT status FROM newsletter_subscribers") == 'pending'
    r = await client.post('/api/site/newsletter/confirm', json={'token': token})
    assert r.status_code == 200 and r.json()['status'] == 'active'
    assert await db_scalar("SELECT confirmed_at IS NOT NULL AND consent_newsletter_at IS NOT NULL AND consent_marketing_at IS NOT NULL FROM newsletter_subscribers")
    # already active: no new mail, same generic answer
    n = await db_scalar('SELECT count(*) FROM mail_outbox')
    assert (await client.post('/api/site/newsletter', json=base)).status_code == 200
    assert await db_scalar('SELECT count(*) FROM mail_outbox') == n
    assert (await client.post('/api/site/newsletter/confirm', json={'token': 'x' * 40})).status_code == 404
    r = await client.post('/api/site/newsletter/unsubscribe', json={'token': token})
    assert r.json()['status'] == 'unsubscribed'
    # the address is wiped at unsubscribe; only the keyed hash + consent history remain
    assert await db_scalar('SELECT email_enc IS NULL AND name_enc IS NULL FROM newsletter_subscribers')
    # deletion: request → mail → link → row gone; unknown address gets the same answer
    assert (await client.post('/api/site/newsletter/delete-request', json={'email': 'nobody@example.com'})).status_code == 200
    await client.post('/api/site/newsletter/delete-request', json={'email': 'hong@example.com'})
    body = await db_scalar("SELECT body FROM mail_outbox WHERE kind = 'delete_confirm' ORDER BY id DESC LIMIT 1")
    dt = re.search(r'token=([^\s]+)', body).group(1)
    assert (await client.post('/api/site/newsletter/delete', json={'token': dt})).json()['deleted'] is True
    assert await db_scalar('SELECT count(*) FROM newsletter_subscribers') == 0


async def _order(client, content=CONTENT):
    r = await client.post('/api/site/pay/orders', json={'content': content})
    assert r.status_code == 200, r.text
    return r.json()


async def test_demo_payment_success_and_download_gating(client):
    cfg = (await client.get('/api/site/pay/config')).json()
    assert cfg['mode'] == 'demo' and cfg['price'] == 3000 and cfg['client_key'] is None
    o = await _order(client)
    assert o['amount'] == 3000 and o['provider'] == 'demo'
    oid = o['order_id']
    # before payment there is no token → no download
    assert (await client.post(f'/api/site/pay/orders/{oid}/pdf', json={'token': 'x' * 40, 'content': CONTENT})).status_code == 403
    # tampered amount in the redirect → refused, order failed
    o2 = await _order(client, {**CONTENT, 'title': '변조 시험'})
    r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_x', 'orderId': o2['order_id'], 'amount': 100})
    assert r.status_code == 400 and r.json()['detail']['code'] == 'AMOUNT_MISMATCH'
    assert await db_scalar('SELECT status FROM report_orders WHERE order_id = :o', o=o2['order_id']) == 'FAILED'
    # success
    r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_abc123', 'orderId': oid, 'amount': 3000})
    assert r.status_code == 200, r.text
    tok = r.json()['download_token']
    assert r.json()['order']['status'] == 'DONE'
    # reload of the success page: same key → new link, still one payment
    r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_abc123', 'orderId': oid, 'amount': 3000})
    assert r.status_code == 200 and r.json()['already_confirmed']
    tok = r.json()['download_token']
    # another payment for the same order → refused
    assert (await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_other', 'orderId': oid, 'amount': 3000})).status_code == 409
    # buying the same report again → refused (already paid)
    r = await client.post('/api/site/pay/orders', json={'content': CONTENT})
    assert r.status_code == 409 and r.json()['detail']['code'] == 'ALREADY_PAID'
    # download: content must match the paid hash
    bad = {**CONTENT, 'title': '다른 보고서'}
    assert (await client.post(f'/api/site/pay/orders/{oid}/pdf', json={'token': tok, 'content': bad})).status_code == 409
    r = await client.post(f'/api/site/pay/orders/{oid}/pdf', json={'token': tok, 'content': CONTENT})
    assert r.status_code == 200 and r.content[:5] == b'%PDF-' and 'attachment' in r.headers['content-disposition']
    assert (await client.get(f'/api/site/pay/orders/{oid}', params={'token': tok})).json()['remaining'] == 9
    # the report content itself is not stored
    assert await db_scalar("SELECT count(*) FROM report_orders WHERE title = :t AND length(content_sha256) = 64", t=CONTENT['title']) == 1
    cols = await db_scalar("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_name = 'report_orders'")
    assert 'content' not in cols.split(',')


async def test_demo_payment_fail_and_cancel(client):
    o = await _order(client, {**CONTENT, 'title': '취소 시험'})
    r = await client.post('/api/site/pay/fail', json={'orderId': o['order_id'], 'code': 'PAY_PROCESS_CANCELED', 'message': '사용자가 결제를 취소하였습니다'})
    assert r.json()['status'] == 'ABORTED'
    assert (await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_1', 'orderId': o['order_id'], 'amount': 3000})).status_code == 409
    o = await _order(client, {**CONTENT, 'title': '실패 시험'})
    r = await client.post('/api/site/pay/fail', json={'orderId': o['order_id'], 'code': 'REJECT_CARD_COMPANY', 'message': '카드사 거절'})
    assert r.json()['status'] == 'FAILED'
    assert (await client.post('/api/site/pay/confirm', json={'paymentKey': 'x', 'orderId': 'NOPE000000', 'amount': 3000})).status_code == 404


@pytest.fixture
def toss_mode():
    from app.config import get_settings
    st = get_settings()
    st.toss_client_key, st.toss_secret_key = 'test_ck_unit', 'test_sk_unit'
    yield st
    st.toss_client_key = st.toss_secret_key = None


async def test_toss_mode_verifies_with_pg(client, toss_mode, admin_token):
    assert (await client.get('/api/site/pay/config')).json() == {**(await client.get('/api/site/pay/config')).json(), 'mode': 'test', 'client_key': 'test_ck_unit'}
    o = await _order(client, {**CONTENT, 'title': '토스 시험'})
    oid = o['order_id']
    with respx.mock(assert_all_called=False) as m:
        route = m.post('https://api.tosspayments.com/v1/payments/confirm').mock(return_value=httpx.Response(200, json={
            'paymentKey': 'tgen_1', 'orderId': oid, 'status': 'DONE', 'totalAmount': 3000, 'method': '카드',
            'approvedAt': '2026-11-22T10:01:00+09:00', 'receipt': {'url': 'https://dashboard.tosspayments.com/receipt/x'}}))
        assert (await client.post('/api/site/pay/confirm', json={'paymentKey': 'demo_1', 'orderId': oid, 'amount': 3000})).status_code == 400
        r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'tgen_1', 'orderId': oid, 'amount': 3000})
        assert r.status_code == 200, r.text
        req = route.calls.last.request
        assert req.headers['authorization'].startswith('Basic ') and req.headers['idempotency-key']
        assert r.json()['order']['receipt_url'].startswith('https://')
    # PG says a different amount → no grant
    o = await _order(client, {**CONTENT, 'title': '토스 금액 불일치'})
    with respx.mock() as m:
        m.post('https://api.tosspayments.com/v1/payments/confirm').mock(return_value=httpx.Response(200, json={
            'orderId': o['order_id'], 'status': 'DONE', 'totalAmount': 30}))
        r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'tgen_2', 'orderId': o['order_id'], 'amount': 3000})
        assert r.status_code == 402 and r.json()['detail']['code'] == 'VERIFY_FAILED'
    # PG rejects → failed with its code
    o = await _order(client, {**CONTENT, 'title': '토스 거절'})
    with respx.mock() as m:
        m.post('https://api.tosspayments.com/v1/payments/confirm').mock(return_value=httpx.Response(400, json={'code': 'REJECT_CARD_PAYMENT', 'message': '한도초과'}))
        r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'tgen_3', 'orderId': o['order_id'], 'amount': 3000})
        assert r.status_code == 402 and r.json()['detail']['code'] == 'REJECT_CARD_PAYMENT'
    # PG unreachable → order stays READY (no false failure, retry possible)
    o = await _order(client, {**CONTENT, 'title': '토스 장애'})
    with respx.mock() as m:
        m.post('https://api.tosspayments.com/v1/payments/confirm').mock(side_effect=httpx.ConnectError('down'))
        r = await client.post('/api/site/pay/confirm', json={'paymentKey': 'tgen_4', 'orderId': o['order_id'], 'amount': 3000})
        assert r.status_code == 502
    assert await db_scalar('SELECT status FROM report_orders WHERE order_id = :o', o=o['order_id']) == 'READY'
    # refund through Toss revokes the download
    with respx.mock() as m:
        c = m.post('https://api.tosspayments.com/v1/payments/tgen_1/cancel').mock(return_value=httpx.Response(200, json={'status': 'CANCELED'}))
        r = await client.post(f'/api/site/admin/orders/{oid}/cancel', json={'reason': '고객 요청'}, headers={'authorization': f'Bearer {admin_token}'})
        assert r.status_code == 200 and r.json()['status'] == 'CANCELED' and c.called
    assert await db_scalar('SELECT download_token_hash FROM report_orders WHERE order_id = :o', o=oid) is None


async def _clear_limits():
    from app import bus
    for k in await bus.r().keys('kgdi:rl:*'):   # other test modules use up the per-IP login / form limits
        await bus.r().delete(k)


async def test_admin_access_control_and_stats(client, admin_token):
    await _clear_limits()
    assert (await client.get('/api/site/admin/overview')).status_code == 401
    H = {'authorization': f'Bearer {admin_token}'}
    # viewer cannot read site statistics
    await client.post('/api/admin/users', json={'email': 'site-viewer@test.local', 'password': 'Viewer-Pass-2026!', 'role': 'viewer'}, headers=H)
    vt = (await client.post('/api/auth/login', json={'email': 'site-viewer@test.local', 'password': 'Viewer-Pass-2026!'})).json()['token']
    assert (await client.get('/api/site/admin/overview', headers={'authorization': f'Bearer {vt}'})).status_code == 403
    r = await client.get('/api/site/admin/overview', headers=H)
    assert r.status_code == 200
    j = r.json()
    assert j['visitors'] >= 1 and j['pageviews'] >= 2 and any(x['country'] == 'KR' for x in j['countries']) and j['bot_hits'] >= 1
    assert any(x['kind'] == 'sim_nuclear' for x in j['simulations'])
    assert j['payments']['paid'] >= 1
    assert (await client.get('/api/site/admin/orders', headers=H)).json()
    s = (await client.get('/api/site/admin/system', headers=H)).json()
    assert s['payment']['provider'] == 'demo' and s['mail']['mode'] == 'outbox'


async def test_campaign_ad_rules(client, admin_token):
    from app import bus
    for k in await bus.r().keys('kgdi:rl:site:*'):   # per-IP sign-up limit (8/min) was used up by the tests above
        await bus.r().delete(k)
    H = {'authorization': f'Bearer {admin_token}'}
    for i in range(2):   # both consent to advertising at sign-up (required); one withdraws it afterwards
        await client.post('/api/site/newsletter', json={'country': 'KR', 'name': f'구독{i}', 'email': f'sub{i}@example.com', 'consent_newsletter': True, 'consent_marketing': True})
    toks = [re.search(r'token=([^\s]+)', b['body']).group(1) for b in [x for x in (await client.get('/api/site/admin/outbox', headers=H)).json() if x['kind'] == 'confirm'][:2]]
    for t in toks:
        await client.post('/api/site/newsletter/confirm', json={'token': t})
    assert (await client.post('/api/site/newsletter/marketing-withdraw', json={'token': toks[0]})).json()['marketing'] is False
    async def send(subject, ad):   # draft → admin approval (send now)
        d = (await client.post('/api/site/admin/campaigns', json={'subject': subject, 'body': '본문', 'is_ad': ad}, headers=H)).json()
        return (await client.post(f"/api/site/admin/campaigns/{d['id']}/approve", json={'when': 'now'}, headers=H)).json()
    r = await send('11월 소식', False)
    assert r['recipients'] == 2 and r['delivered'] == 2
    r = await send('유료 보고서 할인', True)
    assert r['recipients'] == 1 and r['subject'].startswith('(광고)')
    last = (await client.get('/api/site/admin/outbox', headers=H)).json()[0]
    assert 'unsubscribe?token=' in last['body'] and 'marketing?token=' in last['body']
    subs = (await client.get('/api/site/admin/subscribers', headers=H)).json()['items']
    assert all('•' in s['email'] and '•' in s['name'] for s in subs if s['status'] == 'active')   # masked


async def test_totp_two_step_login(client, admin_token):
    from app.config import get_settings
    from app.site import totp
    H = {'authorization': f'Bearer {admin_token}'}
    assert totp.code_at('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59) == '287082'   # RFC 6238 test vector (SHA-1, T=59)
    await _clear_limits()
    st = get_settings()
    st.admin_require_2fa = True
    try:
        assert (await client.get('/api/site/admin/overview', headers=H)).status_code == 403   # password-only token
        sec = (await client.post('/api/auth/totp/setup', headers=H)).json()['secret']
        assert (await client.post('/api/auth/totp/enable', json={'otp': '000000'}, headers=H)).status_code == 400
        r = await client.post('/api/auth/totp/enable', json={'otp': totp.code_at(sec)}, headers=H)
        assert r.status_code == 200
        mt = r.json()['token']
        assert (await client.get('/api/site/admin/overview', headers={'authorization': f'Bearer {mt}'})).status_code == 200
        login = {'email': 'admin@test.local', 'password': 'Admin-Pass-2026!'}
        assert (await client.post('/api/auth/login', json=login)).json()['detail'] == 'otp required'
        assert (await client.post('/api/auth/login', json={**login, 'otp': '123456'})).status_code == 401
        code = totp.code_at(sec, time.time() + 30)   # next window (enable already used the current one)
        r = await client.post('/api/auth/login', json={**login, 'otp': code})
        assert r.status_code == 200 and r.json()['user']['mfa'] is True
        assert (await client.post('/api/auth/login', json={**login, 'otp': code})).status_code == 401   # one use only
        await client.post('/api/auth/totp/disable', json={'otp': totp.code_at(sec, time.time() - 30)}, headers={'authorization': f'Bearer {mt}'})
    finally:
        st.admin_require_2fa = False
