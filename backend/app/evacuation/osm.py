"""OpenStreetMap → routable road edges (pgRouting layout).

Reads .osm / .osm.pbf / .osm.bz2 with pyosmium, keeps `highway=*` ways, splits them at every node shared by
two or more routable ways (intersections) and at way ends, and derives per-edge attributes:
road class, foot / car access, one-way for cars, bridge, tunnel, steps, surface, wheelchair tag, maxspeed, length.

Access rules (documented assumptions, OSM tagging conventions):
  • car: highway in CAR_CLASSES and no access/vehicle/motor_vehicle/motorcar = no|private (explicit yes overrides access)
  • foot: every routable highway except motorway(_link) and motorroad=yes; foot=* / access=* tags override
  • one-way (cars only): oneway=yes|true|1 → forward, -1|reverse → backward, junction=roundabout|circular and
    highway=motorway(_link) imply forward unless oneway=no
Vertex ids are OSM node ids, so no separate topology build is needed (pgRouting accepts any BIGINT ids).
"""
from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

CAR_CLASSES = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
               'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service', 'road'}
FOOT_ONLY = {'footway', 'pedestrian', 'path', 'steps', 'track', 'cycleway', 'bridleway', 'corridor'}
ROUTABLE = CAR_CLASSES | FOOT_ONLY
NO_FOOT_DEFAULT = {'motorway', 'motorway_link'}
DENY = {'no', 'private'}
ALLOW = {'yes', 'designated', 'permissive', 'destination', 'official'}
KEEP_TAGS = ('highway', 'name', 'foot', 'access', 'vehicle', 'motor_vehicle', 'motorcar', 'oneway', 'junction', 'bridge', 'tunnel',
             'surface', 'wheelchair', 'maxspeed', 'motorroad', 'area', 'sidewalk')


def haversine(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def parse_maxspeed(v: str | None) -> float | None:
    if not v:
        return None
    m = re.match(r'^\s*(\d+(?:\.\d+)?)\s*(mph|km/h|kmh)?\s*$', v)
    if not m:
        return None  # e.g. "KR:urban", "signals", "none" — not converted
    s = float(m.group(1))
    return s * 1.609344 if m.group(2) == 'mph' else s


def access(tags: dict[str, str]) -> tuple[bool, bool]:
    hw = tags.get('highway', '')
    acc = tags.get('access')
    # car
    car = hw in CAR_CLASSES
    if car:
        for k in ('access', 'vehicle', 'motor_vehicle', 'motorcar'):
            v = tags.get(k)
            if v in DENY:
                car = False
            elif v in ALLOW and k != 'access':
                car = True
    # foot
    foot = hw not in NO_FOOT_DEFAULT and tags.get('motorroad') != 'yes'
    if acc in DENY:
        foot = False
    f = tags.get('foot')
    if f in DENY:
        foot = False
    elif f in ALLOW:
        foot = True
    return foot, car


def oneway(tags: dict[str, str]) -> int:
    o = tags.get('oneway')
    if o in ('yes', 'true', '1'):
        return 1
    if o in ('-1', 'reverse'):
        return -1
    if o == 'no':
        return 0
    if tags.get('junction') in ('roundabout', 'circular') or tags.get('highway') in ('motorway', 'motorway_link'):
        return 1
    return 0


@dataclass
class Edge:
    osm_way_id: int
    source: int
    target: int
    coords: list[tuple[float, float]]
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

    @property
    def wkt(self) -> str:
        return 'LINESTRING(' + ','.join(f'{x:.7f} {y:.7f}' for x, y in self.coords) + ')'


@dataclass
class Parsed:
    edges: list[Edge] = field(default_factory=list)
    ways: int = 0
    skipped: int = 0
    data_timestamp: datetime | None = None
    bbox: tuple[float, float, float, float] | None = None


def _read(path: Path) -> tuple[list[tuple[int, dict[str, str], list[tuple[int, float, float]]]], datetime | None]:
    import osmium

    ways: list[tuple[int, dict[str, str], list[tuple[int, float, float]]]] = []
    newest: list[datetime | None] = [None]

    class H(osmium.SimpleHandler):
        def way(self, w: Any) -> None:
            hw = w.tags.get('highway')
            if hw not in ROUTABLE or w.tags.get('area') == 'yes':
                return
            pts = []
            for n in w.nodes:
                if not n.location.valid():
                    return
                pts.append((n.ref, n.location.lon, n.location.lat))
            if len(pts) < 2:
                return
            ways.append((w.id, {k: w.tags.get(k) for k in KEEP_TAGS if w.tags.get(k) is not None}, pts))
            ts = w.timestamp
            if ts is not None and (newest[0] is None or ts > newest[0]):
                newest[0] = ts

    H().apply_file(str(path), locations=True)
    return ways, newest[0]


def parse(path: Path) -> Parsed:
    ways, newest = _read(path)
    use: dict[int, int] = {}
    for _, _, pts in ways:
        for i, (nid, _, _) in enumerate(pts):
            use[nid] = use.get(nid, 0) + (2 if i in (0, len(pts) - 1) else 1)
    if newest is not None and newest.year <= 1970:  # file without object timestamps
        newest = None
    out = Parsed(ways=len(ways), data_timestamp=newest.astimezone(timezone.utc) if newest and newest.tzinfo else newest)
    xs: list[float] = []
    ys: list[float] = []
    for wid, tags, pts in ways:
        foot, car = access(tags)
        if not foot and not car:
            out.skipped += 1
            continue
        ow = oneway(tags)
        start = 0
        for i in range(1, len(pts)):
            if i == len(pts) - 1 or use.get(pts[i][0], 0) >= 2:
                seg = pts[start:i + 1]
                coords = [(x, y) for _, x, y in seg]
                length = sum(haversine(*coords[k], *coords[k + 1]) for k in range(len(coords) - 1))
                if length > 0:
                    out.edges.append(Edge(wid, seg[0][0], seg[-1][0], coords, length, tags['highway'], tags.get('name'), foot, car, ow,
                                          parse_maxspeed(tags.get('maxspeed')), tags.get('bridge') not in (None, 'no'),
                                          tags.get('tunnel') not in (None, 'no'), tags['highway'] == 'steps', tags.get('surface'), tags.get('wheelchair')))
                    xs += [coords[0][0], coords[-1][0]]
                    ys += [coords[0][1], coords[-1][1]]
                start = i
    if xs:
        out.bbox = (min(xs), min(ys), max(xs), max(ys))
    return out


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def batches(items: list[Edge], n: int = 5000) -> Iterator[list[Edge]]:
    for i in range(0, len(items), n):
        yield items[i:i + n]
