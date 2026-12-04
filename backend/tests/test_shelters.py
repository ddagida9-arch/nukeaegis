"""Shelter digital twin: ETL (EPSG:5174 → WGS84, change detection, removal), license gate, internal grade, data quality,
search/filters/GeoJSON, per-field provenance ('미확인'), capacity separation, review workflow, documents, photos, audit."""
import io
import math
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from app.adapters import shelters as adapter
from app.shelters import etl
from tests.shelter_synth import ROWS, make

H = lambda t: {'Authorization': f'Bearer {t}'}  # noqa: E731


def hav(lat1, lon1, lat2, lon2):
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ------------------------------------------------------------------ unit
def test_projection_region_type_and_header_crs():
    from pyproj import Transformer
    x, y = Transformer.from_crs('EPSG:4326', 'EPSG:5174', always_xy=True).transform(126.9780, 37.5665)
    lat, lon = adapter.project(x, y, 'EPSG:5174')
    assert hav(lat, lon, 37.5665, 126.9780) < 0.5
    assert adapter.project(-2e6, -2e6, 'EPSG:5174') is None          # far outside Korea → refused, not guessed
    assert etl.region('대구광역시 중구 달구벌대로 1') == ('대구광역시', '중구')
    assert etl.region('대구 북구 칠곡중앙대로 1') == ('대구광역시', '북구')
    assert etl.region('강원도 춘천시 중앙로 1') == ('강원특별자치도', '춘천시')
    assert etl.region('세종특별자치시 한누리대로 1') == ('세종특별자치시', None)
    assert etl.region('Tokyo') == (None, None)
    assert etl.type_group('공공용시설', '지하주차장', 'x', True) == 'parking'
    assert etl.type_group(None, None, '아무 건물', None) == 'other'
    # CRS taken from the column name only when it is declared there; plain x/y without a CRS are not used
    how = {}
    r = adapter.parse_csv(make(zipped=False), coord_how=how)
    assert len(r.shelters) == 6 and how['T-001'] == 'EPSG:5174 → WGS84 변환'
    t1 = next(s for s in r.shelters if s.external_id == 'T-001')
    assert hav(t1.lat, t1.lon, 35.8655, 128.5935) < 0.5
    plain = make(zipped=False).replace('좌표정보x(epsg5174)'.encode('cp949'), b'x').replace('좌표정보y(epsg5174)'.encode('cp949'), b'y')
    r2 = adapter.parse_csv(plain)
    assert all(s.lat is None for s in r2.shelters)
    assert etl.unpack(make()) == make(zipped=False)


# ------------------------------------------------------------------ fixtures
@pytest.fixture(scope='module')
async def op_token(client, admin_token):
    await client.post('/api/admin/users', headers=H(admin_token), json={'email': 'shop@test.local', 'password': 'Operator-Pass-2026!', 'display_name': 's', 'role': 'operator'})
    return (await client.post('/api/auth/login', json={'email': 'shop@test.local', 'password': 'Operator-Pass-2026!'})).json()['token']


@pytest.fixture(scope='module', autouse=True)
async def _cleanup(client, tmp_path_factory):
    from app import db
    from app.config import get_settings
    get_settings().shelter_files_dir = str(tmp_path_factory.mktemp('shelters'))
    yield
    async with db.engine().begin() as c:
        await c.execute(text("""DELETE FROM shelters WHERE source_id IN (SELECT id FROM data_sources WHERE key IN
                                ('mois_shelter_file', 'shelter_admin', 'seocho_shelter_file'))"""))


async def ids_by_ext(client):
    r = (await client.get('/api/shelters', params={'sido': '대구광역시', 'limit': 100})).json()
    return {s['external_id']: s for s in r['items']}


