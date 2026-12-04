"""Public safety features: official disaster messages (parse / store / region match / push), push subscriptions,
instructor-led training sessions, scheduled reports and the training comparison report."""
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import text

from app import db
from app.alerts import disaster_sms as D
from app.alerts import push
from app.reports import schedule as S

H = lambda t: {'Authorization': f'Bearer {t}'}  # noqa: E731
KST = timezone(timedelta(hours=9))
NOW_KST = datetime.now(KST).replace(microsecond=0)

# Response in the field layout of DSSP-IF-00247 (MSG_CN, RCPTN_RGN_NM, CRT_DT, EMRG_STEP_NM, DST_SE_NM, SN)
SMS_JSON = {'header': {'resultCode': '00', 'resultMsg': 'NORMAL SERVICE'}, 'numOfRows': 3, 'pageNo': 1, 'totalCount': 3, 'body': [
    {'SN': 'T-1001', 'CRT_DT': NOW_KST.strftime('%Y/%m/%d %H:%M:%S'), 'MSG_CN': '[시험] 서울특별시 강남구 시험 메시지입니다.', 'RCPTN_RGN_NM': '서울특별시 강남구',
     'EMRG_STEP_NM': '안전안내', 'DST_SE_NM': '기타'},
    {'SN': 'T-1002', 'CRT_DT': (NOW_KST - timedelta(hours=1)).strftime('%Y/%m/%d %H:%M:%S'), 'MSG_CN': '[시험] 경기도 전체 시험 메시지입니다.', 'RCPTN_RGN_NM': '경기도 전체',
     'EMRG_STEP_NM': '긴급재난', 'DST_SE_NM': '호우'},
    {'SN': 'T-1003', 'CRT_DT': '', 'MSG_CN': '시간 없음', 'RCPTN_RGN_NM': '부산광역시', 'EMRG_STEP_NM': '안전안내', 'DST_SE_NM': '기타'},
]}
SMS_XML = f"""<?xml version="1.0" encoding="UTF-8"?><response><header><resultCode>00</resultCode><resultMsg>NORMAL SERVICE</resultMsg></header>
<body><row><SN>X-1</SN><CRT_DT>{NOW_KST:%Y-%m-%d %H:%M:%S}</CRT_DT><MSG_CN>XML 시험</MSG_CN><RCPTN_RGN_NM>부산광역시 해운대구,부산광역시 수영구</RCPTN_RGN_NM>
<EMRG_STEP_NM>안전안내</EMRG_STEP_NM><DST_SE_NM>지진</DST_SE_NM></row></body></response>"""
SUB = {'endpoint': 'https://push.example.test/send/abc123def456ghi789', 'keys': {'p256dh': 'B' + 'x' * 86, 'auth': 'authsecret123456'}}


def test_parse_normalize_and_region_match():
    items, skipped = D.normalize(D.parse_payload(json.dumps(SMS_JSON, ensure_ascii=False)))
    assert len(items) == 2 and skipped == 1                       # no time → skipped, never invented
    assert items[0]['external_id'] == 'T-1001' and items[0]['issued_at'].utcoffset() == timedelta(hours=9)
    xml, _ = D.normalize(D.parse_payload(SMS_XML))
    assert xml[0]['area'].startswith('부산광역시 해운대구') and xml[0]['kind'] == '지진'
    with pytest.raises(ValueError):
        D.parse_payload(json.dumps({'header': {'resultCode': '30', 'resultMsg': 'SERVICE KEY IS NOT REGISTERED ERROR.'}}))
    assert D.matches('서울특별시 강남구', ['서울특별시'])                 # parent subscription
    assert D.matches('서울특별시 전체', ['서울특별시 강남구'])             # whole-province message
    assert D.matches('부산광역시 해운대구,부산광역시 수영구', ['부산광역시 수영구'])
    assert not D.matches('서울특별시 강남구', ['서울특별시 서초구'])
    assert not D.matches('경기도 전체', ['강원특별자치도'])
    assert not D.matches('서울특별시 강남구', ['서울'])                     # no partial-word match
    for v in ('2026/10/30 12:00:00', '2026-10-30 12:00:00', '20261030120000', '2026-10-30T12:00:00'):
        assert D.parse_time(v) == datetime(2026, 10, 30, 12, tzinfo=KST)
    assert D.parse_time('어제') is None


