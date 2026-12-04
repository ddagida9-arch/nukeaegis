"""Environmental radiation (observations, QC, official vs system alerts, sample mode) and dispersion model results
(converters, import, review, timeline, frames, comparison)."""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pytest

from app.dispersion import convert as cv
from app.dispersion import sample as ds
from app.radiation import collect, qc, units

from .conftest import fx

sys.path.insert(0, str(Path(__file__).parent))
import hysplit_synth  # noqa: E402

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731
PROV = {
    'model_name': 'TEST-DISPERSION', 'model_version': '0.0-test', 'organization': 'Unit test (not a real model)',
    'source_url': 'https://example.org/test', 'license': 'test fixture', 'assumptions': ['test'], 'limitations': ['test only'],
    'uncertainty': {'description': 'test', 'range': '±30 %'},
}
NOW = datetime.now(timezone.utc)


# ------------------------------------------------------------------ units & QC
def test_units_never_cross_quantities():
    assert units.parse('μSv/h') == (1e-6, 'Sv/h') and units.parse('µSv/h')[1] == 'Sv/h'
    assert units.to_nsv_h(0.12, 'μSv/h') == pytest.approx(120)
    assert units.to_nsv_h(100, 'nGy/h') is None                       # air kerma rate: different quantity, not converted
    assert units.parse('Bq m-3') == (1.0, 'Bq/m3') and units.parse('kBq/m2') == (1e3, 'Bq/m2')
    with pytest.raises(units.UnitError, match='different quantities'):
        units.factor_to('Bq/m3', 'nSv/h')
    with pytest.raises(units.UnitError, match='does not match quantity'):
        units.check_model_unit('air_concentration', 'nSv/h')
    units.check_model_unit('deposition', 'kBq/m2')


def test_qc_checks():
    hist = [100.0 + (i % 3) for i in range(24)]
    assert qc.check(101, NOW, hist).status == 'pass'
    r = qc.check(400, NOW, hist)
    assert r.status == 'suspect' and 'spike' in r.flags and r.robust_z > 6
    assert qc.check(-1, NOW, hist).status == 'fail'
    assert qc.check(None, NOW, hist).status == 'missing'
    assert 'future_timestamp' in qc.check(100, NOW + timedelta(hours=2), hist).flags
    assert 'flatline' in qc.check(90, NOW, [90.0] * 24).flags
    m = qc.compare_metrics([100, 100, 100], [100, 200, 40])
    assert m['n'] == 3 and m['FAC2'] == pytest.approx(2 / 3)


# ------------------------------------------------------------------ collectors
def _csv(rows, enc='utf-8'):
    head = '측정소코드,측정소명,위도,경도,측정시각,선량률\n'
    return (head + ''.join(','.join(map(str, r)) + '\n' for r in rows)).encode(enc)


MAP = {'station_id': '측정소코드', 'name': '측정소명', 'lat': '위도', 'lon': '경도', 'time': '측정시각', 'value': '선량률'}


def test_csv_mapping_unit_and_encoding():
    data = _csv([('A1', '가', 37.5, 127.0, '2026-10-29 10:00', 0.105), ('A1', '가', 37.5, 127.0, '2026-10-29 10:15', '-'),
                 ('B2', '나', 99, 127.0, '2026-10-29 10:00', 0.1)], 'cp949')
    with pytest.raises(collect.ImportError_, match='never guessed'):
        collect.parse_csv(data, MAP, network='T')
    p = collect.parse_csv(data, MAP, network='T', unit='μSv/h', time_format='%Y-%m-%d %H:%M')
    assert len(p.measurements) == 2 and p.measurements[1].value is None and len(p.rejected) == 1
    assert p.measurements[0].observed_at == datetime(2026, 10, 29, 1, 0, tzinfo=timezone.utc)   # KST → UTC
    with pytest.raises(collect.ImportError_, match='column not found'):
        collect.parse_csv(data, MAP | {'value': 'nope'}, network='T', unit='μSv/h')