# ------------------------------------------------------------------ ETL
async def test_sync_national_file(client, admin_token, op_token):
    r = await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                          files={'file': ('fulldata.zip', make(), 'application/zip')})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out['status'] == 'ok' and out['inserted'] == 6 and out['reprojected'] == 5 and out['no_coordinates'] == 1
    assert out['quality']['capacity_vs_area'] == 1 and out['quality']['no_coordinates'] == 1
    items = await ids_by_ext(client)
    assert set(items) == {'T-001', 'T-002', 'T-003', 'T-004', 'T-005', 'T-006'}
    for ext, *_, lat, lon in ROWS:
        if lat is not None:
            assert hav(items[ext]['lat'], items[ext]['lon'], lat, lon) < 1.0
            assert items[ext]['coord_source'] == 'EPSG:5174 → WGS84 변환'
    # official civil-defence list → internal grade C (general shelter), never A/B, regardless of being underground
    assert {s['grade']['code'] for s in items.values()} == {'C'}
    g = items['T-001']['grade']
    assert g['official_certification'] is False and '공식 인증' in g['disclaimer'] and g['protection_status'].startswith('미확인')
    assert items['T-004']['sido'] == '대구광역시' and items['T-004']['sigungu'] == '북구' and items['T-002']['type_group'] == 'parking'

    # identical resync → unchanged; then a changed + a missing facility
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                           files={'file': ('f.zip', make(), 'application/zip')})).json()
    assert r['unchanged'] == 6 and r['inserted'] == 0 and r['updated'] == 0
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                           files={'file': ('f.zip', make(ROWS[:5], changed={'T-002': {'capacity': 900}}), 'application/zip')})).json()
    assert r['updated'] == 1 and r['unchanged'] == 4 and r['removed'] == 1
    items = await ids_by_ext(client)
    assert 'T-006' not in items and items['T-002']['capacity'] == 900
    # a truncated file must not wipe the map
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                           files={'file': ('f.zip', make(ROWS[:1]), 'application/zip')})).json()
    assert r['removed'] == 0 and any('절반 미만' in n for n in r['notes'])
    # restore the full set (T-006 comes back)
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                           files={'file': ('f.zip', make(), 'application/zip')})).json()
    assert 'T-006' in await ids_by_ext(client)
    runs = (await client.get('/api/admin/shelters/sync-runs', headers=H(op_token))).json()
    assert runs[0]['source_key'] == 'mois_shelter_file' and runs[0]['stats']['valid'] == 6
    # bad header → loud error with the headers found
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token),
                           files={'file': ('f.csv', 'a,b\n1,2\n'.encode(), 'text/csv')})).json()
    assert r['status'] == 'error' and '시설명 열' in r['error']


async def test_license_gate_and_pending_sources(client, op_token):
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'seocho_shelter_file'}, headers=H(op_token),
                           files={'file': ('s.csv', make(zipped=False), 'text/csv')})).json()
    assert r['status'] == 'error' and '상업적 이용' in r['error']
    r = (await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_openapi'}, headers=H(op_token))).json()
    assert r['status'] == 'skipped'
    src = {s['key']: s for s in (await client.get('/api/admin/shelters/sources', headers=H(op_token))).json()}
    assert src['mois_shelter_openapi']['config']['kind'] == 'pending' and src['mois_shelter_file']['config']['crs'] == 'EPSG:5174'
    assert (await client.post('/api/admin/shelters/sync', params={'source': 'shelter_admin'}, headers=H(op_token))).status_code == 422


# ------------------------------------------------------------------ read API
async def test_search_filters_geojson_and_unknown_fields(client):
    q = (await client.get('/api/shelters', params={'q': '반월당'})).json()
    assert q['total'] == 1 and q['items'][0]['external_id'] == 'T-001' and '공식 인증' in q['notice']
    ug = (await client.get('/api/shelters', params={'sido': '대구광역시', 'underground': 'false'})).json()
    assert [s['external_id'] for s in ug['items']] == ['T-005']
    cap = (await client.get('/api/shelters', params={'sido': '대구광역시', 'capacity_min': 2000, 'area_max': 2000})).json()
    assert {s['external_id'] for s in cap['items']} == {'T-003', 'T-004'}
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'protection_checked': 'true'})).json()['total'] == 0
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'grade': 'C'})).json()['total'] == 6
    assert (await client.get('/api/shelters', params={'grade': 'Z'})).status_code == 422
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'operating': 'unknown'})).json()['total'] == 6
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'emergency_power': 'true'})).json()['total'] == 0
    near = (await client.get('/api/shelters/nearby', params={'lat': 35.8660, 'lon': 128.5940, 'radius_km': 1})).json()
    assert [s['external_id'] for s in near['items']][:2] == ['T-001', 'T-002'] and near['items'][0]['distance_m'] < 120
    assert near['items'][0]['protection_label'].endswith('미확인')
    sido = (await client.get('/api/shelters/geojson', params={'cluster': 'sido'})).json()
    dg = next(f for f in sido['features'] if f['properties']['key'] == '대구광역시')
    assert dg['properties']['count'] == 5 and dg['properties']['cluster']   # T-006 has no coordinates
    grid = (await client.get('/api/shelters/geojson', params={'cluster': 'grid', 'cell_deg': 0.5, 'sido': '대구광역시'})).json()
    assert sum(f['properties']['count'] for f in grid['features']) == 5
    pts = (await client.get('/api/shelters/geojson', params={'sido': '대구광역시'})).json()
    assert len(pts['features']) == 5 and pts['features'][0]['properties']['grade'] == 'C' and '도면' in pts['metadata']['note']
    regs = (await client.get('/api/shelters/regions')).json()['items']
    assert any(r['sido'] == '대구광역시' and r['count'] == 6 for r in regs)
    sid = q['items'][0]['id']
    d = (await client.get(f'/api/shelters/{sid}')).json()
    f = {x['key']: x for x in d['fields']}
    for k in ('emergency_power', 'ventilation', 'water_supply', 'toilet', 'accessible', 'underground_floors', 'total_area_m2', 'capacity_verified'):
        assert f[k]['display'] == '미확인' and f[k]['origin'] == 'unknown'
    assert f['capacity_published']['value'] == 10000 and f['capacity_published']['origin'] == 'public' and f['capacity_published']['license']
    assert f['is_underground']['display'] == '지하' and d['underground']['schematic'] is None
    assert d['provenance']['coord_source'] == 'EPSG:5174 → WGS84 변환' and d['documents']['approved_count'] == 0
    assert d['capacity_info']['remaining']['value'] is None and '실시간 입실' in d['capacity_info']['remaining']['reason']
    assert d['capacity_info']['realtime_occupancy']['display'] == '실시간 입실 정보 미제공'
    assert (await client.get('/api/shelters/99999999')).status_code == 404
    # the legacy bbox listing keeps its shape
    box = (await client.get('/api/shelters', params={'bbox': '128.4,35.7,128.8,36.0'})).json()
    assert box['count'] == 5 and 'total_in_db' in box and {'id', 'name', 'lat', 'lon', 'capacity', 'protection_class', 'is_underground'} <= set(box['items'][0])


