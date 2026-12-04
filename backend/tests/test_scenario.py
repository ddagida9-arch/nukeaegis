"""Education scenarios and external model-output adapters (GeoJSON / KML / 3D Tiles) with provenance + review."""
import io
import json
import zipfile

import pytest

from app.scenario import adapters as ad

from .conftest import fx

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731
PROV = {
    'model_name': 'TEST-MODEL', 'model_version': '0.0-test', 'organization': 'Unit test (not a real model)',
    'source_url': 'https://example.org/test-model', 'license': 'CC0 test fixture',
    'assumptions': ['adapter test only'], 'limitations': ['geometry has no physical meaning'],
    'uncertainty': 'not applicable — format test',
}


# ------------------------------------------------------------------ pure adapters
def test_provenance_requires_every_item():
    with pytest.raises(ad.AdapterError) as e:
        ad.validate_provenance({'model_name': 'X'})
    msg = ' '.join(e.value.errors)
    for k in ('model_version', 'organization', 'source_url', 'license', 'assumptions', 'limitations', 'uncertainty'):
        assert k in msg
    with pytest.raises(ad.AdapterError):
        ad.validate_provenance(PROV | {'source_url': 'javascript:alert(1)'})
    p = ad.validate_provenance(PROV | {'uncertainty': {'description': 'x', 'range': '±10%', 'evil': 1}})
    assert p['uncertainty'] == {'description': 'x', 'range': '±10%'}


def test_geojson_normalisation_and_errors():
    fc, warns = ad.normalize_geojson(json.loads(fx('model_output_sample.geojson')))
    assert len(fc['features']) == 2 and 'crs' not in fc
    ring = fc['features'][0]['geometry']['coordinates'][0]
    assert ring[0] == ring[-1] and len(ring) == 5                                  # auto-closed
    assert any('closed automatically' in w for w in warns) and any('crs' in w for w in warns)
    assert fc['features'][1]['properties']['nested'] == '{"a": 1}'                  # flattened
    assert ad.bbox(fc) == (126.5, 35.78, 126.7, 35.85)
    with pytest.raises(ad.AdapterError, match='lon, lat'):
        ad.normalize_geojson({'type': 'Point', 'coordinates': [37.5, 127.0]})        # swapped order → lat 127 out of range
    with pytest.raises(ad.AdapterError, match='WGS 84'):
        ad.normalize_geojson({'type': 'FeatureCollection', 'crs': {'type': 'name', 'properties': {'name': 'EPSG:5179'}}, 'features': []})
    with pytest.raises(ad.AdapterError, match='geometry type'):
        ad.normalize_geojson({'type': 'Feature', 'properties': {}, 'geometry': {'type': 'GeometryCollection', 'geometries': []}})
    with pytest.raises(ad.AdapterError, match='4 positions'):
        ad.normalize_geojson({'type': 'Polygon', 'coordinates': [[[0, 0], [1, 1]]]})


def test_kml_and_kmz_and_xml_bomb():
    fc, _ = ad.kml_to_geojson(fx('model_output_sample.kml'), 'contours.kml')
    kinds = [f['geometry']['type'] for f in fc['features']]
    assert kinds == ['Polygon', 'LineString', 'Point']
    p0 = fc['features'][0]['properties']
    assert p0['label'] == 'Contour 1 (test)' and p0['threshold'] == 'T1' and '<b>' not in p0['description']
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr('doc.kml', fx('model_output_sample.kml'))
    fc2, _ = ad.kml_to_geojson(buf.getvalue(), 'x.kmz')
    assert fc2 == fc
    bomb = b'<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><kml><Placemark><name>&b;</name></Placemark></kml>'
    with pytest.raises(ad.AdapterError, match='invalid KML'):
        ad.kml_to_geojson(bomb)
    with pytest.raises(ad.AdapterError, match='no Placemark'):
        ad.kml_to_geojson(b'<kml xmlns="http://www.opengis.net/kml/2.2"><Document/></kml>')


def test_tileset_validation():
    ts = {'asset': {'version': '1.1'}, 'geometricError': 500,
          'root': {'boundingVolume': {'region': [2.2087, 0.6245, 2.2100, 0.6250, 0, 300]}, 'geometricError': 100, 'refine': 'ADD'}}
    m = ad.validate_tileset('https://tiles.example.org/a/tileset.json', ts)
    assert m['asset_version'] == '1.1' and round(m['bbox'][0], 2) == 126.55
    with pytest.raises(ad.AdapterError) as e:
        ad.validate_tileset('http://insecure/tileset.json', {'asset': {'version': '2.0'}, 'root': {}})
    assert len(e.value.errors) >= 4