def test_cap_official_alerts_only_actual_and_relevant():
    al = collect.parse_cap(fx('rad_cap.xml'), keywords=('방사선', 'nuclear'))
    assert len(al) == 1                                                         # Exercise and unrelated weather alerts dropped
    a = al[0]
    assert a['severity'] == 'severe' and a['issuer'] == '시험 발령기관' and a['instruction'].startswith('실내')
    assert a['polygons'][0][0] == [129.0, 35.0]                                 # CAP "lat,lon" → GeoJSON [lon, lat]


# ------------------------------------------------------------------ converters
def test_hysplit_cdump_packed():
    data = hysplit_synth.write_cdump({(0, 100, 3, 2): 5.0, (0, 100, 12, 10): 7.0, (0, 0, 1, 1): 2.0})
    c = cv.read_cdump(data)
    assert c.species == ['C137'] and c.levels == [0.0, 100.0] and len(c.frames) == 2
    f = next(x for x in c.frames if x.level_m == 100)
    assert f.valid_start == datetime(2026, 10, 29, 0, tzinfo=timezone.utc) and f.valid_end == datetime(2026, 10, 29, 3, tzinfo=timezone.utc)
    # I=3 → lon index 2 (126.2), J=2 → lat index 1 (35.1); lats stored north→south
    r = list(np.round(f.lats, 3)).index(35.1)
    k = list(np.round(f.lons, 3)).index(126.2)
    assert f.values[r, k] == 5.0 and f.values.sum() == pytest.approx(12.0)
    assert c.info['release_locations'][0]['lat'] == pytest.approx(35.4)
    with pytest.raises(cv.ConvertError, match='con2cdf4'):
        cv.read_cdump(hysplit_synth.write_cdump({}, packed=False))
    with pytest.raises(cv.ConvertError):
        cv.read_cdump(b'not a hysplit file at all')


def test_tdump_and_netcdf_and_geojson():
    t = cv.read_tdump(ds.trajectory_tdump(NOW))
    assert len(t.trajectories) == 3 and t.info['direction'] == 'FORWARD' and len(t.trajectories[0]['points']) == 13
    assert t.trajectories[0]['points'][0]['pressure'] > 0
    nc = Path('/tmp/kgdi-test-plume.nc')
    nc.write_bytes(ds.plume_netcdf(NOW))
    c = cv.read_netcdf(nc, 'dose_rate', spread_variable='dose_rate_spread')
    assert len(c.frames) == 12 and c.unit_in_file == 'nSv/h' and c.frames[0].spread is not None
    assert c.frames[0].lats[0] > c.frames[0].lats[-1]
    with pytest.raises(cv.ConvertError, match='not in file'):
        cv.read_netcdf(nc, 'nope')
    with pytest.raises(cv.ConvertError, match='valid_start'):
        cv.read_geojson({'type': 'Feature', 'properties': {'value': 1}, 'geometry': {'type': 'Point', 'coordinates': [127, 37]}})
    g = cv.read_geojson({'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'properties': {'value': 1.5, 'valid_start': '2026-10-29T00:00Z', 'level_m': 0}, 'geometry': {'type': 'Point', 'coordinates': [127, 37]}},
        {'type': 'Feature', 'properties': {'value': 2.5, 'valid_start': '2026-10-29T01:00Z', 'level_m': 0}, 'geometry': {'type': 'Point', 'coordinates': [127.1, 37]}}]})
    assert len(g.frames) == 2 and g.frames[0].geojson['features'][0]['properties']['value'] == 1.5


# ------------------------------------------------------------------ API
@pytest.fixture(scope='module')
async def op_token(client, admin_token):
    await client.post('/api/admin/users', headers=H(admin_token), json={'email': 'radop@test.local', 'password': 'Operator-Pass-2026!', 'display_name': 'r', 'role': 'operator'})
    return (await client.post('/api/auth/login', json={'email': 'radop@test.local', 'password': 'Operator-Pass-2026!'})).json()['token']


@pytest.fixture(scope='module', autouse=True)
def _dirs(tmp_path_factory):
    from app.config import get_settings
    get_settings().dispersion_data_dir = str(tmp_path_factory.mktemp('disp'))


