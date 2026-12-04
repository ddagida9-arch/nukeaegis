import json
import re

import httpx
import pytest
import respx
from sqlalchemy import text

from app.adapters import firms, gdacs, open_meteo, shelters, usgs
from app.pipeline import risk
from app.pipeline.runner import run_source
from app.pipeline.types import GeoEvent

from .conftest import fx

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731


# ---------------- pure parsing / grading ----------------
def test_risk_grades_and_basis():
    assert risk.earthquake(4.0, None, False)[0] == 1
    assert risk.earthquake(6.8, 'yellow', True)[0] == 4
    lvl, why = risk.earthquake(7.6, None, False)
    assert lvl == 5 and 'USGS M7.6' in why
    assert risk.gdacs('Red', None, 'TC')[0] == 5 and risk.gdacs('Green', None, 'FL')[0] == 2
    assert '정부 공식' in risk.DISCLAIMER_KO


def test_usgs_parse():
    r = usgs.parse(json.loads(fx('usgs.json')))
    assert len(r.events) == 2 and r.rejected == 1
    tw = r.events[0]
    assert tw.external_id == 'us7000abcd' and tw.magnitude == 6.8 and tw.depth_km == 25.0 and tw.tsunami is True
    assert tw.occurred_at.tzinfo is not None and tw.verification == 'verified' and tw.risk_level == 4
    assert r.events[1].verification == 'in_review'  # automatic solution → 검증 중


def test_gdacs_parse():
    r = gdacs.parse(json.loads(fx('gdacs.json')), {'TWN': 'TW', 'JPN': 'JP', 'KOR': 'KR'})
    assert [e.category for e in r.events] == ['earthquake', 'tropical_cyclone']
    tc = r.events[1]
    assert tc.risk_level == 5 and tc.country_iso2 == 'JP' and tc.affected_countries == ['JPN', 'KOR']
    assert tc.occurred_at.isoformat().startswith('2026-10-25T00:00:00+00:00')
    assert r.rejected == 1  # point feature without eventid


def test_open_meteo_parse_multi():
    pts = [(37.5665, 126.978), (35.1796, 129.0756)]
    data = [{'latitude': 37.56, 'longitude': 126.98, 'current': {'time': '2026-10-28T06:00', 'temperature_2m': 14.2, 'wind_speed_10m': 3.1,
             'wind_direction_10m': 270, 'pressure_msl': 1018.2, 'relative_humidity_2m': 55, 'cloud_cover': 20, 'precipitation': 0},
             'hourly': {'time': ['2026-10-28T06:00', '2026-10-28T07:00'], 'temperature_2m': [14.2, 15.0], 'wind_speed_10m': [3.1, 3.5],
                        'wind_direction_10m': [270, 280], 'precipitation': [0, 0.2], 'pressure_msl': [1018, 1017], 'relative_humidity_2m': [55, 50], 'cloud_cover': [20, 30]}},
            {'latitude': 35.18, 'longitude': 129.08, 'current': {'time': '2026-10-28T06:00', 'temperature_2m': 17.0, 'wind_speed_10m': 5.0, 'wind_direction_10m': 360}}]
    r = open_meteo.parse_multi(pts, data, hours=2)
    kinds = [w.kind for w in r.weather]
    assert kinds == ['model_current', 'forecast', 'forecast', 'model_current']
    assert r.weather[0].lat == 37.5665  # requested coordinates kept (stable keys)
    assert r.weather[3].wind_dir_deg == 0  # 360 → 0
    assert open_meteo.hosts('k')[0].startswith('https://customer-api.open-meteo.com')
    assert len(open_meteo.grid(15)) == 10 * 24


def test_firms_parse():
    r = firms.parse(fx('firms.csv').decode(), 'VIIRS_SNPP_NRT', min_frp=5)
    assert len(r.events) == 2  # FRP 1.0 filtered
    assert r.events[0].risk_level == 3 and r.events[0].occurred_at.hour == 4 and r.events[0].occurred_at.minute == 18
    assert firms.parse('Invalid MAP_KEY.', 'VIIRS_SNPP_NRT').notes


