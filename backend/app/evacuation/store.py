"""Road-network import into PostGIS (COPY into a staging table, then INSERT … SELECT ST_GeomFromText)."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from . import osm


async def import_network(c: AsyncConnection, path: Path, *, source: str, filename: str, is_sample: bool = False,
                         replace_overlapping: bool = True) -> dict[str, Any]:
    parsed = osm.parse(path)
    if not parsed.edges:
        raise ValueError('no routable highway=* ways found in the file')
    sha = osm.sha256_file(path)
    if (await c.execute(text('SELECT 1 FROM road_imports WHERE file_sha256 = :h AND active'), {'h': sha})).first():
        raise ValueError('this file is already imported and active')
    w, s, e, n = parsed.bbox  # type: ignore[misc]
    if replace_overlapping:  # a newer extract of the same area supersedes the old one
        await c.execute(text("""UPDATE road_imports SET active = FALSE WHERE active AND is_sample = :smp
            AND ST_Intersects(geom_bbox, ST_MakeEnvelope(:w, :s, :e, :n, 4326))"""), {'smp': is_sample, 'w': w, 's': s, 'e': e, 'n': n})
    iid = (await c.execute(text("""INSERT INTO road_imports (source, filename, file_sha256, data_timestamp, edges, geom_bbox, is_sample)
        VALUES (:src, :fn, :sha, :ts, :n_e, ST_MakeEnvelope(:w, :s, :e, :n, 4326), :smp) RETURNING id"""),
        {'src': source, 'fn': filename, 'sha': sha, 'ts': parsed.data_timestamp, 'n_e': len(parsed.edges), 'w': w, 's': s, 'e': e, 'n': n,
         'smp': is_sample})).scalar_one()
    await c.execute(text("""CREATE TEMP TABLE road_stage (osm_way_id BIGINT, source BIGINT, target BIGINT, wkt TEXT, length_m FLOAT8, highway TEXT,
        name TEXT, foot BOOL, car BOOL, oneway_car SMALLINT, maxspeed_kmh FLOAT8, bridge BOOL, tunnel BOOL, steps BOOL, surface TEXT, wheelchair TEXT,
        x1 FLOAT8, y1 FLOAT8, x2 FLOAT8, y2 FLOAT8) ON COMMIT DROP"""))
    raw = (await c.get_raw_connection()).driver_connection
    for b in osm.batches(parsed.edges):
        await raw.copy_records_to_table('road_stage', records=[
            (x.osm_way_id, x.source, x.target, x.wkt, x.length_m, x.highway, x.name, x.foot, x.car, x.oneway_car, x.maxspeed_kmh,
             x.bridge, x.tunnel, x.steps, x.surface, x.wheelchair, x.coords[0][0], x.coords[0][1], x.coords[-1][0], x.coords[-1][1]) for x in b])
    await c.execute(text("""INSERT INTO road_edges (import_id, osm_way_id, source, target, geom, length_m, highway, name, foot, car, oneway_car,
        maxspeed_kmh, bridge, tunnel, steps, surface, wheelchair, x1, y1, x2, y2)
        SELECT :iid, osm_way_id, source, target, ST_GeomFromText(wkt, 4326), length_m, highway, name, foot, car, oneway_car, maxspeed_kmh,
               bridge, tunnel, steps, surface, wheelchair, x1, y1, x2, y2 FROM road_stage"""), {'iid': iid})
    await c.execute(text('DROP TABLE road_stage'))
    return {'import_id': iid, 'ways': parsed.ways, 'edges': len(parsed.edges), 'skipped_ways': parsed.skipped, 'bbox': parsed.bbox,
            'data_timestamp': parsed.data_timestamp, 'foot_edges': sum(x.foot for x in parsed.edges), 'car_edges': sum(x.car for x in parsed.edges)}
