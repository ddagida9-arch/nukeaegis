"""Evacuation routing on a synthetic OSM road network: importer, both engines (pgRouting and Python), closures,
hazards, one-way, wheelchair, shelter status, protective-action policy (nuclear → shelter in place), privacy."""
import logging
import sys
from pathlib import Path

import pytest
from sqlalchemy import text

from app.evacuation import osm

sys.path.insert(0, str(Path(__file__).parent))
import evac_synth as S  # noqa: E402

H = lambda t: {'authorization': f'Bearer {t}'}  # noqa: E731


@pytest.fixture(scope='module')
def osm_file(tmp_path_factory):
    p = tmp_path_factory.mktemp('osm') / 'grid.osm'
    p.write_text(S.osm_xml(), encoding='utf-8')
    return p


def test_osm_parse_rules(osm_file):
    p = osm.parse(osm_file)
    by = {}
    for e in p.edges:
        by.setdefault(e.highway, []).append(e)
    assert len(by['residential']) == 5 * 5 + 6 * 5            # 5 E-W streets × 5 segments + 6 N-S × 5 (split at every crossing)
    assert all(e.oneway_car == 1 and e.maxspeed_kmh == 50 for e in by['primary'])
    assert all(not e.foot and e.car and e.oneway_car == 1 for e in by['motorway'])
    assert all(e.steps and e.foot and not e.car for e in by['steps'])
    assert all(e.bridge for e in by['footway'])
    assert p.data_timestamp.year == 2026 and p.bbox[0] == pytest.approx(S.LON0)
    assert osm.parse_maxspeed('30 mph') == pytest.approx(48.28, 0.01) and osm.parse_maxspeed('KR:urban') is None
    assert osm.access({'highway': 'service', 'access': 'private'}) == (False, False)
    assert osm.access({'highway': 'trunk', 'motorroad': 'yes'}) == (False, True)


def test_python_engine_oneway_and_steps(osm_file):
    from app.evacuation import graph as G
    p = osm.parse(osm_file)
    edges = [G.E(id=k, source=e.source, target=e.target, length_m=e.length_m, highway=e.highway, name=e.name, foot=e.foot, car=e.car,
                 oneway_car=e.oneway_car, maxspeed_kmh=e.maxspeed_kmh, bridge=e.bridge, tunnel=e.tunnel, steps=e.steps, surface=e.surface,
                 wheelchair=e.wheelchair, x1=e.coords[0][0], y1=e.coords[0][1], x2=e.coords[-1][0], y2=e.coords[-1][1], coords=[list(c) for c in e.coords])
             for k, e in enumerate(p.edges, start=1)]
    by = {e.id: e for e in edges}
    car = G.apply_costs(edges, 'car')
    west = G.py_astar(car, S.nid(4, 2), S.nid(1, 2), 30)                     # westbound on an eastbound one-way primary
    assert west and not any(by[eid].highway == 'primary' for _, eid, _ in west)
    east = G.py_astar(G.apply_costs(edges, 'car'), S.nid(1, 2), S.nid(4, 2), 30)
    assert [by[eid].highway for _, eid, _ in east] == ['primary'] * 3
    walk = G.py_astar(G.apply_costs(edges, 'walk'), S.nid(0, 0), S.nid(1, 1), 1.2)
    assert any(by[eid].steps for _, eid, _ in walk)                          # the stepped diagonal is the shortest on foot
    wc = G.py_astar(G.apply_costs(edges, 'wheelchair'), S.nid(0, 0), S.nid(1, 1), 0.8)
    assert wc and not any(by[eid].steps for _, eid, _ in wc)
    costs = G.py_dijkstra_costs(G.apply_costs(edges, 'walk'), S.nid(0, 0), {S.nid(5, 5)})
    manhattan = (5 * S.D * 89_200 + 5 * S.D * 111_200) / 1.2
    straight = osm.haversine(*S.ll(0, 0), *S.ll(5, 5)) / 1.2
    assert straight < costs[S.nid(5, 5)] < manhattan                        # uses the stepped diagonal, never shorter than a straight line