def test_shelter_csv_and_api_parse():
    r = shelters.parse_csv(fx('shelters.csv'))
    assert len(r.shelters) == 3 and r.shelters[0].is_underground is True and r.shelters[0].capacity == 6300
    assert r.shelters[2].lat is None and any('좌표' in n for n in r.notes)
    items, total = shelters.parse_api(fx('shelter_api.xml').decode(), {
        'external_id': 'dataSid', 'name': 'civilDefenseNm', 'lat': 'posX', 'lon': 'posY', 'capacity': 'totalPersonnel', 'data_date': 'regDate'}, 'xml')
    row = shelters.to_row(items[0])
    assert total == 1 and row.lat == 35.8242 and row.lon == 127.148 and row.capacity == 1458 and row.data_date == '2026-01-01'


def test_event_requires_timezone():
    from datetime import datetime
    with pytest.raises(Exception):
        GeoEvent(external_id='x', domain='disaster', category='earthquake', title='t', occurred_at=datetime(2026, 1, 1), risk_level=1, risk_basis='b')


# ---------------- end-to-end with PostGIS + Redis ----------------
async def test_health_and_seed(client):
    h = (await client.get('/api/health')).json()
    assert h['db'] and h['redis'] and h['postgis']
    s = (await client.get('/api/geo/search', params={'q': 'Washington'})).json()
    assert any(c['iso2'] == 'US' and c['is_capital'] for c in s['cities'])
    s = (await client.get('/api/geo/search', params={'q': '평양'})).json()
    assert s['cities'][0]['name_en'] == 'Pyongyang'
    s = (await client.get('/api/geo/search', params={'q': '북한'})).json()
    assert s['countries'][0]['iso2'] == 'KP'


async def test_pipeline_usgs_gdacs_dedupe(client, admin_token, respx_mock):
    respx_mock.get(url__regex=r'https://earthquake\.usgs\.gov/earthquakes/feed/v1\.0/summary/4\.5_week\.geojson').mock(return_value=httpx.Response(200, content=fx('usgs.json')))
    respx_mock.get(url__regex=r'https://earthquake\.usgs\.gov/fdsnws/event/1/query.*').mock(return_value=httpx.Response(200, content=fx('usgs_korea.json')))
    g = respx_mock.get(url__regex=r'https://www\.gdacs\.org/gdacsapi/api/events/geteventlist/SEARCH.*')
    g.side_effect = lambda req: httpx.Response(200, content=fx('gdacs.json') if 'alertlevel=Orange' in str(req.url) else b'{"type":"FeatureCollection","features":[]}')
    r1 = await run_source('usgs_eq')
    assert r1['status'] == 'ok' and r1['inserted'] == 3, r1
    r2 = await run_source('gdacs')
    assert r2['status'] == 'ok' and r2['inserted'] == 2 and r2['duplicates_linked'] == 1, r2
    # same data again → no changes (dedupe on source + external_id)
    r3 = await run_source('usgs_eq')
    assert r3['inserted'] == 0 and r3['updated'] == 0
    ev = (await client.get('/api/events', params={'hours': 24 * 3650})).json()
    titles = [e['title'] for e in ev['items']]
    assert 'Earthquake in Taiwan' not in titles  # GDACS duplicate hidden by default
    assert any(e['source'] == 'gdacs' and e['category'] == 'tropical_cyclone' and e['risk_level'] == 5 for e in ev['items'])
    for e in ev['items']:  # provenance on every record
        assert e['source'] and e['collected_at'] and e['occurred_at'] and e['verification'] and e['license'] and e['risk_basis']
    allv = (await client.get('/api/events', params={'hours': 24 * 3650, 'include_duplicates': True})).json()
    dup = next(e for e in allv['items'] if e['title'] == 'Earthquake in Taiwan')
    assert dup['duplicate_of'] is not None
    detail = (await client.get(f"/api/events/{dup['duplicate_of']}")).json()
    assert detail['duplicates'][0]['source'] == 'gdacs'
    kr = (await client.get('/api/events', params={'hours': 24 * 3650, 'bbox': '124,33,132,39'})).json()
    assert [e['external_id'] for e in kr['items']] == ['us7000kr01']
    jp = (await client.get('/api/geo/countries/KR', params={'hours': 24 * 3650})).json()
    assert any(e['category'] == 'tropical_cyclone' for e in jp['events'])  # KOR in affected countries
    st = (await client.get('/api/events/stats', params={'hours': 24 * 3650})).json()
    assert st['by_level'] and any(s['key'] == 'usgs_eq' and s['last_status'] == 'ok' for s in st['sources'])


