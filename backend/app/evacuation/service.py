"""Evacuation route planning on the road network (no straight-line guidance).

Order of decisions
  1. protective-action policy (official instruction / incident type / official alerts) — may forbid routes
  2. candidate shelters near the user with operating status, occupancy and accessibility
  3. load the road graph around the user with closures and hazards for the travel profile
  4. travel times to every candidate (Dijkstra one-to-many), choose the best available shelter
  5. primary route (A*), alternative route (A* with a penalty on the primary's edges), route to the next shelter
  6. per-route risk facts, data freshness and explicit uncertainty
User coordinates are used only for this computation and are not stored or logged.
"""
from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from . import graph as G
from . import policy
from .osm import haversine

RADIUS_KM = {'walk': 3.0, 'elderly': 2.0, 'wheelchair': 2.0, 'car': 15.0}
CONNECT_MPS = {'walk': 1.2, 'elderly': 0.9, 'wheelchair': 0.8, 'car': 1.2}   # leg between the point and the road network (on foot)
UNKNOWN_STATUS_FACTOR = 1.15
UNKNOWN_CAPACITY_FACTOR = 1.10
FAR_SNAP_M = 300.0


class NoNetwork(Exception):
    pass


def _bbox(lat: float, lon: float, km: float) -> tuple[float, float, float, float]:
    dlat = km / 111.32
    dlon = km / (111.32 * max(0.2, math.cos(math.radians(lat))))
    return lon - dlon, lat - dlat, lon + dlon, lat + dlat


async def shelters_near(c: AsyncConnection, lat: float, lon: float, km: float, profile: str, limit: int = 25) -> list[dict[str, Any]]:
    rs = await c.execute(text("""
        SELECT s.id, s.name, s.facility_type, s.address_road, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon, s.capacity,
               s.is_underground, s.open_status, s.accessibility, s.protection_class, s.protection_verified, s.data_date, s.collected_at, s.license,
               st.operating, st.occupancy, st.capacity_override,
               coalesce((s.admin_attrs->'accessible'->>'value')::boolean, st.accessible) AS accessible, st.reported_by, st.updated_at AS status_updated_at,
               s.mgmt_grade,
               ST_Distance(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) AS straight_m
        FROM shelters s LEFT JOIN shelter_status st ON st.shelter_id = s.id
        WHERE s.geom IS NOT NULL AND s.publish_status = 'published' AND ST_DWithin(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r)
        ORDER BY straight_m LIMIT :lim"""), {'lat': lat, 'lon': lon, 'r': km * 1000, 'lim': limit})
    out = []
    for r in rs:
        s = dict(r._mapping)
        cap = s['capacity_override'] or s['capacity']
        s['capacity_effective'] = cap
        reasons = []
        if s['operating'] == 'closed':
            reasons.append('운영 중단')
        if s['operating'] == 'full' or (cap and s['occupancy'] is not None and s['occupancy'] >= cap):
            reasons.append('수용 인원 초과')
        if profile == 'wheelchair' and s['accessible'] is False:
            reasons.append('휠체어 접근 불가로 보고됨')
        s['available'] = not reasons
        s['unavailable_reasons'] = reasons
        s['status_known'] = s['operating'] in ('open', 'closed', 'full')
        s['capacity_known'] = bool(cap) and s['occupancy'] is not None
        s['remaining'] = (cap - s['occupancy']) if cap and s['occupancy'] is not None else None
        notes = []
        if not s['status_known']:
            notes.append('운영 상태 미확인')
        if not s['capacity_known']:
            notes.append('현재 수용 인원 미확인' if cap else '수용 정원 정보 없음')
        if profile == 'wheelchair' and s['accessible'] is None:
            notes.append('휠체어 접근성 미확인')
        if s['protection_class'] == 'A' or not s['protection_verified']:
            notes.append('핵·방사선 방호성능 미확인 (일반 민방위 대피시설)')
        s['notes'] = notes
        out.append(s)
    return out


