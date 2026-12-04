"""Road-network loading, cost model and shortest-path engines.

Two engines compute the SAME costs:
  • pgrouting — pgr_aStar / pgr_dijkstraCost on a temporary cost table (used when the extension is installed)
  • python    — heap-based Dijkstra and A* (fallback; also used to cross-check pgRouting in the tests)

Costs are travel times in seconds. An edge that intersects an applicable official closure or a VERIFIED 'avoid'
hazard gets cost −1 (removed from the graph). 'caution' hazards and unverified hazard reports multiply the cost
by CAUTION_FACTOR and are flagged in the result. Edges are never assumed safe just because nothing is recorded.
"""
from __future__ import annotations

import heapq
import math
from dataclasses import dataclass, field
from typing import Any, Iterable, Literal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .osm import haversine

Profile = Literal['walk', 'elderly', 'wheelchair', 'car']
CAUTION_FACTOR = 3.0
ALT_PENALTY = 2.5

# Travel-speed ASSUMPTIONS (configurable here; shown to users as estimates, not measurements)
WALK_MPS = {'walk': 1.2, 'elderly': 0.9, 'wheelchair': 0.8}
CAR_KMH = {'motorway': 80, 'motorway_link': 40, 'trunk': 60, 'trunk_link': 35, 'primary': 40, 'primary_link': 30, 'secondary': 35,
           'secondary_link': 25, 'tertiary': 30, 'tertiary_link': 25, 'unclassified': 25, 'residential': 20, 'living_street': 10,
           'service': 12, 'road': 20}
ROUGH = {'unpaved', 'gravel', 'dirt', 'ground', 'grass', 'sand', 'mud', 'earth', 'pebblestone', 'fine_gravel', 'wood'}


@dataclass
class E:
    id: int
    source: int
    target: int
    length_m: float
    highway: str
    name: str | None
    foot: bool
    car: bool
    oneway_car: int
    maxspeed_kmh: float | None
    bridge: bool
    tunnel: bool
    steps: bool
    surface: str | None
    wheelchair: str | None
    x1: float
    y1: float
    x2: float
    y2: float
    coords: list[list[float]]
    closed: bool = False
    hz_avoid: bool = False
    hz_caution: list[int] = field(default_factory=list)
    cost: float = -1.0
    reverse_cost: float = -1.0


def base_time(e: E, profile: Profile) -> float | None:
    """Seconds to traverse the edge, or None if the profile may not use it at all."""
    if profile == 'car':
        if not e.car:
            return None
        kmh = CAR_KMH.get(e.highway, 20)
        if e.maxspeed_kmh:
            kmh = min(kmh, e.maxspeed_kmh * 0.8)
        return e.length_m / (kmh / 3.6)
    if not e.foot:
        return None
    if profile == 'wheelchair':
        if e.steps or e.wheelchair == 'no' or (e.surface or '') in ROUGH:
            return None
    return e.length_m / WALK_MPS[profile]


def edge_time(e: E, profile: Profile) -> float:
    """Travel time actually reported for a traversed edge (caution factor included, routing penalties excluded)."""
    t = base_time(e, profile) or 0.0
    return t * CAUTION_FACTOR if e.hz_caution else t


def apply_costs(edges: Iterable[E], profile: Profile, penalty: dict[int, float] | None = None) -> list[E]:
    out = []
    for e in edges:
        t = base_time(e, profile)
        if t is None or e.closed or e.hz_avoid:
            e.cost = e.reverse_cost = -1.0
        else:
            if e.hz_caution:
                t *= CAUTION_FACTOR
            if penalty and e.id in penalty:
                t *= penalty[e.id]
            fw = bw = t
            if profile == 'car':
                if e.oneway_car == 1:
                    bw = -1.0
                elif e.oneway_car == -1:
                    fw = -1.0
            e.cost, e.reverse_cost = fw, bw
        out.append(e)
    return out