@pytest.fixture(scope='module')
async def net(client, admin_token, osm_file):
    r = await client.post('/api/evacuation/network', headers=H(admin_token), files={'file': ('grid.osm', osm_file.read_bytes())},
                          data={'source': '시험용 합성 도로망 (실제 도로 아님)'})
    assert r.status_code == 201, r.text
    from app.db import engine
    async with engine().begin() as c:
        sid = (await c.execute(text("SELECT id FROM data_sources WHERE key = 'shelter_api'"))).scalar_one()
        ids = {}
        for name, (i, j), cap in (('대피소 동북', (5, 5), 300), ('대피소 서북', (0, 5), 200), ('대피소 동남', (5, 0), 100)):
            x, y = S.ll(i, j)
            ids[name] = (await c.execute(text("""INSERT INTO shelters (source_id, external_id, name, geom, capacity, license)
                VALUES (:s, :e, :n, ST_SetSRID(ST_MakePoint(:x, :y), 4326)::geography, :c, 'test') RETURNING id"""),
                {'s': sid, 'e': f'evac-{name}', 'n': name, 'x': x + 0.0003, 'y': y, 'c': cap})).scalar_one()
    yield r.json(), ids
    async with engine().begin() as c:                                        # leave no test shelters for other modules
        await c.execute(text('DELETE FROM shelters WHERE id = ANY(:i)'), {'i': list(ids.values())})


def body(i, j, **kw):
    x, y = S.ll(i, j)
    return {'origin': {'lat': y + 0.00005, 'lon': x + 0.00005}, 'consent': True, **kw}


async def test_import_and_status(client, net):
    imp, _ = net
    assert imp['edges'] > 60 and imp['foot_edges'] < imp['edges']
    st = (await client.get('/api/evacuation/status')).json()
    assert st['pgrouting'] is True and st['imports'][0]['source'].startswith('시험용')


async def test_consent_and_privacy(client, net):
    b = body(0, 0)
    assert (await client.post('/api/evacuation/routes', json=b | {'consent': False})).status_code == 422
    r = (await client.post('/api/evacuation/routes', json=b)).json()
    assert '저장하지 않았습니다' in r['privacy']
    from app.main import _NoLocationInLogs
    rec = logging.LogRecord('uvicorn.access', logging.INFO, '', 0, '%s - "%s %s HTTP/%s" %d', ('1.2.3.4', 'GET', '/api/evacuation/shelters?lat=37.5&lon=127', '1.1', 200), None)
    _NoLocationInLogs().filter(rec)
    assert 'lat=' not in rec.getMessage()


async def test_walk_route_on_roads_and_engines_agree(client, net):
    from app.config import get_settings
    res = {}
    for eng in ('pgrouting', 'python'):
        get_settings().evac_engine = eng
        res[eng] = (await client.post('/api/evacuation/routes', json=body(1, 1))).json()
    get_settings().evac_engine = 'auto'
    a, b = res['pgrouting'], res['python']
    assert a['engine'] == 'pgrouting' and b['engine'] == 'python'
    assert a['policy']['mode'] == 'evacuate' and a['routes'][0]['kind'] == 'primary'
    assert [r['time_s'] for r in a['routes']] == [r['time_s'] for r in b['routes']]           # same costs from both engines
    assert {s['id']: s['time_s'] for s in a['shelters']} == {s['id']: s['time_s'] for s in b['shelters']}
    r = a['routes'][0]
    coords = r['road_geometry']['coordinates']
    assert len(coords) >= 3                                                                     # follows the street grid, not a straight line
    on_grid = lambda x, y: min(abs((x - S.LON0) / S.D - round((x - S.LON0) / S.D)), abs((y - S.LAT0) / S.D - round((y - S.LAT0) / S.D))) < 1e-6  # noqa: E731
    assert all(on_grid(x, y) for x, y in coords if (x, y) != (S.LON0 + 0.5 * S.D, S.LAT0 + 0.5 * S.D))
    assert r['distance_m'] > 0 and r['time_s'] == pytest.approx(r['distance_m'] / 1.2, rel=0.05)
    kinds = [x['kind'] for x in a['routes']]
    assert 'other_shelter' in kinds
    if 'alternative' in kinds:
        alt = next(x for x in a['routes'] if x['kind'] == 'alternative')
        assert alt['overlap_ratio'] < 0.85 and alt['edge_ids'] != r['edge_ids']
    assert a['freshness']['road_network']['source'].startswith('시험용') and a['freshness']['congestion']['connected'] is False
    items = {u['item'] for u in a['uncertainty']}
    assert {'공식 통제정보', '위험지역 정보'} <= items                                            # nothing recorded ≠ safe
    assert a['explanation']['source'] == 'rule' and a['explanation']['lines']