def _snap(edges: list[G.E], lat: float, lon: float) -> tuple[int | None, float, tuple[float, float] | None]:
    best, bd, bxy = None, math.inf, None
    for e in edges:
        if e.cost < 0 and e.reverse_cost < 0:
            continue
        for n, x, y in ((e.source, e.x1, e.y1), (e.target, e.x2, e.y2)):
            d = haversine(lon, lat, x, y)
            if d < bd:
                best, bd, bxy = n, d, (x, y)
    return best, bd, bxy


async def _path(c: AsyncConnection, engine: str, edges: list[G.E], s: int, t: int, profile: str) -> list[tuple[int, int, bool]] | None:
    vmax = max(G.CAR_KMH.values()) / 3.6 if profile == 'car' else G.WALK_MPS.get(profile, 1.2)
    if engine == 'pgrouting':
        return await G.pg_astar(c, edges, s, t, max_speed_mps=vmax)
    return G.py_astar(edges, s, t, vmax)


def _route(path: list[tuple[int, int, bool]], edges_by_id: dict[int, G.E], hz_titles: dict[int, str], origin: tuple[float, float],
           o_snap: tuple[float, float], dest: tuple[float, float], d_snap: tuple[float, float], profile: str, kind: str) -> dict[str, Any]:
    coords: list[list[float]] = []
    dist = time = 0.0
    bridges = tunnels = steps = 0
    caution: set[int] = set()
    names: dict[str, float] = {}
    edge_ids = []
    for _, eid, fw in path:
        e = edges_by_id[eid]
        pts = e.coords if fw else e.coords[::-1]
        coords.extend(pts if not coords else pts[1:])
        dist += e.length_m
        time += G.edge_time(e, profile)  # type: ignore[arg-type]
        bridges += e.bridge
        tunnels += e.tunnel
        steps += e.steps
        caution.update(e.hz_caution)
        if e.name:
            names[e.name] = names.get(e.name, 0) + e.length_m
        edge_ids.append(eid)
    leg_o = haversine(*origin, *o_snap)
    leg_d = haversine(*d_snap, *dest)
    leg_t = (leg_o + leg_d) / CONNECT_MPS[profile]
    return {
        'kind': kind, 'distance_m': round(dist + leg_o + leg_d), 'time_s': round(time + leg_t), 'road_distance_m': round(dist),
        'connector_m': {'origin': round(leg_o), 'shelter': round(leg_d)},
        'geometry': {'type': 'LineString', 'coordinates': [list(origin)] + coords + [list(dest)]},
        'road_geometry': {'type': 'LineString', 'coordinates': coords},
        'edge_ids': edge_ids, 'bridges': bridges, 'tunnels': tunnels, 'steps': steps,
        'hazards_crossed': [{'id': h, 'title': hz_titles.get(h, f'#{h}')} for h in sorted(caution)],
        'main_roads': [n for n, _ in sorted(names.items(), key=lambda x: -x[1])[:4]],
    }


async def freshness(c: AsyncConnection, bbox: tuple[float, float, float, float]) -> dict[str, Any]:
    p = dict(zip('wsen', bbox))
    net = (await c.execute(text("""SELECT source, license, imported_at, data_timestamp, is_sample FROM road_imports
        WHERE active AND ST_Intersects(geom_bbox, ST_MakeEnvelope(:w, :s, :e, :n, 4326)) ORDER BY imported_at DESC LIMIT 1"""), p)).first()
    cl = (await c.execute(text("""SELECT count(*) FILTER (WHERE valid_to IS NULL OR valid_to > now()) AS active, count(*) FILTER (WHERE official) AS official,
        max(updated_at) AS last FROM evac_closures WHERE ST_Intersects(geom, ST_MakeEnvelope(:w, :s, :e, :n, 4326))"""), p)).first()
    hz = (await c.execute(text("""SELECT count(*) FILTER (WHERE valid_to IS NULL OR valid_to > now()) AS active, count(*) FILTER (WHERE verified) AS verified,
        max(updated_at) AS last FROM evac_hazards WHERE ST_Intersects(geom, ST_MakeEnvelope(:w, :s, :e, :n, 4326))"""), p)).first()
    sh = (await c.execute(text("""SELECT max(collected_at) AS collected, max(data_date) AS data_date, max(st.updated_at) AS status
        FROM shelters s LEFT JOIN shelter_status st ON st.shelter_id = s.id
        WHERE ST_Intersects(s.geom::geometry, ST_MakeEnvelope(:w, :s, :e, :n, 4326))"""), p)).first()
    return {
        'road_network': dict(net._mapping) if net else None,
        'closures': {'active': cl.active, 'official': cl.official, 'last_update': cl.last},
        'hazards': {'active': hz.active, 'verified': hz.verified, 'last_update': hz.last},
        'shelters': {'collected_at': sh.collected, 'data_date': sh.data_date, 'status_last_update': sh.status},
        'congestion': {'connected': False, 'note': '실시간 교통 혼잡도는 연동되지 않았습니다 (도로 등급별 평균 속도 가정).'},
        'generated_at': datetime.now(timezone.utc),
    }