@pytest.fixture(scope='module')
async def people(client, admin_token):
    out = {'admin': admin_token}
    for role in ('operator', 'viewer'):
        email = f'ps-{role}@test.local'
        await client.post('/api/admin/users', headers=H(admin_token), json={'email': email, 'password': 'Safety-Pass-2026!', 'role': role})
        out[role] = (await client.post('/api/auth/login', json={'email': email, 'password': 'Safety-Pass-2026!'})).json()['token']
    from app import bus
    for k in await bus.r().keys('kgdi:rl:login:*'):    # do not use up the 10-logins-per-minute allowance of later test modules
        await bus.r().delete(k)
    yield out
    async with db.engine().begin() as c:
        await c.execute(text("DELETE FROM alerts WHERE alert_type = 'disaster_sms'"))
        await c.execute(text('DELETE FROM push_subscriptions'))
        await c.execute(text('DELETE FROM generated_reports'))
        await c.execute(text('DELETE FROM report_schedules'))
        await c.execute(text('DELETE FROM training_results'))


async def test_disaster_sms_job_stores_once_and_pushes_matching_regions(client, people, respx_mock, monkeypatch):
    from app.alerts.jobs import job_disaster_sms
    sent = []

    def fake_send(sub, payload, vapid):
        if sub['endpoint'].endswith('-gone'):
            return 'gone', 'HTTP 410'        # push service says the subscription no longer exists
        sent.append((sub['endpoint'], payload))
        return 'sent', None
    monkeypatch.setattr(push, '_send', fake_send)
    other = {**SUB, 'endpoint': SUB['endpoint'] + '-busan'}
    gone = {**SUB, 'endpoint': SUB['endpoint'] + '-gone'}
    for s, regions in ((SUB, ['서울특별시']), (other, ['부산광역시']), (gone, ['서울특별시 강남구'])):
        r = await client.post('/api/alerts/push/subscribe', json={'subscription': s, 'regions': regions})
        assert r.status_code == 200, r.text
    route = respx_mock.get(url__regex=r'https://www\.safetydata\.go\.kr/V2/api/DSSP-IF-00247.*').mock(
        return_value=httpx.Response(200, json=SMS_JSON))
    out = await job_disaster_sms({'rows': 50}, 'test-service-key')
    assert out['messages'] == 2 and out['new'] == 2 and out['pushed'] == 1
    assert 'serviceKey=test-service-key' in str(route.calls[0].request.url)
    # only the Seoul subscriber got the Gangnam message; Gyeonggi message matched nobody; '-gone' was removed
    assert [e for e, _ in sent] == [SUB['endpoint']]
    p = sent[0][1]
    assert p['official'] is True and p['source'] == '행정안전부 긴급재난문자' and p['issued_at'] and '강남구' in p['body']
    async with db.engine().connect() as c:
        assert (await c.execute(text("SELECT count(*) FROM push_subscriptions WHERE endpoint LIKE '%-gone'"))).scalar() == 0
        row = (await c.execute(text("SELECT official, license, url FROM alerts WHERE external_id = 'T-1001'"))).first()
    assert row.official and '행정안전부' in row.license
    sent.clear()
    again = await job_disaster_sms({'rows': 50}, 'test-service-key')
    assert again['new'] == 0 and sent == []                       # stored once, never pushed twice

    r = (await client.get('/api/alerts/disaster', params={'regions': '서울특별시 강남구'})).json()
    assert [i['area'] for i in r['items']] == ['서울특별시 강남구']
    assert r['items'][0]['source'].startswith('행정안전부') and r['items'][0]['issued_at']
    r = (await client.get('/api/alerts/disaster', params={'regions': '경기도 수원시'})).json()
    assert r['items'][0]['area'] == '경기도 전체'
    assert r['source']['configured'] is False and '미연결' in r['note']   # no SAFETYDATA_KEY in this test environment


async def test_push_subscription_api(client, people, monkeypatch):
    k = (await client.get('/api/alerts/push/key')).json()['publicKey']
    assert len(k) == 87 and '=' not in k                             # base64url P-256 uncompressed point
    assert (await client.get('/api/alerts/push/key')).json()['publicKey'] == k   # stable
    bad = await client.post('/api/alerts/push/subscribe', json={'subscription': {**SUB, 'endpoint': 'http://insecure.test/x/1234567890'}, 'regions': ['서울특별시']})
    assert bad.status_code == 422
    assert (await client.post('/api/alerts/push/subscribe', json={'subscription': SUB, 'regions': []})).status_code == 422
    assert (await client.post('/api/alerts/push/subscribe', json={'subscription': SUB, 'regions': ['<script>']})).status_code == 422
    r = await client.post('/api/alerts/push/subscribe', json={'subscription': SUB, 'regions': ['서울특별시', '서울특별시']})
    assert r.json()['regions'] == ['서울특별시'] and '위치' in r.json()['privacy']
    st = (await client.post('/api/alerts/push/status', json={'endpoint': SUB['endpoint']})).json()
    assert st['subscribed'] and st['regions'] == ['서울특별시']
    got = []
    monkeypatch.setattr(push, '_send', lambda sub, payload, vapid: (got.append(payload) or ('sent', None)))
    t = await client.post('/api/alerts/push/test', json={'endpoint': SUB['endpoint']})
    assert t.status_code == 200 and got[0]['official'] is False and '실제 경보가 아닙니다' in got[0]['body']
    assert (await client.post('/api/alerts/push/test', json={'endpoint': SUB['endpoint']})).status_code == 429
    assert (await client.post('/api/alerts/push/unsubscribe', json={'endpoint': SUB['endpoint']})).json()['removed'] is True
    assert (await client.post('/api/alerts/push/status', json={'endpoint': SUB['endpoint']})).json()['subscribed'] is False


