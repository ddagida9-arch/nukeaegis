"""Weather: KMA adapters (fixtures in the documented formats), ECMWF processing (synthetic GRIB2 via ecCodes),
and the /api/weather endpoints against PostGIS + Redis."""
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest
from sqlalchemy import text

from app.weather import ecmwf, kma
from app.weather.kma_grid import in_grid, to_grid, to_latlon

from .conftest import fx

sys.path.insert(0, str(Path(__file__).parent))
import grib_synth  # noqa: E402

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731


# ---------------------------------------------------------------- pure
def test_kma_grid_matches_kma_examples():
    assert to_grid(37.5841, 126.9706) == (60, 127)   # 서울 청운효자동 (KMA example)
    assert to_grid(33.2785, 126.7196) == (56, 33)    # 제주 남원읍 (KMA example)
    lat, lon = to_latlon(60, 127)
    assert abs(lat - 37.58) < 0.05 and abs(lon - 126.99) < 0.05
    assert in_grid(60, 127) and not in_grid(0, 300)


def test_parse_stations():
    rows = kma.parse_stations(fx('kma_stn_inf.txt').decode(), 'AWS')
    assert [r['stn_id'] for r in rows] == ['108', '159']           # out-of-range row dropped
    assert rows[0]['name_ko'] == '서울' and rows[0]['lat'] == 37.57142 and rows[0]['height_m'] == 85.67


def test_parse_aws_hourly_header_and_missing():
    rows = kma.parse_aws_hourly(fx('kma_awsh.txt').decode())
    seoul = next(r for r in rows if r['stn_id'] == '108')
    assert seoul['observed_at'] == datetime(2026, 10, 29, 1, 0, tzinfo=timezone.utc)   # 10:00 KST
    assert seoul['ta_c'] == 14.2 and seoul['wd_deg'] == 270.0 and seoul['ws_ms'] == 3.4 and seoul['ws_max_ms'] == 4.1
    assert seoul['ws1_max_ms'] == 5.2 and seoul['rn_day_mm'] == 0.5 and seoul['hm_pct'] == 55.0 and seoul['ps_hpa'] == 1019.6
    missing = next(r for r in rows if r['stn_id'] == '400')
    assert missing['ta_c'] is None and missing['ws_ms'] is None               # -99 sentinels


def test_parse_warnings():
    w = kma.parse_warnings(fx('kma_wrn_now.txt').decode())
    assert len(w) == 2 and w[0]['wrn_name'] == '강풍' and w[1]['wrn_name'] == '풍랑'
    assert w[0]['lvl'] == '1' and w[0]['reg_ko'] == '서울동남권' and w[0]['issued_at'].hour == 19  # 04:00 KST = 19:00 UTC prev day


def test_parse_vilage_products_and_errors():
    n = kma.parse_vilage('ultra_ncst', json.loads(fx('kma_ultra_ncst.json')))
    t = {r['category']: r for r in n}
    assert t['T1H']['value_num'] == 14.3 and t['VEC']['value_num'] == 262 and t['T1H']['valid_at'] == t['T1H']['base_at']
    f = kma.parse_vilage('vilage_fcst', json.loads(fx('kma_vilage_fcst.json')))
    pcp = [r for r in f if r['category'] == 'PCP']
    assert pcp[0]['value_num'] is None and pcp[0]['value_text'] == '강수없음' and pcp[1]['value_text'] == '1mm 미만'
    assert kma.describe('POP', '30')['unit'] == '%' and kma.describe('SKY', '3')['label'] == '구름많음' and kma.describe('PTY', '4')['label'] == '소나기'
    with pytest.raises(kma.KmaError):
        kma.parse_vilage('ultra_ncst', json.loads(fx('kma_error.json')))
    with pytest.raises(kma.KmaError):
        kma.parse_vilage('ultra_ncst', '<OpenAPI_ServiceResponse>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</OpenAPI_ServiceResponse>')


def test_base_times():
    k = lambda h, m: datetime(2026, 10, 29, h, m, tzinfo=kma.KST)  # noqa: E731
    assert kma.base_time('ultra_ncst', k(10, 44)).hour == 9 and kma.base_time('ultra_ncst', k(10, 46)).hour == 10
    b = kma.base_time('ultra_fcst', k(10, 55))
    assert (b.hour, b.minute) == (10, 30)
    b = kma.base_time('ultra_fcst', k(10, 49))
    assert (b.hour, b.minute) == (9, 30)
    b = kma.base_time('ultra_fcst', k(11, 21))
    assert (b.hour, b.minute) == (10, 30)
    assert kma.base_time('vilage_fcst', k(8, 14)).hour == 5 and kma.base_time('vilage_fcst', k(8, 16)).hour == 8
    assert kma.base_time('vilage_fcst', k(1, 0)).day == 28                    # before 02:15 → previous day 23:00