async def test_upstream_failure_recorded(client, respx_mock):
    respx_mock.get(url__regex=r'https://earthquake\.usgs\.gov/.*').mock(return_value=httpx.Response(503))
    r = await run_source('usgs_eq')
    assert r['status'] == 'error' and '503' in r['error']
    st = (await client.get('/api/events/stats')).json()
    src = next(s for s in st['sources'] if s['key'] == 'usgs_eq')
    assert src['last_status'] == 'error' and src['last_success_at'] is not None  # previous success kept


async def test_key_required_sources_skip_without_key():
    r = await run_source('firms')
    assert r['status'] == 'skipped' and 'key' in r['reason']


async def test_firms_with_admin_key(client, admin_token, respx_mock):
    r = await client.put('/api/admin/sources/firms/api-key', json={'api_key': 'abcdef0123456789'}, headers=H(admin_token))
    assert r.status_code == 200
    src = (await client.get('/api/admin/sources', headers=H(admin_token))).json()
    f = next(s for s in src if s['key'] == 'firms')
    assert f['has_key'] and 'api_key_enc' not in f
    route = respx_mock.get(url__regex=r'https://firms\.modaps\.eosdis\.nasa\.gov/api/area/csv/abcdef0123456789/VIIRS_SNPP_NRT/100,15,150,55/1').mock(
        return_value=httpx.Response(200, text=fx('firms.csv').decode()))
    out = (await client.post('/api/admin/sources/firms/run', headers=H(admin_token))).json()
    assert out['status'] == 'ok' and out['inserted'] == 2 and route.called
    audit = (await client.get('/api/admin/audit', headers=H(admin_token))).json()
    assert {'api_key_set', 'source_run'} <= {a['action'] for a in audit}
    assert 'abcdef0123456789' not in json.dumps(audit)


async def test_weather_grid_and_point(client, respx_mock):
    def om(req):
        q = dict(req.url.params)
        lats, lons = q['latitude'].split(','), q['longitude'].split(',')
        items = [{'latitude': float(a), 'longitude': float(b), 'elevation': 10,
                  'current': {'time': '2026-10-28T06:00', 'temperature_2m': 10.0, 'wind_speed_10m': 4.0, 'wind_direction_10m': 90},
                  'hourly': {'time': ['2026-10-28T06:00'], 'temperature_2m': [10.0], 'wind_speed_10m': [4.0], 'wind_direction_10m': [90]}}
                 for a, b in zip(lats, lons)]
        return httpx.Response(200, json=items if len(items) > 1 else items[0])
    respx_mock.get(url__regex=r'https://api\.open-meteo\.com/v1/forecast.*').mock(side_effect=om)
    respx_mock.get(url__regex=r'https://air-quality-api\.open-meteo\.com/v1/air-quality.*').mock(
        side_effect=lambda req: httpx.Response(200, json=[{'current': {'time': '2026-10-28T06:00', 'pm10': 30, 'pm2_5': 15, 'us_aqi': 55}}] * len(dict(req.url.params)['latitude'].split(','))
        if ',' in dict(req.url.params)['latitude'] else {'current': {'time': '2026-10-28T06:00', 'pm10': 30, 'pm2_5': 15, 'us_aqi': 55}}))
    r = await run_source('open_meteo_grid')
    assert r['status'] == 'ok' and r['weather'] == 240
    r = await run_source('open_meteo_korea')
    assert r['status'] == 'ok'
    async with __import__('app.db', fromlist=['engine']).engine().begin() as c:  # make the test data "fresh"
        await c.execute(text("UPDATE weather_observations SET valid_at = now() WHERE kind = 'model_current'"))
    grid = (await client.get('/api/weather/grid')).json()
    assert grid['count'] == 240 and grid['kind'] == 'model_current'
    kr = (await client.get('/api/weather/korea')).json()
    assert len(kr['items']) == 15 and kr['items'][0]['pm2_5'] == 15
    p = (await client.get('/api/weather/point', params={'lat': 37.5665, 'lon': 126.978})).json()
    assert p['current']['temperature_c'] == 10.0 and p['air']['us_aqi'] == 55 and '관측' in p['current_kind'] and not p['cached']
    p2 = (await client.get('/api/weather/point', params={'lat': 37.5665, 'lon': 126.978})).json()
    assert p2['cached']