async def test_capacity_separation_and_staleness(client, op_token):
    sid = (await ids_by_ext(client))['T-002']['id']
    r = await client.put(f'/api/admin/shelters/{sid}/operations', headers=H(op_token), json={'operating': 'open', 'available_now': 800, 'occupancy': 300})
    assert r.status_code == 200, r.text
    cap = (await client.get('/api/shelters/capacity', params={'ids': str(sid)})).json()['items'][0]
    assert cap['published']['value'] == 1000 and cap['field_verified']['value'] is None and cap['available_now']['value'] == 800
    assert cap['realtime_occupancy']['value'] == 300 and cap['realtime_occupancy']['measured_at'] and not cap['realtime_occupancy']['stale']
    assert cap['remaining'] == {'value': 500, 'basis': '현재 이용 가능 인원 − 실시간 입실 인원', 'as_of': cap['realtime_occupancy']['measured_at']}
    old = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    await client.put(f'/api/admin/shelters/{sid}/operations', headers=H(op_token), json={'occupancy': 100, 'occupancy_measured_at': old})
    cap = (await client.get('/api/shelters/capacity', params={'ids': str(sid)})).json()['items'][0]
    assert cap['realtime_occupancy']['stale'] and cap['remaining']['value'] is None and '갱신되지' in cap['remaining']['reason']
    await client.put(f'/api/admin/shelters/{sid}/operations', headers=H(op_token), json={'clear': ['occupancy']})
    cap = (await client.get('/api/shelters/capacity', params={'ids': str(sid)})).json()['items'][0]
    assert cap['realtime_occupancy']['provided'] is False and cap['remaining']['value'] is None
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'operating': 'open'})).json()['total'] == 1
    fut = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    assert (await client.put(f'/api/admin/shelters/{sid}/operations', headers=H(op_token), json={'occupancy': 1, 'occupancy_measured_at': fut})).status_code == 422
    hist = (await client.get(f'/api/admin/shelters/{sid}/history', headers=H(op_token))).json()
    assert [x['kind'] for x in hist['capacity_log']][:1] == ['occupancy'] and any(a['action'] == 'shelter_operations' for a in hist['audit'])