async def test_training_session_flow(client, people):
    assert (await client.post('/api/training/sessions', json={'title': '시험 훈련'})).status_code in (401, 403)
    assert (await client.post('/api/training/sessions', json={'title': '시험 훈련'}, headers=H(people['viewer']))).status_code == 403
    s = (await client.post('/api/training/sessions', json={'title': '3학년 2반 민방위 훈련', 'org': '시험학교', 'steps': 4}, headers=H(people['operator']))).json()
    code, key = s['code'], s['instructor_key']
    assert len(code) == 6 and s['join_url'].endswith(code)
    a = (await client.post(f'/api/training/sessions/{code.lower()}/join', json={'name': '학생 가'})).json()
    b = (await client.post(f'/api/training/sessions/{code}/join', json={'name': '학생 나'})).json()
    ans = lambda p, q, ch: client.post(f'/api/training/sessions/{code}/answer', json={'pid': p['pid'], 'token': p['token'], 'qid': q, 'choice': ch})  # noqa: E731
    assert (await ans(a, 'alert-1', 1)).status_code == 409             # not started yet
    assert (await client.post(f'/api/training/sessions/{code}/control', json={'action': 'start'}, headers={'X-Instructor-Key': 'wrong'})).status_code == 403
    assert (await client.post(f'/api/training/sessions/{code}/control', json={'action': 'start'}, headers={'X-Instructor-Key': key})).json()['state'] == 'running'
    assert (await ans(a, 'alert-1', 1)).json()['already'] is False
    assert (await ans(a, 'alert-1', 0)).json()['already'] is True        # first answer counts
    await ans(b, 'alert-1', 2)
    bad = await client.post(f'/api/training/sessions/{code}/answer', json={'pid': a['pid'], 'token': b['token'], 'qid': 'alert-2', 'choice': 0})
    assert bad.status_code == 403
    st = (await client.get(f'/api/training/sessions/{code}/state', params={'pid': a['pid'], 'token': a['token']})).json()
    assert st['step'] == 0 and st['my_answers'] == {'alert-1': 1}
    assert (await client.post(f'/api/training/sessions/{code}/control', json={'action': 'next'}, headers={'X-Instructor-Key': key})).json()['step'] == 1
    dash = (await client.get(f'/api/training/sessions/{code}/dashboard', headers={'X-Instructor-Key': key})).json()
    assert [p['name'] for p in dash['participants']] == ['학생 가', '학생 나'] and dash['participants'][1]['answers'] == {'alert-1': 2}
    summary = {'participants': 2, 'completed': 2, 'avg_score': 50.0, 'step_stats': [{'step': 0, 'title': '경보 수신', 'answered': 2, 'correct_rate': 50.0}]}
    assert (await client.post(f'/api/training/sessions/{code}/finish', json=summary, headers={'X-Instructor-Key': key})).status_code in (401, 403)   # login also required
    fin = await client.post(f'/api/training/sessions/{code}/finish', json=summary, headers={**H(people['operator']), 'X-Instructor-Key': key})
    assert fin.status_code == 200 and fin.json()['saved']
    after = (await client.get(f'/api/training/sessions/{code}/dashboard', headers={'X-Instructor-Key': key})).json()
    assert after['state'] == 'ended' and [p['name'] for p in after['participants']] == ['', '']   # names not kept
    mine = (await client.get(f'/api/training/sessions/{code}/state', params={'pid': b['pid'], 'token': b['token']})).json()
    assert mine['state'] == 'ended' and mine['my_answers'] == {'alert-1': 2}                       # trainee can still see their certificate
    assert (await client.post(f'/api/training/sessions/{code}/join', json={'name': '늦은 학생'})).status_code == 409
    res = (await client.get('/api/training/results', headers=H(people['operator']))).json()
    assert res[0]['title'] == '3학년 2반 민방위 훈련' and res[0]['participants'] == 2 and float(res[0]['avg_score']) == 50.0
    assert (await client.get('/api/training/sessions/ZZZZZZ/state')).status_code == 404