def test_ecmwf_processing_units_and_sampling(tmp_path):
    s, p = tmp_path / 's.grib2', tmp_path / 'p.grib2'
    grib_synth.write(str(s), str(p), step=6)
    arrays, grid = ecmwf.process_files([s, p])
    assert grid == {'lat0': 90.0, 'dlat': -1.0, 'nlat': 181, 'lon0': -180.0, 'dlon': 1.0, 'nlon': 360}
    assert {'u10', 'v10', 't2m_c', 'msl_hpa', 'tp_mm', 'gust_ms', 'u850', 'v850', 'u500', 'v250'} <= set(arrays)
    assert abs(arrays['t2m_c'][90, 180] - 15.06) < 0.05            # K → °C at the equator
    assert 980 < float(arrays['msl_hpa'].mean()) < 1040            # Pa → hPa
    pt = ecmwf.sample(arrays, grid, 0.0, 0.0)
    assert abs(pt['t2m_c'] - 15.06) < 0.1
    spd, d = ecmwf.speed_dir(-5.0, 0.0)
    assert float(spd) == 5.0 and float(d) == 90.0                  # easterly wind comes FROM the east
    sub, lats, lons = ecmwf.subset(arrays['u10'], grid, (170, -10, -170, 10), 1)  # crosses the date line
    assert lons.min() < -165 and lons.max() > 165 and sub.shape == (lats.size, lons.size)


# ---------------------------------------------------------------- pipeline + API
class FakeClient:
    """Stands in for ecmwf.opendata.Client: same call signature, writes synthetic GRIB2."""
    def __init__(self, run):
        self.run, self.calls = run, []

    def latest(self, **kw):
        return self.run.replace(tzinfo=None)

    def retrieve(self, **kw):
        self.calls.append(kw)
        tmp = Path(kw['target']).with_suffix('.both')
        grib_synth.write(str(tmp) + '.s', str(tmp) + '.p', step=kw['step'], date=int(self.run.strftime('%Y%m%d')), time=self.run.hour * 100)
        shutil.move(str(tmp) + ('.s' if kw['levtype'] == 'sfc' else '.p'), kw['target'])
        Path(str(tmp) + ('.p' if kw['levtype'] == 'sfc' else '.s')).unlink()