async def test_changes_review_and_resync_keeps_admin_values(client, admin_token, op_token):
    sid = (await ids_by_ext(client))['T-001']['id']
    r = await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token),
                          json={'changes': {'emergency_power': '있음', 'underground_floors': 2, 'capacity_verified': 9000}, 'evidence': '2026-10 현장조사', 'observed_on': '2026-10-20'})
    assert r.status_code == 200, r.text
    cids = r.json()['change_ids']
    bad = await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token), json={'changes': {'capacity_published': 1}, 'evidence': 'x y z'})
    assert bad.status_code == 422 and '현장 검증' in bad.json()['detail']
    assert (await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token), json={'changes': {'location': {'lat': 35.9, 'lon': 128.6}}, 'evidence': 'abc'})).status_code == 422
    assert (await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token), json={'changes': {'emergency_power': 'maybe'}, 'evidence': 'abc'})).status_code == 422
    # pending → not visible yet; the submitter cannot approve
    d = (await client.get(f'/api/shelters/{sid}')).json()
    assert {x['key']: x for x in d['fields']}['emergency_power']['display'] == '미확인'
    self_rv = await client.post('/api/admin/shelters/review', headers=H(op_token), json={'kind': 'change', 'id': cids[0], 'decision': 'approve'})
    assert self_rv.status_code == 403
    q = (await client.get('/api/admin/shelters/queue', headers=H(admin_token))).json()
    assert {x['id'] for x in q['items']['change']} >= set(cids)
    for cid in cids:
        assert (await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'change', 'id': cid, 'decision': 'approve'})).status_code == 200
    assert (await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'change', 'id': cids[0], 'decision': 'approve'})).status_code == 409
    d = (await client.get(f'/api/shelters/{sid}')).json()
    f = {x['key']: x for x in d['fields']}
    assert f['emergency_power']['display'] == '있음' and f['emergency_power']['origin'] == 'admin' and f['emergency_power']['evidence'] == '2026-10 현장조사'
    assert d['underground']['schematic']['floors'] == 2 and '실제 구조' in d['underground']['schematic']['note']
    assert d['capacity_info']['field_verified']['value'] == 9000 and d['capacity_info']['published']['value'] == 10000
    assert d['grade']['code'] == 'C'      # facility attributes never change the protection grade
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'emergency_power': 'true'})).json()['total'] == 1
    await client.post('/api/admin/shelters/sync', params={'source': 'mois_shelter_file'}, headers=H(op_token), files={'file': ('f.zip', make(changed={'T-001': {'name': '[합성] 반월당역 지하상가(갱신)'}}), 'application/zip')})
    d = (await client.get(f'/api/shelters/{sid}')).json()
    f = {x['key']: x for x in d['fields']}
    assert d['name'].endswith('(갱신)') and f['emergency_power']['display'] == '있음'
    # name correction keeps the published value visible next to the admin value
    cid = (await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token), json={'changes': {'manager_tel': '053-123-4567'}, 'evidence': '관리기관 확인'})).json()['change_ids'][0]
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'change', 'id': cid, 'decision': 'approve'})
    f = {x['key']: x for x in (await client.get(f'/api/shelters/{sid}')).json()['fields']}
    assert f['manager_tel']['value'] == '053-123-4567' and f['manager_tel']['public_value'] == '053-000-0000'
    hist = (await client.get(f'/api/admin/shelters/{sid}/history', headers=H(admin_token))).json()['audit']
    acts = [a['action'] for a in hist]
    assert 'shelter_change_propose' in acts and 'shelter_review_change' in acts