async def test_closure_avoided_and_recalculate(client, net, admin_token):
    first = (await client.post('/api/evacuation/routes', json=body(1, 1))).json()
    r0 = first['routes'][0]
    c0 = r0['road_geometry']['coordinates']
    # close the first road segment of the primary route (official)
    mid = [(c0[0][0] + c0[1][0]) / 2, (c0[0][1] + c0[1][1]) / 2]
    line = {'type': 'LineString', 'coordinates': [[mid[0] - 0.0002, mid[1] - 0.0002], [mid[0] + 0.0002, mid[1] + 0.0002]]}
    bad = await client.post('/api/evacuation/road-closures', headers=H(admin_token), json={'geometry': line, 'reason': 'x', 'issuer': 'y'})
    assert bad.status_code == 422                                                               # 'official' must be stated
    ok = await client.post('/api/evacuation/road-closures', headers=H(admin_token),
                           json={'geometry': line, 'reason': '시험 통제', 'issuer': '시험 경찰서', 'official': True})
    assert ok.status_code == 201
    rc = (await client.post('/api/evacuation/recalculate', json=body(1, 1) | {'shelter_id': r0['shelter_id'], 'previous_edge_ids': r0['edge_ids']})).json()
    assert rc['previous_route']['now_blocked_edges'] >= 1 and rc['previous_route']['changed']
    assert not set(rc['routes'][0]['edge_ids']) & set(r0['edge_ids'][:1])
    gj = (await client.get('/api/evacuation/road-closures', params={'bbox': '127.89,36.89,127.92,36.92'})).json()
    assert gj['type'] == 'FeatureCollection' and gj['official'] == 1 and '간주하지 않습니다' in gj['note']
    assert (await client.post(f"/api/evacuation/road-closures/{ok.json()['id']}/end", headers=H(admin_token))).json()['ok']


async def test_hazards_avoid_and_caution(client, net, admin_token):
    x, y = S.ll(2, 2)
    box = lambda x0, y0, x1, y1: {'type': 'Polygon', 'coordinates': [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]}  # noqa: E731
    # verified avoid hazard over the whole middle of the grid
    hz = await client.post('/api/evacuation/hazards', headers=H(admin_token), json={
        'geometry': box(x - 0.0005, y - 0.0005, x + 0.0005, y + 0.0005), 'kind': 'flood', 'severity': 'avoid', 'title': '시험 침수', 'issuer': '시험 구청', 'verified': True})
    assert hz.status_code == 201
    r = (await client.post('/api/evacuation/routes', json=body(1, 2))).json()
    hz_node_xy = S.ll(2, 2)
    for rt in r['routes']:
        assert hz_node_xy not in [tuple(p) for p in rt['road_geometry']['coordinates']]
    # unverified report → caution (penalised + flagged), never silently ignored
    x5, y5 = S.ll(1, 5)
    await client.post('/api/evacuation/hazards', headers=H(admin_token), json={
        'geometry': box(x5 - 0.0025, y5 - 0.0025, x5 + 0.0025, y5 + 0.0025), 'kind': 'fire', 'severity': 'avoid', 'title': '미확인 화재 신고', 'issuer': '시민 신고', 'verified': False})
    r2 = (await client.post('/api/evacuation/routes', json=body(1, 5))).json()
    crossed = [h['title'] for rt in r2['routes'] for h in rt['hazards_crossed']]
    gh = (await client.get('/api/evacuation/hazards', params={'bbox': '127.89,36.89,127.92,36.92'})).json()
    assert gh['count'] == 2 and gh['verified'] == 1
    assert '미확인 화재 신고' in crossed                                                       # unverified → caution, flagged on the route
    assert any(u['item'] == '주의 구간 통과' for u in r2['uncertainty'])
    for f in gh['features']:
        await client.post(f"/api/evacuation/hazards/{f['properties']['id']}/end", headers=H(admin_token))