def test_next_run_schedule():
    t = datetime(2026, 10, 30, 9, 30, tzinfo=KST)              # Friday
    assert S.next_run('daily', 8, None, t) == datetime(2026, 10, 31, 8, tzinfo=KST)
    assert S.next_run('daily', 10, None, t) == datetime(2026, 10, 30, 10, tzinfo=KST)
    assert S.next_run('weekly', 8, 0, t) == datetime(2026, 11, 2, 8, tzinfo=KST)      # next Monday
    assert S.next_run('weekly', 10, 4, t) == datetime(2026, 10, 30, 10, tzinfo=KST)   # later today (Friday)
    assert S.next_run('monthly', 8, None, t) == datetime(2026, 11, 1, 8, tzinfo=KST)
    assert S.next_run('monthly', 8, None, datetime(2026, 12, 5, tzinfo=KST)) == datetime(2027, 1, 1, 8, tzinfo=KST)


async def test_scheduled_reports_training_and_scenario(client, people, tmp_path):
    from app.config import get_settings
    st = get_settings()
    old = st.report_store_dir
    st.report_store_dir = str(tmp_path)
    try:
        assert (await client.get('/api/admin/report-schedules', headers=H(people['viewer']))).status_code == 403
        bad = await client.post('/api/admin/report-schedules', headers=H(people['operator']), json={'title': '시나리오', 'kind': 'scenario', 'every': 'daily'})
        assert bad.status_code == 422                               # scenario report needs a scenario
        tr = (await client.post('/api/admin/report-schedules', headers=H(people['operator']), json={
            'title': '주간 훈련 결과 비교', 'kind': 'training', 'every': 'weekly', 'weekday': 0, 'hour_kst': 8, 'formats': ['pdf', 'docx']})).json()
        assert datetime.fromisoformat(tr['next_run_at']).astimezone(KST).weekday() == 0
        async with db.engine().connect() as c:
            sid = (await c.execute(text('SELECT id FROM edu_scenarios ORDER BY id LIMIT 1'))).scalar()
        sc = (await client.post('/api/admin/report-schedules', headers=H(people['operator']), json={
            'title': '일일 시나리오 보고서', 'kind': 'scenario', 'scenario_id': sid, 'every': 'daily', 'formats': ['pdf']})).json()
        r = (await client.post(f"/api/admin/report-schedules/{tr['id']}/run", headers=H(people['operator']))).json()['results']
        assert [x['status'] for x in r] == ['ok', 'ok']
        r = (await client.post(f"/api/admin/report-schedules/{sc['id']}/run", headers=H(people['operator']))).json()['results']
        assert r[0]['status'] == 'ok'
        gen = (await client.get('/api/admin/generated-reports', headers=H(people['operator']))).json()
        assert {(g['kind'], g['format']) for g in gen} >= {('training', 'pdf'), ('training', 'docx'), ('scenario', 'pdf')}
        pdf = next(g for g in gen if g['kind'] == 'training' and g['format'] == 'pdf')
        d = await client.get(f"/api/admin/generated-reports/{pdf['id']}/download", headers=H(people['operator']))
        assert d.status_code == 200 and d.content[:5] == b'%PDF-' and pdf['sha256'] == __import__('hashlib').sha256(d.content).hexdigest()
        import pypdf, io
        txt = ''.join(p.extract_text() for p in pypdf.PdfReader(io.BytesIO(d.content)).pages)
        assert '훈련 결과 비교' in txt and '3학년 2반 민방위 훈련' in txt and '50.0%' in txt
        scn = next(g for g in gen if g['kind'] == 'scenario')
        d2 = await client.get(f"/api/admin/generated-reports/{scn['id']}/download", headers=H(people['operator']))
        txt2 = ''.join(p.extract_text() for p in pypdf.PdfReader(io.BytesIO(d2.content)).pages)
        assert '자동 생성 보고서' in txt2                              # map chapter explains there was no screen capture
        # due schedules are picked up by the worker routine and moved to the next run
        async with db.engine().begin() as c:
            await c.execute(text("UPDATE report_schedules SET next_run_at = now() - interval '1 minute' WHERE id = :i"), {'i': sc['id']})
        assert await S.run_due() == 1
        async with db.engine().connect() as c:
            nxt = (await c.execute(text('SELECT next_run_at FROM report_schedules WHERE id = :i'), {'i': sc['id']})).scalar()
        assert nxt > datetime.now(timezone.utc)
        assert (await client.patch(f"/api/admin/report-schedules/{sc['id']}", json={'enabled': False}, headers=H(people['operator']))).json()['enabled'] is False
        # retention: old files are removed, the row stays and says so
        async with db.engine().begin() as c:
            await c.execute(text("UPDATE generated_reports SET created_at = now() - interval '400 days' WHERE id = :i"), {'i': pdf['id']})
        assert await S.sweep_old() >= 1
        assert (await client.get(f"/api/admin/generated-reports/{pdf['id']}/download", headers=H(people['operator']))).status_code == 410
        assert (await client.delete(f"/api/admin/report-schedules/{tr['id']}", headers=H(people['operator']))).json()['ok']
    finally:
        st.report_store_dir = old