async def load(c: AsyncConnection, bbox: tuple[float, float, float, float], profile: Profile) -> list[E]:
    """Edges in bbox with closure / hazard flags for this profile (valid now)."""
    mode = 'car' if profile == 'car' else 'foot'
    rs = await c.execute(text(f"""
        WITH box AS (SELECT ST_MakeEnvelope(:w, :s, :e, :n, 4326) AS g),
        cl AS (SELECT geom FROM evac_closures, box WHERE ST_Intersects(geom, box.g) AND valid_from <= now() AND (valid_to IS NULL OR valid_to > now())
               AND kind = 'closed' AND applies_to IN ('all', :mode)),
        hz AS (SELECT id, geom, severity, verified FROM evac_hazards, box WHERE ST_Intersects(geom, box.g) AND valid_from <= now()
               AND (valid_to IS NULL OR valid_to > now()))
        SELECT r.id, r.source, r.target, r.length_m, r.highway, r.name, r.foot, r.car, r.oneway_car, r.maxspeed_kmh, r.bridge, r.tunnel, r.steps,
               r.surface, r.wheelchair, r.x1, r.y1, r.x2, r.y2, ST_AsGeoJSON(r.geom)::json -> 'coordinates' AS coords,
               EXISTS (SELECT 1 FROM cl WHERE ST_Intersects(cl.geom, r.geom)) AS closed,
               EXISTS (SELECT 1 FROM hz WHERE hz.severity = 'avoid' AND hz.verified AND ST_Intersects(hz.geom, r.geom)) AS hz_avoid,
               COALESCE((SELECT array_agg(hz.id) FROM hz WHERE (hz.severity = 'caution' OR NOT hz.verified) AND ST_Intersects(hz.geom, r.geom)), '{{}}') AS hz_caution
        FROM road_edges r JOIN road_imports i ON i.id = r.import_id AND i.active, box
        WHERE r.geom && box.g AND {'r.car' if mode == 'car' else 'r.foot'}"""),
        dict(zip('wsen', bbox)) | {'mode': mode})
    return [E(**dict(r._mapping)) for r in rs]


# ------------------------------------------------------------------ python engine
def _adj(edges: list[E]) -> dict[int, list[tuple[int, float, int, bool]]]:
    g: dict[int, list[tuple[int, float, int, bool]]] = {}
    for e in edges:
        if e.cost >= 0:
            g.setdefault(e.source, []).append((e.target, e.cost, e.id, True))
        if e.reverse_cost >= 0:
            g.setdefault(e.target, []).append((e.source, e.reverse_cost, e.id, False))
    return g


def node_xy(edges: list[E]) -> dict[int, tuple[float, float]]:
    xy: dict[int, tuple[float, float]] = {}
    for e in edges:
        xy[e.source] = (e.x1, e.y1)
        xy[e.target] = (e.x2, e.y2)
    return xy


def py_dijkstra_costs(edges: list[E], start: int, targets: set[int]) -> dict[int, float]:
    g = _adj(edges)
    dist = {start: 0.0}
    left = set(targets)
    pq = [(0.0, start)]
    while pq and left:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, math.inf):
            continue
        left.discard(u)
        for v, w, _, _ in g.get(u, ()):
            nd = d + w
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return {t: dist[t] for t in targets if t in dist}