async def test_car_oneway_and_wheelchair_steps(client, net):
    # car from (4,2) to the north-west: may not drive west on the eastbound primary road
    car = (await client.post('/api/evacuation/routes', json=body(3, 2, profile='car'))).json()
    assert car['routes'], car.get('error')
    row2 = S.LAT0 + 2 * S.D
    for rt in car['routes']:
        c = rt['road_geometry']['coordinates']
        for (xa, ya), (xb, yb) in zip(c, c[1:]):
            if abs(ya - row2) < 1e-9 and abs(yb - row2) < 1e-9:
                assert xb > xa                                                              # primary road driven eastbound only
    walk_steps = (await client.post('/api/evacuation/routes', json=body(0, 0))).json()
    wc = (await client.post('/api/evacuation/routes', json=body(0, 0, profile='wheelchair'))).json()
    assert all(r['steps'] == 0 for r in wc['routes'])
    assert any(u['item'] == '보행 속도' for u in wc['uncertainty'])
    assert any(u['item'] == '교통 혼잡' for u in car['uncertainty'])
    assert walk_steps['routes'][0]['time_s'] <= wc['routes'][0]['time_s']


async def test_shelter_status_capacity(client, net, admin_token):
    _, ids = net
    near = (await client.post('/api/evacuation/routes', json=body(5, 4))).json()
    target = near['routes'][0]['shelter_id']
    await client.put(f'/api/evacuation/shelters/{target}/status', headers=H(admin_token), json={'operating': 'open', 'occupancy': 999, 'reported_by': '시험 관리자'})
    r = (await client.post('/api/evacuation/routes', json=body(5, 4) | {'shelter_id': target})).json()
    assert r['routes'][0]['shelter_id'] != target and 'rerouted' in r
    full = next(s for s in r['shelters'] if s['id'] == target)
    assert not full['available'] and '수용 인원 초과' in full['unavailable_reasons']
    await client.put(f'/api/evacuation/shelters/{target}/status', headers=H(admin_token), json={'operating': 'closed', 'reported_by': '시험 관리자'})
    r2 = (await client.post('/api/evacuation/routes', json=body(5, 4))).json()
    assert all(rt['shelter_id'] != target for rt in r2['routes'])
    await client.put(f'/api/evacuation/shelters/{target}/status', headers=H(admin_token), json={'operating': 'open', 'occupancy': 10, 'reported_by': '시험 관리자'})
    r3 = (await client.post('/api/evacuation/routes', json=body(5, 4))).json()
    s3 = next(s for s in r3['shelters'] if s['id'] == target)
    assert s3['available'] and s3['remaining'] == 290 and '운영 상태 미확인' not in s3['notes']
    lst = (await client.get('/api/evacuation/shelters', params={'lat': S.LAT0, 'lon': S.LON0, 'radius_km': 3})).json()
    assert lst['count'] == 3 and all('핵·방사선 방호성능 미확인' in ' '.join(s['notes']) for s in lst['items'])


async def test_nuclear_shelter_in_place_policy(client, net, admin_token):
    r = (await client.post('/api/evacuation/routes', json=body(1, 1, incident='nuclear'))).json()
    assert r['policy']['mode'] == 'shelter_in_place' and r['routes'] == [] and r['shelters'] == []
    assert r['policy']['guidance']['actions'] and any('들어가기' in x for x in r['policy']['reasons'])
    assert any(c['tel'] == '119' for c in r['emergency_contacts'] if 'tel' in c)
    ev = (await client.post('/api/evacuation/routes', json=body(1, 1, incident='nuclear', official_instruction='evacuate'))).json()
    assert ev['policy']['mode'] == 'evacuate' and ev['routes'] and ev['policy']['warnings']
    sip = (await client.post('/api/evacuation/routes', json=body(1, 1, incident='flood', official_instruction='shelter_in_place'))).json()
    assert sip['routes'] == []
    # an open official radiation alert at the location forces shelter-in-place unless an evacuation order is confirmed
    await client.post('/api/radiation/alerts/official', headers=H(admin_token), json={
        'title': '시험 방사선 경보', 'issuer': '시험 기관', 'source_url': 'https://example.org/evac-test', 'severity': 'severe'})
    g = (await client.post('/api/evacuation/routes', json=body(1, 1))).json()
    assert g['policy']['mode'] == 'shelter_in_place' and g['policy']['official_alerts']
    from app.db import engine
    async with engine().begin() as c:
        await c.execute(text("UPDATE rad_alerts SET resolved_at = now() WHERE title = '시험 방사선 경보'"))


async def test_no_network_no_straight_line(client, net):
    r = (await client.post('/api/evacuation/routes', json={'origin': {'lat': 35.0, 'lon': 129.0}, 'consent': True})).json()
    assert r['routes'] == [] and (r.get('error', {}).get('code') in ('no_road_network', 'no_route'))
    assert '직선' in r['error']['message'] or '경로' in r['error']['message']