def uncertainty(fr: dict[str, Any], profile: str, routes: list[dict[str, Any]], o_snap_m: float) -> list[dict[str, str]]:
    now = datetime.now(timezone.utc)
    u = []
    last_cl = fr['closures']['last_update']
    if not fr['closures']['official'] or not last_cl or (now - last_cl).total_seconds() > 6 * 3600:
        u.append({'level': 'high', 'item': '공식 통제정보', 'text': '이 지역에서 최근 6시간 안에 갱신된 공식 통제정보가 없습니다. 통제정보가 없다는 것이 통행이 안전하다는 뜻은 아닙니다. 현장 통제와 경찰·지자체 안내를 따르세요.'})
    if not fr['hazards']['verified']:
        u.append({'level': 'high', 'item': '위험지역 정보', 'text': '검증된 위험지역 정보가 이 지역에 없습니다. 침수·붕괴·화재 지점이 경로에 있을 수 있습니다.'})
    if profile == 'car':
        u.append({'level': 'medium', 'item': '교통 혼잡', 'text': fr['congestion']['note'] + ' 실제 이동 시간은 더 길 수 있습니다.'})
    else:
        u.append({'level': 'low', 'item': '보행 속도', 'text': f"보행 속도 {G.WALK_MPS[profile]} m/s를 가정한 추정 시간입니다."})
    net = fr['road_network']
    if net:
        u.append({'level': 'medium', 'item': '도로망 자료', 'text': f"OpenStreetMap 기반 도로망입니다 (출처: {net['source']}). 보도·통로·출입 제한이 누락되거나 실제와 다를 수 있습니다."})
    if o_snap_m > FAR_SNAP_M:
        u.append({'level': 'medium', 'item': '출발 위치', 'text': f'현재 위치에서 가장 가까운 도로까지 약 {round(o_snap_m)} m입니다. 그 구간은 도로망 밖이라 경로를 확인할 수 없습니다.'})
    if any(r['hazards_crossed'] for r in routes):
        u.append({'level': 'high', 'item': '주의 구간 통과', 'text': '추천 경로가 주의 등급 위험지역이나 검증되지 않은 위험 신고 구역을 지납니다. 대체 경로를 함께 확인하세요.'})
    return u