async def test_observations_qc_and_system_alerts(client, op_token, admin_token):
    t0 = NOW.replace(minute=0, second=0, microsecond=0) - timedelta(hours=8)
    rows = []
    for k in range(33):                                                         # 15-min data for 8 h at three stations
        t = (t0 + timedelta(minutes=15 * k)).astimezone(timezone(timedelta(hours=9))).strftime('%Y-%m-%d %H:%M')
        for sid, lat, lon, base in (('R1', 36.05, 126.95, 0.100), ('R2', 36.10, 127.40, 0.120), ('R3', 36.30, 127.90, 0.090)):
            v = base + 0.001 * (k % 3)
            if sid == 'R2' and k == 32:
                v = 0.600                                                       # spike in the last reading
            rows.append((sid, f'관측소{sid}', lat, lon, t, round(v, 4)))
    meta = {'network': 'TESTNET', 'source': '시험 CSV', 'license': '시험', 'mapping': MAP, 'unit': 'μSv/h', 'time_format': '%Y-%m-%d %H:%M'}
    assert (await client.post('/api/radiation/import-csv', files={'file': ('a.csv', _csv(rows), 'text/csv')}, data={'meta': json.dumps(meta)})).status_code == 401
    r = await client.post('/api/radiation/import-csv', headers=H(op_token), files={'file': ('a.csv', _csv(rows), 'text/csv')}, data={'meta': json.dumps(meta)})
    assert r.status_code == 201, r.text
    assert r.json()['inserted'] == 99 and r.json()['alerts'] == 1
    bad = await client.post('/api/radiation/import-csv', headers=H(op_token), files={'file': ('a.csv', _csv(rows), 'text/csv')},
                            data={'meta': json.dumps(meta | {'network': 'SAMPLE'})})
    assert bad.status_code == 422
    st = (await client.get('/api/radiation/stations')).json()
    assert st['count'] == 3 and st['kind'] == 'observation' and '다른 물리량' in st['quantity_note_ko']
    r2 = next(s for s in st['items'] if s['station_id'] == 'R2')
    assert r2['unit'] == 'μSv/h' and r2['value'] == 0.6 and r2['value_nsv_h'] == pytest.approx(600) and r2['qc_status'] == 'suspect' and not r2['is_sample']
    ms = (await client.get('/api/radiation/measurements', params={'station': 'TESTNET:R1', 'from': (NOW - timedelta(hours=12)).isoformat()})).json()
    assert ms['count'] == 33 and ms['items'][0]['observed_at'] < ms['items'][-1]['observed_at']
    al = (await client.get('/api/radiation/alerts')).json()
    assert al['official'] == [] and len(al['system']) >= 1
    s = al['system'][0]
    assert s['origin'] == 'system' and s['kind'] == 'anomaly' and '공식' in s['issuer'] and '공식 판단이 아닙니다' in s['body']
    latest = (await client.get('/api/radiation/latest')).json()
    assert latest['connected'] is True and len(latest['items']) == 3


async def test_official_alert_manual_and_cap(client, admin_token, op_token, respx_mock):
    import httpx
    body = {'title': '원안위 발표 (시험)', 'issuer': '원자력안전위원회 (시험)', 'source_url': 'https://www.nssc.go.kr/test', 'severity': 'moderate'}
    assert (await client.post('/api/radiation/alerts/official', json=body, headers=H(op_token))).status_code == 403
    assert (await client.post('/api/radiation/alerts/official', json=body | {'source_url': ''}, headers=H(admin_token))).status_code == 422
    assert (await client.post('/api/radiation/alerts/official', json=body, headers=H(admin_token))).status_code == 201
    from app.config import get_settings
    get_settings().rad_cap_url = 'https://cap.authority.example/feed.xml'
    now_kst = __import__('datetime').datetime.now(__import__('datetime').timezone(__import__('datetime').timedelta(hours=9))).replace(microsecond=0).isoformat()
    # the fixture's <sent> is rewritten to "now" so the alert stays inside the recent-alerts window whatever the date
    respx_mock.get('https://cap.authority.example/feed.xml').mock(return_value=httpx.Response(200, text=fx('rad_cap.xml').decode().replace('2026-10-29T03:00:00+09:00', now_kst)))
    res = (await client.post('/api/admin/sources/rad_cap/run', headers=H(admin_token))).json()
    assert res['status'] in ('ok', 'skipped')
    if res['status'] == 'skipped':                                             # disabled by default → enable and rerun
        await client.patch('/api/admin/sources/rad_cap', json={'enabled': True}, headers=H(admin_token))
        res = (await client.post('/api/admin/sources/rad_cap/run', headers=H(admin_token))).json()
    assert res['status'] == 'ok' and res['alerts'] == 1
    al = (await client.get('/api/radiation/alerts')).json()
    titles = [a['title'] for a in al['official']]
    assert '[픽스처] 방사선 비상 경보' in titles and '원안위 발표 (시험)' in titles
    cap = next(a for a in al['official'] if a['kind'] == 'cap')
    assert cap['geometry']['type'] == 'MultiPolygon' and cap['issuer'] == '시험 발령기관'
    assert all(a['origin'] == 'official' for a in al['official']) and all(a['origin'] == 'system' for a in al['system'])
    assert (await client.post(f"/api/radiation/alerts/{cap['id']}/resolve", headers=H(op_token))).status_code == 404   # officials are not resolved by us