async def test_documents_drive_grade_and_stay_private(client, admin_token, op_token):
    sid = (await ids_by_ext(client))['T-004']['id']
    pdf = b'%PDF-1.4\n% synthetic test document\n%%EOF\n'
    up = await client.post(f'/api/admin/shelters/{sid}/documents', headers=H(op_token), files={'file': ('p.pdf', pdf, 'application/pdf')},
                           data={'kind': 'protection_partial', 'title': '[시험] 방호성능 일부 평가서', 'issuer': '시험기관', 'sensitivity': 'restricted'})
    assert up.status_code == 200, up.text
    did = up.json()['id']
    assert (await client.post(f'/api/admin/shelters/{sid}/documents', headers=H(op_token), files={'file': ('x.txt', b'hello', 'text/plain')},
                              data={'kind': 'other', 'title': 'tt', 'issuer': 'ii'})).status_code == 415
    assert (await client.get(f'/api/shelters/{sid}')).json()['grade']['code'] == 'C'     # pending documents do not count
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'document', 'id': did, 'decision': 'approve'})
    d = (await client.get(f'/api/shelters/{sid}')).json()
    assert d['grade']['code'] == 'B' and d['grade']['label'] == '일부 방호성능 자료 확보' and d['documents']['approved_count'] == 1
    assert d['documents']['public'] == [] and 'file_path' not in str(d['documents'])
    assert (await client.get('/api/shelters', params={'sido': '대구광역시', 'protection_checked': 'true'})).json()['total'] == 1
    full = await client.post(f'/api/admin/shelters/{sid}/documents', headers=H(op_token), files={'file': ('f.pdf', pdf + b'2', 'application/pdf')},
                             data={'kind': 'protection_full', 'title': '[시험] 방호성능 검증서', 'issuer': '시험기관', 'issued_on': '2026-09-01', 'sensitivity': 'public'})
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'document', 'id': full.json()['id'], 'decision': 'approve'})
    d = (await client.get(f'/api/shelters/{sid}')).json()
    assert d['grade']['code'] == 'A' and d['grade']['official_certification'] is False and '내부 검토' in d['grade']['protection_status']
    assert d['documents']['public'][0]['title'] == '[시험] 방호성능 검증서'
    dl = await client.get(f'/api/admin/shelters/documents/{did}/file', headers=H(admin_token))
    assert dl.status_code == 200 and dl.content == pdf
    assert (await client.get(f'/api/admin/shelters/documents/{did}/file')).status_code == 401
    # a rejected document does not count
    rej = await client.post(f'/api/admin/shelters/{sid}/documents', headers=H(op_token), files={'file': ('r.pdf', pdf + b'3', 'application/pdf')},
                            data={'kind': 'protection_full', 'title': 'rejected doc', 'issuer': 'x기관'})
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'document', 'id': rej.json()['id'], 'decision': 'reject', 'note': '근거 불충분'})
    other = (await ids_by_ext(client))['T-005']['id']
    assert (await client.get(f'/api/shelters/{other}')).json()['grade']['code'] == 'C'


async def test_photos_strip_exif_and_need_approval(client, admin_token, op_token):
    from PIL import Image
    sid = (await ids_by_ext(client))['T-005']['id']
    img = Image.new('RGB', (64, 48), (200, 50, 50))
    exif = Image.Exif()
    exif[0x010F] = 'TestCam'                      # Make
    exif[0x8825] = {2: (35.0, 51.0, 0.0)}        # GPSInfo
    buf = io.BytesIO()
    img.save(buf, 'JPEG', exif=exif)
    assert b'TestCam' in buf.getvalue()
    up = await client.post(f'/api/admin/shelters/{sid}/photos', headers=H(op_token), files={'file': ('p.jpg', buf.getvalue(), 'image/jpeg')},
                           data={'caption': '[시험] 출입구'})
    assert up.status_code == 200 and up.json()['exif_removed']
    pid = up.json()['id']
    assert (await client.get(f'/api/shelters/photos/{pid}')).status_code == 404       # pending
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'photo', 'id': pid, 'decision': 'approve'})
    r = await client.get(f'/api/shelters/photos/{pid}')
    assert r.status_code == 200 and b'TestCam' not in r.content and not Image.open(io.BytesIO(r.content)).getexif()
    assert (await client.get(f'/api/shelters/{sid}')).json()['photos'][0]['id'] == pid
    assert (await client.post(f'/api/admin/shelters/{sid}/photos', headers=H(op_token), files={'file': ('p.jpg', b'not an image', 'image/jpeg')})).status_code == 415