async def plan(c: AsyncConnection, *, lat: float, lon: float, profile: G.Profile, incident: policy.Incident, instruction: policy.Instruction,
               shelter_id: int | None = None, prev_edge_ids: list[int] | None = None, max_km: float | None = None) -> dict[str, Any]:
    decision = await policy.decide(c, lat, lon, incident, instruction)
    base: dict[str, Any] = {'policy': decision, 'profile': profile, 'incident': incident, 'routes': [], 'shelters': [], 'engine': None}
    km = min(max_km or RADIUS_KM[profile], 30.0)
    bbox = _bbox(lat, lon, km * 1.25)
    base['freshness'] = await freshness(c, bbox)
    if not decision['routes_allowed']:
        base['emergency_contacts'] = CONTACTS
        return base
    shelters = await shelters_near(c, lat, lon, km, profile)
    base['shelters'] = shelters
    edges = G.apply_costs(await G.load(c, bbox, profile), profile)
    if not edges:
        base['error'] = {'code': 'no_road_network', 'message': '이 지역의 도로망 자료가 없어 경로를 계산할 수 없습니다. 직선 방향 안내는 하지 않습니다. 공식 안내와 현장 표지를 따르세요.'}
        base['uncertainty'] = uncertainty(base['freshness'], profile, [], 0)
        return base
    engine = get_settings().evac_engine
    if engine == 'auto':
        engine = 'pgrouting' if await G.has_pgrouting(c) else 'python'
    base['engine'] = engine
    o_node, o_snap_m, o_xy = _snap(edges, lat, lon)
    snaps: dict[int, tuple[int, float, tuple[float, float]]] = {}
    for s in shelters:
        n, d, xy = _snap(edges, s['lat'], s['lon'])
        if n is not None:
            snaps[s['id']] = (n, d, xy)
    targets = {v[0] for v in snaps.values()}
    costs = await (G.pg_dijkstra_costs(c, edges, o_node, targets) if engine == 'pgrouting' else
                   asyncio_noop(G.py_dijkstra_costs(edges, o_node, targets)))
    for s in shelters:
        sn = snaps.get(s['id'])
        s['reachable'] = bool(sn) and (sn[0] in costs or sn[0] == o_node)
        if s['reachable']:
            road = costs.get(sn[0], 0.0)
            s['time_s'] = round(road + (o_snap_m + sn[1]) / CONNECT_MPS[profile])
            s['shelter_snap_m'] = round(sn[1])
            f = (1 if s['status_known'] else UNKNOWN_STATUS_FACTOR) * (1 if s['capacity_known'] else UNKNOWN_CAPACITY_FACTOR)
            s['score'] = s['time_s'] * f
        else:
            s['time_s'] = s['score'] = None
            s['unavailable_reasons'] = s['unavailable_reasons'] + ['도로망으로 도달할 수 없음 (통제·위험 구간 또는 자료 부족)']
    ranked = sorted([s for s in shelters if s['available'] and s['reachable']], key=lambda s: s['score'])
    base['shelters'] = sorted(shelters, key=lambda s: (not (s['available'] and s['reachable']), s['score'] if s['score'] is not None else math.inf, s['straight_m']))
    hz_titles = {r.id: r.title for r in await c.execute(text('SELECT id, title FROM evac_hazards'))}
    by_id = {e.id: e for e in edges}
    origin = (lon, lat)
    routes: list[dict[str, Any]] = []
    target = next((s for s in ranked if s['id'] == shelter_id), None) if shelter_id else None
    rerouted = None
    if shelter_id and target is None:
        rerouted = '선택한 대피시설을 지금은 이용할 수 없거나 도달할 수 없어 다른 시설로 안내합니다.'
    target = target or (ranked[0] if ranked else None)
    if target:
        sn = snaps[target['id']]
        p1 = await _path(c, engine, edges, o_node, sn[0], profile) if sn[0] != o_node else []
        if p1 is not None:
            r1 = _route(p1, by_id, hz_titles, origin, o_xy, (target['lon'], target['lat']), sn[2], profile, 'primary')
            r1['shelter_id'] = target['id']
            routes.append(r1)
            # alternative: same shelter, primary edges penalised
            pen = {eid: G.ALT_PENALTY for eid in r1['edge_ids']}
            alt_edges = G.apply_costs(edges, profile, pen)
            p2 = await _path(c, engine, alt_edges, o_node, sn[0], profile) if p1 else None
            G.apply_costs(edges, profile)  # restore costs for later use
            if p2:
                r2 = _route(p2, by_id, hz_titles, origin, o_xy, (target['lon'], target['lat']), sn[2], profile, 'alternative')
                shared = sum(by_id[e].length_m for e in set(r2['edge_ids']) & set(r1['edge_ids']))
                r2['overlap_ratio'] = round(shared / max(1.0, r1['road_distance_m']), 2)
                r2['shelter_id'] = target['id']
                if r2['edge_ids'] != r1['edge_ids'] and r2['overlap_ratio'] < 0.85:
                    routes.append(r2)
        # next-best shelter
        other = next((s for s in ranked if s['id'] != target['id']), None)
        if other:
            so = snaps[other['id']]
            p3 = await _path(c, engine, edges, o_node, so[0], profile) if so[0] != o_node else []
            if p3 is not None:
                r3 = _route(p3, by_id, hz_titles, origin, o_xy, (other['lon'], other['lat']), so[2], profile, 'other_shelter')
                r3['shelter_id'] = other['id']
                routes.append(r3)
    base['routes'] = routes
    base['uncertainty'] = uncertainty(base['freshness'], profile, routes, o_snap_m)
    base['origin_snap_m'] = round(o_snap_m)
    if rerouted:
        base['rerouted'] = rerouted
    if prev_edge_ids:
        blocked = [eid for eid in prev_edge_ids if eid in by_id and by_id[eid].cost < 0 and by_id[eid].reverse_cost < 0]
        caution = [eid for eid in prev_edge_ids if eid in by_id and by_id[eid].hz_caution]
        base['previous_route'] = {'now_blocked_edges': len(blocked), 'now_caution_edges': len(caution),
                                  'changed': bool(routes) and routes[0]['edge_ids'] != prev_edge_ids,
                                  'note': '이전 경로에 새 통제·위험 구간이 생겼습니다.' if blocked or caution else None}
    if not routes:
        base['error'] = {'code': 'no_route', 'message': '이용 가능한 대피시설까지 도로망 경로를 찾지 못했습니다. 통제·위험 구간 때문일 수 있습니다. 실내 대피를 우선하고 공식 안내를 기다리세요.'}
    base['explanation'] = explain(base, target)
    base['emergency_contacts'] = CONTACTS
    return base