@pytest.fixture(scope='module')
async def ecmwf_run(client, tmp_path_factory):
    from app.config import get_settings
    from app.weather.jobs import job_ecmwf
    get_settings().weather_data_dir = str(tmp_path_factory.mktemp('wx'))
    run = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    run = run.replace(hour=run.hour // 12 * 12)
    fake = FakeClient(run)
    out = await job_ecmwf({'steps': '0,6,12'}, None, client=fake)
    return run, out, fake


async def test_ecmwf_job_and_idempotence(ecmwf_run):
    run, out, fake = ecmwf_run
    from app.weather.jobs import job_ecmwf
    assert out['steps'] == [0, 6, 12]
    assert fake.calls[0]['param'] == ['10u', '10v', '2t', 'msl'] and fake.calls[1]['levelist'] == [850, 500, 250]  # no tp/10fg at step 0
    again = await job_ecmwf({'steps': '0,6,12'}, None, client=FakeClient(run))
    assert again['status'] == 'already processed'


async def test_wind_and_scalar_fields(client, ecmwf_run):
    run, _, _ = ecmwf_run
    r = (await client.get('/api/weather/runs')).json()
    assert [t['step_h'] for t in r['times']] == [0, 6, 12] and r['kind'] == 'forecast'
    w = await client.get('/api/weather/wind-field', params={'level': '850hPa', 'step': 6, 'stride': 4})
    assert w.status_code == 200 and w.headers['cache-control'].startswith('public')
    j = w.json()
    assert j['kind'] == 'forecast' and '관측값 아님' in j['label'] and len(j['lats']) == 46 and len(j['lons']) == 90
    assert len(j['u']) == 46 and len(j['u'][0]) == 90 and j['step_h'] == 6
    korea = (await client.get('/api/weather/wind-field', params={'bbox': '120,30,135,45', 'stride': 1, 'step': 0})).json()
    assert len(korea['lats']) == 18 and len(korea['lons']) == 18  # bbox + one-cell margin for edge interpolation
    assert (await client.get('/api/weather/wind-field', params={'level': '700hPa'})).status_code == 422
    t = (await client.get('/api/weather/field', params={'var': 't2m_c', 'step': 6})).json()
    assert t['unit'] == '°C' and t['min'] < 0 < t['max']
    g0 = await client.get('/api/weather/field', params={'var': 'gust_ms', 'step': 0})
    assert g0.status_code == 404                                       # gusts/accumulations undefined at step 0
    assert (await client.get('/api/weather/field', params={'var': 'speed10', 'step': 12})).status_code == 200


async def test_kma_jobs_and_current_forecast(client, admin_token, respx_mock, ecmwf_run):
    from app.config import get_settings
    get_settings().kma_apihub_key = 'test-apihub-key'
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ01/url/stn_inf\.php.*').mock(return_value=httpx.Response(200, text=fx('kma_stn_inf.txt').decode()))
    now_kst = datetime.now(kma.KST).replace(minute=0, second=0, microsecond=0)
    aws = fx('kma_awsh.txt').decode().replace('202610291000', now_kst.strftime('%Y%m%d%H%M'))
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ01/url/awsh\.php.*').mock(return_value=httpx.Response(200, text=aws))
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ01/url/wrn_now_data\.php.*').mock(return_value=httpx.Response(200, text=fx('kma_wrn_now.txt').decode()))
    b = kma.base_time('ultra_ncst')
    ncst = fx('kma_ultra_ncst.json').decode().replace('"20261029"', f'"{b:%Y%m%d}"').replace('"1000"', f'"{b:%H%M}"')

    def vilage(req):
        q = dict(req.url.params)
        assert q['authKey'] == 'test-apihub-key' and q['dataType'] == 'JSON'
        body = json.loads(ncst)
        for it in body['response']['body']['items']['item']:
            it['nx'], it['ny'] = int(q['nx']), int(q['ny'])
        return httpx.Response(200, json=body)
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ02/openApi/VilageFcstInfoService_2\.0/getUltraSrtNcst.*').mock(side_effect=vilage)
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ02/openApi/VilageFcstInfoService_2\.0/getUltraSrtFcst.*').mock(return_value=httpx.Response(200, json=json.loads(fx('kma_error.json'))))
    vf = fx('kma_vilage_fcst.json').decode()
    vb = kma.base_time('vilage_fcst')
    tomorrow = (datetime.now(kma.KST)).strftime('%Y%m%d')
    vf = vf.replace('"baseDate":"20261029","baseTime":"0800"', f'"baseDate":"{vb:%Y%m%d}","baseTime":"{vb:%H%M}"').replace('"fcstDate":"20261029"', f'"fcstDate":"{tomorrow}"').replace('"fcstTime":"1100"', '"fcstTime":"2300"').replace('"fcstTime":"1200"', '"fcstTime":"2330"')
    respx_mock.get(url__regex=r'https://apihub\.kma\.go\.kr/api/typ02/openApi/VilageFcstInfoService_2\.0/getVilageFcst.*').mock(return_value=httpx.Response(200, text=vf))

    for key in ('kma_stations', 'kma_aws', 'kma_ultra_ncst', 'kma_warnings', 'kma_vilage_fcst'):
        res = (await client.post(f'/api/admin/sources/{key}/run', headers=H(admin_token))).json()
        assert res['status'] == 'ok', res
    bad = (await client.post('/api/admin/sources/kma_ultra_fcst/run', headers=H(admin_token))).json()
    assert bad['status'] == 'error' and 'NO_DATA' in bad['error']               # API error recorded, nothing invented

    cur = (await client.get('/api/weather/current', params={'lat': 37.5665, 'lon': 126.978})).json()
    obs, ana, mod = cur['observation'], cur['analysis'], cur['model']
    assert obs['kind'] == 'observation' and obs['station']['stn_id'] == '108' and obs['values']['temperature_c'] == 14.2
    assert '순간풍속 아님' in obs['definitions']['wind_max_1min_ms']
    assert ana['kind'] == 'analysis' and '실측 아님' in ana['label'] and ana['items'][0]['values']['T1H']['value'] == 14.3
    assert mod['kind'] == 'forecast' and '관측값 아님' in mod['label'] and mod['run_at']
    assert any(u['item'].startswith('순간최대풍속') for u in cur['unavailable'])
    abroad = (await client.get('/api/weather/current', params={'lat': 48.85, 'lon': 2.35})).json()
    assert abroad['observation'] is None and abroad['analysis'] is None and abroad['model']['kind'] == 'forecast'

    fc = (await client.get('/api/weather/forecast', params={'lat': 37.5665, 'lon': 126.978, 'hours': 48})).json()
    assert fc['kma_short']['kind'] == 'forecast' and fc['kma_short']['items'][0]['values']['POP']['unit'] == '%'
    assert fc['ecmwf']['items'] and all('observ' not in json.dumps(i) for i in fc['ecmwf']['items'])

    al = (await client.get('/api/weather/alerts')).json()
    assert al['count'] == 2 and {a['wrn_name'] for a in al['items']} == {'강풍', '풍랑'} and al['snapshot_at']
    st = (await client.get('/api/weather/stations', params={'bbox': '124,33,131,39'})).json()
    assert st['count'] == 2 and any(s['ta_c'] == 14.2 for s in st['items'])
    status = (await client.get('/api/weather/status')).json()
    assert any(s['key'] == 'ecmwf_ifs' for s in status['sources'])


async def test_weather_requires_key_and_validation(client):
    from app.config import get_settings
    get_settings().kma_apihub_key = None
    from app.pipeline.runner import run_source
    r = await run_source('kma_aws')
    assert r['status'] == 'skipped' and 'key' in r['reason']
    assert (await client.get('/api/weather/current', params={'lat': 95, 'lon': 0})).status_code == 422
    assert (await client.get('/api/weather/wind-field', params={'bbox': '1,2,3'})).status_code == 422
