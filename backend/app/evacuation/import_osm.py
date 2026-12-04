"""CLI: import an OpenStreetMap extract as the evacuation road network.

    python -m app.evacuation.import_osm south-korea-latest.osm.pbf --source "Geofabrik south-korea 2026-10-28"
"""
from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path

from ..db import dispose, engine, migrate
from .store import import_network


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('file', type=Path)
    ap.add_argument('--source', required=True, help='where the extract came from (shown to users as data provenance)')
    ap.add_argument('--sample', action='store_true', help='mark as SAMPLE network (synthetic / test data)')
    a = ap.parse_args()
    await migrate()
    async with engine().begin() as c:
        out = await import_network(c, a.file, source=a.source, filename=a.file.name, is_sample=a.sample)
    print(json.dumps(out, default=str, ensure_ascii=False, indent=2))
    await dispose()


if __name__ == '__main__':
    asyncio.run(main())