def py_astar(edges: list[E], start: int, goal: int, max_speed_mps: float) -> list[tuple[int, int, bool]] | None:
    """A* with an admissible great-circle heuristic (distance / fastest speed). Returns [(node, edge, forward)]."""
    g = _adj(edges)
    xy = node_xy(edges)
    gx, gy = xy.get(goal, (0, 0))
    h = (lambda n: haversine(*xy[n], gx, gy) / max_speed_mps) if goal in xy else (lambda n: 0.0)
    best = {start: 0.0}
    prev: dict[int, tuple[int, int, bool]] = {}
    pq = [(h(start) if start in xy else 0.0, 0.0, start)]
    while pq:
        _, d, u = heapq.heappop(pq)
        if u == goal:
            path = []
            while u != start:
                p, eid, fw = prev[u]
                path.append((p, eid, fw))
                u = p
            return path[::-1]
        if d > best.get(u, math.inf):
            continue
        for v, w, eid, fw in g.get(u, ()):
            nd = d + w
            if nd < best.get(v, math.inf):
                best[v] = nd
                prev[v] = (u, eid, fw)
                heapq.heappush(pq, (nd + (h(v) if v in xy else 0.0), nd, v))
    return None


# ------------------------------------------------------------------ pgRouting engine
async def has_pgrouting(c: AsyncConnection) -> bool:
    return bool((await c.execute(text("SELECT 1 FROM pg_extension WHERE extname = 'pgrouting'"))).first())


async def _cost_table(c: AsyncConnection, edges: list[E]) -> None:
    await c.execute(text('DROP TABLE IF EXISTS evac_cost'))
    await c.execute(text('CREATE TEMP TABLE evac_cost (id BIGINT, source BIGINT, target BIGINT, cost FLOAT8, reverse_cost FLOAT8, '
                         'x1 FLOAT8, y1 FLOAT8, x2 FLOAT8, y2 FLOAT8) ON COMMIT DROP'))
    raw = await c.get_raw_connection()
    await raw.driver_connection.copy_records_to_table('evac_cost', records=[
        (e.id, e.source, e.target, e.cost, e.reverse_cost, e.x1, e.y1, e.x2, e.y2) for e in edges if e.cost >= 0 or e.reverse_cost >= 0])


EDGES_SQL = 'SELECT id, source, target, cost, reverse_cost, x1, y1, x2, y2 FROM evac_cost'


async def pg_dijkstra_costs(c: AsyncConnection, edges: list[E], start: int, targets: set[int]) -> dict[int, float]:
    await _cost_table(c, edges)
    if not targets:
        return {}
    rs = await c.execute(text('SELECT end_vid, agg_cost FROM pgr_dijkstraCost(:sql, CAST(:s AS BIGINT), CAST(:t AS BIGINT[]), true)'),
                         {'sql': EDGES_SQL, 's': start, 't': list(targets)})
    return {r.end_vid: r.agg_cost for r in rs}


def astar_factor(edges: list[E], max_speed_mps: float) -> float:
    """pgr_aStar heuristic 4 is the planar distance in DEGREES. Multiplying by the smallest metres-per-degree in the
    area (longitude shrinks with cos(lat)) and dividing by the fastest speed keeps it admissible (never overestimates)."""
    lat = max((abs(e.y1) for e in edges), default=0.0)
    return max(1e-9, 111_320 * math.cos(math.radians(min(lat + 0.5, 89.0))) / max_speed_mps * 0.999)


async def pg_astar(c: AsyncConnection, edges: list[E], start: int, goal: int, *, max_speed_mps: float, refresh: bool = True) -> list[tuple[int, int, bool]] | None:
    """pgr_aStar on the cost table: heuristic 4 (planar degree distance) × an admissible factor (see astar_factor)."""
    if refresh:
        await _cost_table(c, edges)
    by_id = {e.id: e for e in edges}
    rs = (await c.execute(text("""SELECT path_seq, node, edge FROM pgr_aStar(:sql, CAST(:s AS BIGINT), CAST(:g AS BIGINT), true, 4, CAST(:f AS FLOAT8)) ORDER BY path_seq"""),
                          {'sql': EDGES_SQL, 's': start, 'g': goal, 'f': astar_factor(edges, max_speed_mps)})).all()
    if not rs:
        return None
    out = []
    for r in rs:
        if r.edge == -1:
            continue
        e = by_id[r.edge]
        out.append((r.node, r.edge, e.source == r.node))
    return out