async def test_dispersion_import_review_and_views(client, admin_token, op_token):
    meta = {'title': 'test plume', 'format': 'netcdf', 'quantity': 'ambient_dose_equivalent_rate', 'variable': 'dose_rate',
            'spread_variable': 'dose_rate_spread', 'provenance': PROV, 'met_data': {'model': 'ECMWF IFS', 'run': 'test'}}
    nc = ds.plume_netcdf(NOW - timedelta(hours=1))   # different bytes from the sample-mode file
    bad = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('p.nc', nc)},
                            data={'meta': json.dumps(meta | {'quantity': 'air_concentration'})})
    assert bad.status_code == 422 and any('does not match quantity' in e for e in bad.json()['detail']['errors'])
    nop = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('p.nc', nc)},
                            data={'meta': json.dumps(meta | {'provenance': {'model_name': 'x'}})})
    assert nop.status_code == 422
    r = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('p.nc', nc)}, data={'meta': json.dumps(meta)})
    assert r.status_code == 201, r.text
    rid = r.json()['id']
    assert r.json()['frames'] == 12 and r.json()['qc']['ok'] and r.json()['review_status'] == 'pending'
    assert (await client.get('/api/dispersion/metadata', params={'run_id': rid})).status_code == 404       # not public before review
    assert (await client.post(f'/api/dispersion/runs/{rid}/review', json={'decision': 'approve'}, headers=H(op_token))).status_code == 403
    assert (await client.post(f'/api/dispersion/runs/{rid}/review', json={'decision': 'approve', 'note': 'ok'}, headers=H(admin_token))).json()['review_status'] == 'approved'
    md = (await client.get('/api/dispersion/metadata', params={'run_id': rid})).json()
    assert md['kind'] == 'model' and '관측값 아님' in md['label_ko'] and md['comparable_with_stations'] and md['met_data']['model'] == 'ECMWF IFS'
    assert md['uncertainty']['range'] == '±30 %' and md['uncertainty']['spread_field'] == 'dose_rate_spread' and md['inventory'][0]['frames'] == 12
    tl = (await client.get('/api/dispersion/timeline', params={'run_id': rid})).json()
    assert tl['count'] == 12 and tl['frames'][0]['valid_start'] < tl['frames'][-1]['valid_start'] and tl['global_vmax'] > 100
    fc = (await client.get('/api/dispersion/forecast', params={'run_id': rid, 'idx': 3, 'bbox': '125,35,128,37.5', 'max_cells': 2000})).json()
    assert fc['format'] == 'grid' and fc['unit'] == 'nSv/h' and fc['frame']['idx'] == 3 and fc['spread'] and fc['stride'] >= 1
    assert len(fc['values']) == len(fc['lats']) and len(fc['values'][0]) == len(fc['lons'])
    near = (await client.get('/api/dispersion/forecast', params={'run_id': rid, 'time': (NOW + timedelta(hours=2)).isoformat()})).json()
    assert near['frame']['idx'] in (5, 6, 7)
    cmpr = (await client.get('/api/dispersion/compare', params={'run_id': rid, 'time': (NOW - timedelta(minutes=30)).isoformat()})).json()
    assert cmpr['unit_compared'] == 'nSv/h' and cmpr['metrics']['n'] >= 1 and not cmpr['is_sample']
    assert all(p['network'] != 'SAMPLE' for p in cmpr['pairs'])
    # a deposition run cannot be compared with dose-rate stations
    cd = hysplit_synth.write_cdump({(0, 0, 3, 2): 50.0}, levels=(0,))
    r2 = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('cdump', cd)},
                           data={'meta': json.dumps({'title': 'dep', 'format': 'hysplit_cdump', 'quantity': 'deposition', 'unit': 'Bq/m2', 'provenance': PROV})})
    assert r2.status_code == 201, r2.text
    await client.post(f"/api/dispersion/runs/{r2.json()['id']}/review", json={'decision': 'approve'}, headers=H(admin_token))
    c2 = await client.get('/api/dispersion/compare', params={'run_id': r2.json()['id']})
    assert c2.status_code == 409 and '다른 물리량' in c2.json()['detail']
    noun = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('cdump2', hysplit_synth.write_cdump({(0, 0, 1, 1): 1.0}, levels=(0,)))},
                             data={'meta': json.dumps({'title': 'nounit', 'format': 'hysplit_cdump', 'quantity': 'deposition', 'provenance': PROV})})
    assert noun.status_code == 422 and any('never assumed' in e for e in noun.json()['detail']['errors'])
    tj = await client.post('/api/dispersion/runs', headers=H(op_token), files={'file': ('t.tdump', ds.trajectory_tdump(NOW).encode())},
                           data={'meta': json.dumps({'title': 'traj', 'format': 'hysplit_tdump', 'quantity': 'air_concentration', 'unit': 'Bq/m3', 'provenance': PROV})})
    assert tj.status_code == 422