# ------------------------------------------------------------------ API
@pytest.fixture(scope='module')
async def operator_token(client, admin_token):
    r = await client.post('/api/admin/users', headers=H(admin_token), json={'email': 'op@test.local', 'password': 'Operator-Pass-2026!', 'display_name': 'op', 'role': 'operator'})
    assert r.status_code in (200, 409), r.text
    r = await client.post('/api/auth/login', json={'email': 'op@test.local', 'password': 'Operator-Pass-2026!'})
    return r.json()['token']


async def test_reference_and_presets(client):
    ref = (await client.get('/api/scenario/reference')).json()
    srcs = ref['sources']
    assert {c['id'] for c in ref['concepts']} == {'thermal', 'blast', 'initial_radiation', 'fallout', 'building_protection', 'indoor_outdoor'}
    for block in ref['concepts'] + ref['timeline']:                                # every statement cites a known source
        refs = [r['src'] if isinstance(r, dict) else r for r in block['refs']]
        assert refs and all(r in srcs for r in refs)
    assert all(s['url'].startswith('https://') for s in srcs.values())
    sc = (await client.get('/api/scenarios')).json()
    assert sc['count'] >= 4 and all(s['is_preset'] and s['status'] == 'published' for s in sc['items'])
    assert '시각 연출' in sc['disclaimer']['ko']
    one = (await client.get('/api/scenarios/edu-air-day')).json()
    assert one['settings']['location']['virtual_city'] is True and one['settings']['visual_class'] in ('S', 'M', 'L')
    for s in sc['items']:                                                         # scenarios carry no damage numbers
        assert not any(k in json.dumps(s['settings']) for k in ('radius', 'kt', 'yield', 'psi', 'dose'))
    lay = (await client.get('/api/scenarios/edu-air-day/layers')).json()
    assert lay['count'] == 0 and '표시하지 않습니다' in lay['empty_note_ko']


async def test_scenario_crud_permissions(client, admin_token, operator_token):
    body = {'slug': 'test-drill', 'title_ko': '훈련', 'settings': {'location': {'lat': 35.8, 'lon': 126.6}, 'burst': 'surface'}}
    assert (await client.post('/api/scenarios', json=body)).status_code == 401
    assert (await client.post('/api/scenarios', json=body | {'settings': body['settings'] | {'yield_kt': 20}}, headers=H(operator_token))).status_code == 422
    r = await client.post('/api/scenarios', json=body, headers=H(operator_token))
    assert r.status_code == 201
    sid = r.json()['id']
    assert (await client.get('/api/scenarios/test-drill')).status_code == 404               # draft hidden from public
    assert (await client.patch(f'/api/scenarios/{sid}', json={'status': 'published'}, headers=H(operator_token))).json()['ok']
    assert (await client.get('/api/scenarios/test-drill')).status_code == 200
    preset = (await client.get('/api/scenarios/edu-air-day')).json()['id']
    assert (await client.patch(f'/api/scenarios/{preset}', json={'title_ko': 'x'}, headers=H(operator_token))).status_code == 403
    assert (await client.delete(f'/api/scenarios/{preset}', headers=H(admin_token))).status_code == 409
    assert (await client.delete(f'/api/scenarios/{sid}', headers=H(operator_token))).status_code == 403
    assert (await client.delete(f'/api/scenarios/{sid}', headers=H(admin_token))).json()['ok']