async def test_shelters_import_nearby_and_protection(client, admin_token):
    r = await client.post('/api/admin/shelters/import', files={'file': ('shelters.csv', fx('shelters.csv'), 'text/csv')}, headers=H(admin_token))
    assert r.status_code == 200 and r.json()['imported'] == 3, r.text
    near = (await client.get('/api/shelters/nearby', params={'lat': 37.5563, 'lon': 126.9723, 'radius_km': 2})).json()
    assert [s['name'] for s in near['items']][:2] == ['서울역 지하보도', '시청역 지하상가']
    s0 = near['items'][0]
    assert s0['protection_label'].endswith('핵방호 성능 미확인') and s0['is_underground'] is True  # underground ≠ protection
    assert s0['directions']['kakao'].startswith('https://map.kakao.com/link/to/')
    bad = await client.patch(f"/api/shelters/{s0['id']}/protection", json={'protection_class': 'B'}, headers=H(admin_token))
    assert bad.status_code == 422
    ok = await client.patch(f"/api/shelters/{s0['id']}/protection", json={'protection_class': 'B', 'evidence': '행안부 방호성능 검증서 2026-001'}, headers=H(admin_token))
    assert ok.status_code == 200
    near = (await client.get('/api/shelters/nearby', params={'lat': 37.5563, 'lon': 126.9723})).json()
    assert near['items'][0]['protection_label'].startswith('B형')
    # re-import must not wipe verified protection
    await client.post('/api/admin/shelters/import', files={'file': ('shelters.csv', fx('shelters.csv'), 'text/csv')}, headers=H(admin_token))
    near = (await client.get('/api/shelters/nearby', params={'lat': 37.5563, 'lon': 126.9723})).json()
    assert near['items'][0]['protection_class'] == 'B'
    # whole-globe and Korea boxes (planar envelope, no antipodal-edge error)
    world = await client.get('/api/shelters', params={'bbox': '-180,-90,180,90'})
    assert world.status_code == 200 and world.json()['count'] == 2  # the one without coordinates is excluded
    ev = await client.get('/api/events', params={'bbox': '-180,-85,180,85', 'hours': 24 * 3650})
    assert ev.status_code == 200


async def test_rbac_and_auth(client, admin_token):
    assert (await client.get('/api/admin/sources')).status_code == 401
    assert (await client.post('/api/auth/login', json={'email': 'admin@test.local', 'password': 'wrong'})).status_code == 401
    r = await client.post('/api/admin/users', json={'email': 'viewer@test.local', 'password': 'Viewer-Pass-2026', 'role': 'viewer'}, headers=H(admin_token))
    assert r.status_code == 200
    vt = (await client.post('/api/auth/login', json={'email': 'viewer@test.local', 'password': 'Viewer-Pass-2026'})).json()['token']
    assert (await client.get('/api/admin/sources', headers=H(vt))).status_code == 403
    assert (await client.post('/api/analysis/reports', headers=H(vt))).status_code == 403
    w = await client.post('/api/watch-areas', json={'name': '서울', 'lat': 37.5665, 'lon': 126.978, 'radius_km': 300}, headers=H(vt))
    assert w.status_code == 200
    areas = (await client.get('/api/watch-areas', headers=H(vt))).json()
    assert areas[0]['events_7d'] >= 0 and areas[0]['name'] == '서울'


async def test_radiation_never_fabricated(client):
    r = (await client.get('/api/radiation/latest')).json()
    assert r['connected'] is False and r['items'] == [] and '생성하지 않습니다' in r['note']


async def test_ai_report_requires_key_and_validates(client, admin_token):
    r = await client.post('/api/analysis/reports', headers=H(admin_token))
    assert r.status_code in (409, 503)
    from app.ai.claude import validate
    out = validate({'overall_level': 9, 'key_points': [{'text_ko': 'a', 'level': 3, 'event_ids': [1, 999]}, {'text_ko': 'b', 'level': 2, 'event_ids': [999]}],
                    'anomalies': [], 'caveats': []}, {1})
    assert out['overall_level'] == 5 and len(out['key_points']) == 1 and out['key_points'][0]['event_ids'] == [1]
    assert any('공식' in c for c in out['caveats'])