async def asyncio_noop(v: Any) -> Any:  # lets the python engine share the awaited call site
    return v


def explain(res: dict[str, Any], target: dict[str, Any] | None) -> dict[str, Any]:
    """Deterministic explanation built only from computed facts (always available; the AI wording is optional)."""
    if not res['routes'] or not target:
        return {'source': 'rule', 'lines': [res.get('error', {}).get('message', '추천 경로가 없습니다.')]}
    r = res['routes'][0]
    lines = [f"'{target['name']}'까지 도로망을 따라 약 {r['distance_m']:,} m, {math.ceil(r['time_s'] / 60)}분(추정)입니다."]
    others = [s for s in res['shelters'] if s['id'] != target['id'] and s.get('available') and s.get('reachable') and s.get('time_s')]
    if others:
        lines.append(f"주변 이용 가능 시설 {len(others) + 1}곳 가운데 이동 시간과 정보 확실성을 함께 고려해 골랐습니다.")
    if target['notes']:
        lines.append('시설 확인 필요: ' + ', '.join(target['notes']) + '.')
    if r['hazards_crossed']:
        lines.append('경로가 주의 구간을 지납니다: ' + ', '.join(h['title'] for h in r['hazards_crossed']) + '.')
    if r['bridges'] or r['tunnels']:
        lines.append(f"교량 {r['bridges']}곳, 터널 {r['tunnels']}곳을 지납니다.")
    if r['steps']:
        lines.append(f"계단 구간 {r['steps']}곳이 있습니다.")
    excluded = [s for s in res['shelters'] if not s.get('available')]
    if excluded:
        lines.append(f"이용 불가로 제외한 시설 {len(excluded)}곳: " + '; '.join(f"{s['name']}({', '.join(s['unavailable_reasons'])})" for s in excluded[:3]) + '.')
    return {'source': 'rule', 'lines': lines}


CONTACTS = [
    {'name': '119 (화재·구조·구급)', 'tel': '119'}, {'name': '112 (경찰)', 'tel': '112'}, {'name': '110 (정부 민원 안내)', 'tel': '110'},
    {'name': '국민재난안전포털', 'url': 'https://www.safekorea.go.kr/'},
]