async def test_sample_mode_is_labelled_and_isolated(client, admin_token):
    from app.config import get_settings
    get_settings().radiation_sample_mode = False
    assert (await client.post('/api/radiation/sample', headers=H(admin_token))).status_code == 409
    get_settings().radiation_sample_mode = True
    r = (await client.post('/api/radiation/sample', headers=H(admin_token))).json()
    assert r['stations'] == 14 and len(r['runs']) == 2 and '실측값 아님' in r['label']
    st = (await client.get('/api/radiation/stations')).json()
    smp = [s for s in st['items'] if s['is_sample']]
    assert len(smp) == 14 and all('실측' in s['name'] and s['data_label'] == '샘플 데이터 — 실측값 아님' for s in smp)
    assert any(s['stale'] for s in smp if s['station_id'] == 'S12')
    latest = (await client.get('/api/radiation/latest')).json()
    assert all(i['network'] != 'SAMPLE' for i in latest['items'])                 # command-center summary never shows samples
    runs = (await client.get('/api/dispersion/runs')).json()['items']
    sr = [x for x in runs if x['is_sample']]
    assert len(sr) == 2 and all(x['label_ko'].startswith('샘플') for x in sr)
    tr = (await client.get('/api/dispersion/trajectories', params={'run_id': next(x['id'] for x in sr if x['quantity'] == 'trajectory')})).json()
    assert tr['count'] == 3 and tr['is_sample']
    grid_run = next(x['id'] for x in sr if x['quantity'] == 'ambient_dose_equivalent_rate')
    cm = (await client.get('/api/dispersion/compare', params={'run_id': grid_run})).json()
    assert cm['is_sample'] and cm['metrics']['n'] >= 5 and all(p['network'] == 'SAMPLE' for p in cm['pairs'])
    h = (await client.post('/api/admin/sources/rad_health/run', headers=H(admin_token))).json()
    assert h['status'] == 'ok' and h['stale_opened'] >= 1
    al = (await client.get('/api/radiation/alerts', params={'origin': 'system'})).json()['system']
    stale = [a for a in al if a['kind'] == 'stale_station']
    smp = [a for a in stale if a['is_sample']]
    assert smp and '판단이 아닙니다' in smp[0]['body']
    out = (await client.post('/api/radiation/sample', params={'action': 'clear'}, headers=H(admin_token))).json()
    assert out['stations'] == 14 and out['runs'] == 2
    assert not any(s['is_sample'] for s in (await client.get('/api/radiation/stations')).json()['items'])