async def test_ai_report_with_mocked_claude(client, admin_token, monkeypatch, respx_mock):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), 'anthropic_api_key', 'sk-test')
    async with __import__('app.db', fromlist=['engine']).engine().begin() as c:
        await c.execute(text("UPDATE geo_events SET occurred_at = now() - interval '1 hour'"))
        ids = [r[0] for r in (await c.execute(text('SELECT id FROM geo_events WHERE duplicate_of IS NULL ORDER BY risk_level DESC LIMIT 2'))).all()]
    seen = {}

    def claude(req):
        seen['body'] = json.loads(req.content)
        return httpx.Response(200, json={'model': 'claude-sonnet-5-5', 'usage': {'input_tokens': 100, 'output_tokens': 50}, 'content': [{'type': 'tool_use', 'name': 'situation_report', 'input': {
            'overall_level': 4, 'overall_basis': 'GDACS Red TC', 'summary_ko': '요약', 'summary_en': 'summary',
            'key_points': [{'text_ko': '태풍', 'level': 5, 'event_ids': ids}], 'korea_focus_ko': '한반도 영향 가능', 'caveats': []}}]})
    respx_mock.post('https://api.anthropic.com/v1/messages').mock(side_effect=claude)
    r = await client.post('/api/analysis/reports', headers=H(admin_token))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body['output']['overall_level'] == 4 and {s['event_id'] for s in body['sources']} == set(ids)
    assert seen['body']['tool_choice'] == {'type': 'tool', 'name': 'situation_report'}
    assert '예측' in seen['body']['system']  # no attack-timing/target prediction rule present
    rep = (await client.get('/api/analysis/reports')).json()
    assert rep[0]['risk_level'] == 4


async def test_anomaly_detection(client):
    async with __import__('app.db', fromlist=['engine']).engine().begin() as c:
        sid = (await c.execute(text("SELECT id FROM data_sources WHERE key = 'usgs_eq'"))).scalar_one()
        for d in range(2, 12):  # baseline: 1 event/day for 10 days
            await c.execute(text("INSERT INTO geo_events (source_id, external_id, domain, category, title, occurred_at, risk_level, risk_basis, license) "
                                 "VALUES (:s, :x, 'disaster', 'test_quake', 't', now() - make_interval(days => :d), 1, 'b', 'PD')"), {'s': sid, 'x': f'b{d}', 'd': d})
        for i in range(8):  # spike today
            await c.execute(text("INSERT INTO geo_events (source_id, external_id, domain, category, title, occurred_at, risk_level, risk_basis, license) "
                                 "VALUES (:s, :x, 'disaster', 'test_quake', 't', now() - interval '2 hours', 1, 'b', 'PD')"), {'s': sid, 'x': f'n{i}'})
    a = (await client.get('/api/analysis/anomalies')).json()
    t = next(x for x in a['items'] if x['category'] == 'test_quake')
    assert t['anomalous'] and t['last_24h'] == 8 and 'z=' in t['basis']


async def test_retention():
    from app.db import engine
    from app.pipeline.store import apply_retention
    async with engine().begin() as c:
        sid = (await c.execute(text("SELECT id FROM data_sources WHERE key = 'usgs_eq'"))).scalar_one()
        await c.execute(text("INSERT INTO geo_events (source_id, external_id, domain, category, title, occurred_at, risk_level, risk_basis, license) "
                             "VALUES (:s, 'old', 'disaster', 'earthquake', 'old', now() - interval '5 years', 1, 'b', 'PD')"), {'s': sid})
        out = await apply_retention(c)
        assert out['geo_events'] >= 1
        assert (await c.execute(text("SELECT count(*) FROM geo_events WHERE external_id = 'old'"))).scalar_one() == 0


async def test_rate_limit(client, monkeypatch):
    from app import main
    monkeypatch.setattr(main.s, 'rate_limit_per_minute', 3)
    codes = [(await client.get('/api/meta', headers={'x-forwarded-for': '203.0.113.9'})).status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and codes[-1] == 429