async def test_model_output_upload_review_flow(client, admin_token, operator_token):
    sid = (await client.get('/api/scenarios/edu-surface-night-fallout')).json()['id']
    gj = json.loads(fx('model_output_sample.geojson'))
    bad = await client.post('/api/model-outputs', headers=H(operator_token),
                            json={'title': 't', 'layer_kind': 'fallout', 'scenario_id': sid, 'provenance': {'model_name': 'X'}, 'geojson': gj})
    assert bad.status_code == 422 and any('uncertainty' in e for e in bad.json()['detail']['errors'])
    assert (await client.post('/api/model-outputs', json={'title': 't', 'layer_kind': 'fallout', 'provenance': PROV, 'geojson': gj})).status_code == 401
    r = await client.post('/api/model-outputs', headers=H(operator_token),
                          json={'title': 'format test', 'layer_kind': 'fallout', 'scenario_id': sid, 'provenance': PROV, 'geojson': gj})
    assert r.status_code == 201, r.text
    oid = r.json()['id']
    assert r.json()['review_status'] == 'pending' and r.json()['warnings']
    dup = await client.post('/api/model-outputs', headers=H(operator_token),
                            json={'title': 'again', 'layer_kind': 'fallout', 'scenario_id': sid, 'provenance': PROV, 'geojson': gj})
    assert dup.status_code == 409
    # not public before review
    assert (await client.get(f'/api/model-outputs/{oid}/geojson')).status_code == 404
    assert (await client.get('/api/scenarios/edu-surface-night-fallout/layers')).json()['count'] == 0
    assert (await client.get('/api/model-outputs', params={'status': 'pending'})).status_code == 403
    assert (await client.get('/api/model-outputs', params={'status': 'pending'}, headers=H(operator_token))).json()['count'] == 1
    # operator cannot review
    assert (await client.post(f'/api/model-outputs/{oid}/review', json={'decision': 'approve'}, headers=H(operator_token))).status_code == 403
    rv = await client.post(f'/api/model-outputs/{oid}/review', json={'decision': 'approve', 'note': 'provenance checked'}, headers=H(admin_token))
    assert rv.json()['review_status'] == 'approved'
    lay = (await client.get('/api/scenarios/edu-surface-night-fallout/layers')).json()
    assert lay['count'] == 1 and lay['items'][0]['kind'] == 'model_output' and '시각 연출 아님' in lay['items'][0]['label_ko']
    assert lay['items'][0]['provenance']['model_version'] == '0.0-test' and lay['items'][0]['bbox'][0] == 126.5
    g = (await client.get(f'/api/model-outputs/{oid}/geojson')).json()
    assert g['type'] == 'FeatureCollection' and g['k_global']['provenance']['limitations'] and len(g['features']) == 2
    # self-review is blocked: an admin-uploaded layer needs another admin
    r2 = await client.post('/api/model-outputs', headers=H(admin_token),
                           json={'title': '3d', 'layer_kind': 'building_protection', 'scenario_id': sid, 'provenance': PROV, 'format': '3dtiles',
                                 'tileset_url': 'https://tiles.example.org/b/tileset.json',
                                 'tileset': {'asset': {'version': '1.0'}, 'geometricError': 10, 'root': {'boundingVolume': {'sphere': [0, 0, 0, 100]}, 'geometricError': 1}}})
    assert r2.status_code == 201, r2.text
    assert (await client.post(f"/api/model-outputs/{r2.json()['id']}/review", json={'decision': 'approve'}, headers=H(admin_token))).status_code == 403
    assert (await client.post(f"/api/model-outputs/{r2.json()['id']}/review", json={'decision': 'reject', 'note': 'no'}, headers=H(admin_token))).json()['review_status'] == 'rejected'
    audit = (await client.get('/api/admin/audit', headers=H(admin_token))).json()
    acts = {a['action'] for a in (audit['items'] if isinstance(audit, dict) else audit)}
    assert {'model_output_upload', 'model_output_approved', 'model_output_rejected'} <= acts


async def test_kml_upload_endpoint(client, operator_token):
    meta = {'title': 'kml format test', 'layer_kind': 'fallout', 'provenance': PROV}
    r = await client.post('/api/model-outputs/kml', headers=H(operator_token),
                          files={'file': ('contours.kml', fx('model_output_sample.kml'), 'application/vnd.google-earth.kml+xml')}, data={'meta': json.dumps(meta)})
    assert r.status_code == 201, r.text
    assert r.json()['feature_count'] == 3
    o = (await client.get(f"/api/model-outputs/{r.json()['id']}", headers=H(operator_token))).json()
    assert o['provenance']['input_format'] == 'KML' and o['review_status'] == 'pending'
    bad = await client.post('/api/model-outputs/kml', headers=H(operator_token),
                            files={'file': ('x.kml', b'<kml><Document/></kml>', 'text/xml')}, data={'meta': json.dumps(meta | {'title': 'empty'})})
    assert bad.status_code == 422