async def test_registration_entrances_models_and_rbac(client, admin_token, op_token):
    body = {'name': '[시험] 관리자 등록 대피시설', 'address_road': '대구광역시 동구 동대구로 1', 'lat': 35.8790, 'lon': 128.6280,
            'is_underground': True, 'evidence': '구청 공문 2026-123'}
    r = await client.post('/api/admin/shelters', headers=H(op_token), json=body)
    assert r.status_code == 200 and r.json()['publish_status'] == 'pending'
    sid = r.json()['id']
    assert (await client.get(f'/api/shelters/{sid}')).status_code == 404               # not public before approval
    assert (await client.get('/api/shelters', params={'q': '관리자 등록'})).json()['total'] == 0
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'facility', 'id': sid, 'decision': 'approve'})
    d = (await client.get(f'/api/shelters/{sid}')).json()
    assert d['grade']['code'] == 'U' and d['origin'] == 'admin' and d['provenance']['origin'] == 'admin'
    assert {x['key']: x for x in d['fields']}['name']['origin'] == 'admin'                # admin input is never labelled as public data
    # location change allowed for admin-registered facilities only, after review
    cid = (await client.post(f'/api/admin/shelters/{sid}/changes', headers=H(op_token), json={'changes': {'location': {'lat': 35.8800, 'lon': 128.6290}}, 'evidence': '현장 확인'})).json()['change_ids'][0]
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'change', 'id': cid, 'decision': 'approve'})
    d = (await client.get(f'/api/shelters/{sid}')).json()
    assert abs(d['lat'] - 35.88) < 1e-6
    # entrance: too far → refused; near → pending → approved and shown
    assert (await client.post(f'/api/admin/shelters/{sid}/entrances', headers=H(op_token), json={'label': 'far', 'lat': 36.5, 'lon': 128.6})).status_code == 422
    eid = (await client.post(f'/api/admin/shelters/{sid}/entrances', headers=H(op_token), json={'label': '1번 출입구', 'lat': 35.8801, 'lon': 128.6291, 'step_free': True})).json()['id']
    assert (await client.get(f'/api/shelters/{sid}')).json()['entrances'] == []
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'entrance', 'id': eid, 'decision': 'approve'})
    assert (await client.get(f'/api/shelters/{sid}')).json()['entrances'][0]['label'] == '1번 출입구'
    # models: internal protection drawings refused; unknown detail level refused; exterior accepted (pending)
    prov = {'producer': '시험', 'version': '1', 'verified_by': '시험기관', 'verified_on': '2026-10-01', 'license': 'CC BY 4.0'}
    m = {'format': 'glb', 'url': 'https://example.org/m.glb', 'detail_level': 'exterior', 'provenance': prov}
    assert (await client.post(f'/api/admin/shelters/{sid}/models', headers=H(op_token), json={**m, 'internal_protection_detail': True})).status_code == 422
    assert (await client.post(f'/api/admin/shelters/{sid}/models', headers=H(op_token), json={**m, 'detail_level': 'internal'})).status_code == 422
    mid = (await client.post(f'/api/admin/shelters/{sid}/models', headers=H(op_token), json=m)).json()['id']
    await client.post('/api/admin/shelters/review', headers=H(admin_token), json={'kind': 'model', 'id': mid, 'decision': 'approve'})
    assert (await client.get(f'/api/shelters/{sid}')).json()['models'][0]['detail_level'] == 'exterior'
    # RBAC: anonymous / viewer cannot use the admin API
    assert (await client.get('/api/admin/shelters/queue')).status_code == 401
    await client.post('/api/admin/users', headers=H(admin_token), json={'email': 'shv@test.local', 'password': 'Viewer-Pass-2026!', 'role': 'viewer'})
    vt = (await client.post('/api/auth/login', json={'email': 'shv@test.local', 'password': 'Viewer-Pass-2026!'})).json()['token']
    assert (await client.post('/api/admin/shelters', headers=H(vt), json=body)).status_code == 403
    ql = (await client.get('/api/admin/shelters/quality', headers=H(op_token), params={'code': 'capacity_vs_area'})).json()
    assert any(i['name'] == '[합성] 수성구청 지하' for i in ql['items']) and ql['total_facilities'] >= 7
    adm = (await client.get('/api/admin/shelters', headers=H(op_token), params={'origin': 'admin'})).json()
    assert adm['total'] == 1 and adm['items'][0]['publish_status'] == 'published'


def test_location_query_not_logged():
    import logging

    from app.main import _NoLocationInLogs
    rec = logging.LogRecord('uvicorn.access', logging.INFO, '', 0, '%s - "%s %s HTTP/%s" %d',
                            ('1.2.3.4', 'GET', '/api/shelters/nearby?lat=37.5&lon=127', '1.1', 200), None)
    _NoLocationInLogs().filter(rec)
    assert 'lat=' not in rec.getMessage()
