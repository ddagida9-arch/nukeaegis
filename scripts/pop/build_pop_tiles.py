#!/usr/bin/env python3
"""Convert a global gridded population raster into the small tiles the simulator reads in the browser.

Input : a GeoTIFF of population COUNTS per cell in WGS84 (EPSG:4326), e.g.
        GHS-POP R2023A, epoch 2025, 30 arc-seconds  (GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.tif)
        https://human-settlement.emergency.copernicus.eu/ghs_pop.php   — licence CC BY 4.0
        or WorldPop / GPW count rasters in EPSG:4326 (3 or 30 arc-seconds).
Output: <out>/index.json  and  <out>/t/<lat>/<lon>.bin   (one file per 1°x1° tile that has people)
        Each tile = zlib-compressed little-endian Float32, 120 x 120 cells of 30", row 0 = north edge.
        Rasters finer than 30" (e.g. 3") are summed into 30" cells, so totals are preserved.

    pip install rasterio numpy
    python scripts/pop/build_pop_tiles.py GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.tif --out data/pop \
        --name "GHS-POP R2023A" --producer "European Commission, Joint Research Centre (JRC)" --epoch 2025 \
        --licence "CC BY 4.0" --url https://human-settlement.emergency.copernicus.eu/ghs_pop.php \
        --citation "Schiavina M. et al. (2023): GHS-POP R2023A. European Commission, JRC. doi:10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE"
    # optional: --bbox 124 33 132 39  (west south east north, whole degrees) to build only one region

Nothing is invented: cells the raster marks as nodata or negative become 0, and the area outside --bbox / the
raster is reported as "no data" by the site (it never falls back to made-up numbers there).
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import sys
import zlib
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

N = 120          # 30" cells per 1° tile side
ARCSEC = 30.0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('raster')
    ap.add_argument('--out', required=True)
    ap.add_argument('--name', required=True, help='dataset name shown on the site, e.g. "GHS-POP R2023A"')
    ap.add_argument('--producer', required=True)
    ap.add_argument('--epoch', required=True, help='population reference year, e.g. 2025')
    ap.add_argument('--licence', required=True)
    ap.add_argument('--url', required=True)
    ap.add_argument('--citation', default='')
    ap.add_argument('--kind', default='residential', help='what the counts mean (GHS-POP = residential / night-time population)')
    ap.add_argument('--bbox', nargs=4, type=int, metavar=('W', 'S', 'E', 'N'), default=None)
    a = ap.parse_args(argv)

    import rasterio  # imported here so --help works without it
    from rasterio.windows import Window

    src = rasterio.open(a.raster)
    if src.crs is None or src.crs.to_epsg() != 4326:
        print(f'error: raster must be EPSG:4326 (got {src.crs}). Reproject with gdalwarp -t_srs EPSG:4326 first.', file=sys.stderr)
        return 2
    ps = src.transform.a
    if abs(src.transform.e + ps) > 1e-12 or src.transform.b or src.transform.d:
        print('error: raster must be north-up with square pixels', file=sys.stderr)
        return 2
    f = round(ARCSEC / (ps * 3600))
    if f < 1 or abs(f * ps * 3600 - ARCSEC) > 0.01:
        print(f'error: pixel size {ps * 3600:.4f}" must be 30" or 30"/k (e.g. 3"). Resample first.', file=sys.stderr)
        return 2
    left, top = src.transform.c, src.transform.f
    # offset of the raster grid from whole 30" boundaries (GHS 4326 grids are shifted by a fraction of a cell)
    shift_x = ((left * 3600 / (ps * 3600)) - round(left * 3600 / (ps * 3600))) * ps * 3600
    shift_y = ((top * 3600 / (ps * 3600)) - round(top * 3600 / (ps * 3600))) * ps * 3600
    nod = src.nodata
    b = src.bounds
    W, S, E, Nn = a.bbox if a.bbox else (math.floor(b.left), math.floor(b.bottom), math.ceil(b.right), math.ceil(b.top))
    W, S, E, Nn = max(W, -180), max(S, -90), min(E, 180), min(Nn, 90)

    out = Path(a.out)
    (out / 't').mkdir(parents=True, exist_ok=True)
    bits = bytearray(180 * 360 // 8)
    total, tiles, maxcell = 0.0, 0, 0.0
    for lat in range(Nn - 1, S - 1, -1):                      # one 1° band at a time (≈20 MB at 30" world width)
        row0 = round((top - (lat + 1)) / ps)
        rows = N * f
        col0 = round((W - left) / ps)
        cols = (E - W) * N * f
        band = src.read(1, window=Window(col0, row0, cols, rows), boundless=True, fill_value=0).astype(np.float64)
        if nod is not None:
            band[band == nod] = 0
        band[~np.isfinite(band) | (band < 0)] = 0
        if f > 1:
            band = band.reshape(N, f, cols // f, f).sum(axis=(1, 3))
        for i, lon in enumerate(range(W, E)):
            t = band[:, i * N:(i + 1) * N]
            s = float(t.sum())
            if s <= 0:
                continue
            d = out / 't' / str(lat)
            d.mkdir(exist_ok=True)
            (d / f'{lon}.bin').write_bytes(zlib.compress(t.astype('<f4').tobytes(), 9))
            k = (lat + 90) * 360 + (lon + 180)
            bits[k >> 3] |= 1 << (k & 7)
            total += s
            tiles += 1
            maxcell = max(maxcell, float(t.max()))
        print(f'\r{lat:4d}°  tiles {tiles}  population {total:,.0f}', end='', file=sys.stderr)
    print(file=sys.stderr)

    meta = {
        'format': 'aegis-pop-v1',
        'source': {'name': a.name, 'producer': a.producer, 'epoch': a.epoch, 'licence': a.licence, 'url': a.url, 'citation': a.citation,
                   'kind': a.kind, 'file': Path(a.raster).name},
        'res_arcsec': ARCSEC, 'tile_deg': 1, 'n': N, 'dtype': 'float32-le', 'compression': 'zlib', 'row0': 'north',
        'units': 'persons per cell',
        'bbox': [W, S, E, Nn],
        'grid_shift_arcsec': [round(shift_x, 3), round(shift_y, 3)],
        'tiles': tiles, 'total_population': round(total), 'max_cell': round(maxcell, 1),
        'bitset': base64.b64encode(bytes(bits)).decode(),
        'built_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
    }
    (out / 'index.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f'wrote {tiles} tiles, total population {total:,.0f} → {out}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
