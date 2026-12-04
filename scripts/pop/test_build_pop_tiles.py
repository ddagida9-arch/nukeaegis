"""Converter test with small synthetic rasters (test fixtures only — never shipped as population data).

    /path/to/venv/bin/python -m pytest -q scripts/pop/test_build_pop_tiles.py
"""
import base64
import json
import sys
import zlib
from pathlib import Path

import numpy as np
import pytest

rasterio = pytest.importorskip('rasterio')
from rasterio.transform import from_origin  # noqa: E402

sys.path.insert(0, str(Path(__file__).parent))
import build_pop_tiles  # noqa: E402

META = ['--name', 'TEST', '--producer', 'test', '--epoch', '2025', '--licence', 'test', '--url', 'https://example.invalid']


def write(path, arr, left, top, ps, nodata=None):
    with rasterio.open(path, 'w', driver='GTiff', width=arr.shape[1], height=arr.shape[0], count=1, dtype=arr.dtype,
                       crs='EPSG:4326', transform=from_origin(left, top, ps, ps), nodata=nodata) as d:
        d.write(arr, 1)


def tile(out, lat, lon):
    return np.frombuffer(zlib.decompress((out / 't' / str(lat) / f'{lon}.bin').read_bytes()), '<f4').reshape(120, 120)


def test_30s_tiles_positions_totals_nodata(tmp_path):
    a = np.zeros((240, 360), np.float32)            # 2° x 3°: lat 36..38, lon 126..129
    a[0, 0] = 100                                   # NW corner cell of tile (37,126)
    a[239, 359] = 7.5                               # SE corner cell of tile (36,128)
    a[130, 125] = 40                                # tile (36,127) row 10 col 5
    a[5, 5] = -9999                                 # nodata
    a[6, 6] = -3                                    # negative -> 0
    write(tmp_path / 'p.tif', a, 126, 38, 30 / 3600, nodata=-9999)
    out = tmp_path / 'o'
    assert build_pop_tiles.main([str(tmp_path / 'p.tif'), '--out', str(out), *META]) == 0
    m = json.loads((out / 'index.json').read_text())
    assert m['tiles'] == 3 and m['total_population'] == 148 and m['bbox'] == [126, 36, 129, 38]
    assert tile(out, 37, 126)[0, 0] == 100
    assert tile(out, 36, 128)[119, 119] == 7.5
    assert tile(out, 36, 127)[10, 5] == 40
    assert not (out / 't' / '37' / '127.bin').exists()      # empty tile not written
    bits = base64.b64decode(m['bitset'])
    on = lambda la, lo: bool(bits[((la + 90) * 360 + lo + 180) >> 3] & (1 << (((la + 90) * 360 + lo + 180) & 7)))  # noqa: E731
    assert on(37, 126) and on(36, 128) and on(36, 127) and not on(37, 127)


def test_3s_is_summed_into_30s_cells(tmp_path):
    a = np.full((1200, 1200), 0.01, np.float32)     # 1° at 3": 1.44M cells x 0.01 = 14,400 people
    a[0:10, 0:10] = 1.0                              # first 30" cell = 100
    write(tmp_path / 'f.tif', a, 10, 1, 3 / 3600)
    out = tmp_path / 'o'
    assert build_pop_tiles.main([str(tmp_path / 'f.tif'), '--out', str(out), *META]) == 0
    t = tile(out, 0, 10)
    assert t[0, 0] == pytest.approx(100, rel=1e-6)
    assert t[0, 1] == pytest.approx(1.0, rel=1e-5)
    assert float(t.sum()) == pytest.approx(14400 - 100 * 0.01 + 100, rel=1e-5)


def test_bbox_limits_output(tmp_path):
    a = np.ones((240, 240), np.float32)
    write(tmp_path / 'p.tif', a, 0, 2, 30 / 3600)
    out = tmp_path / 'o'
    assert build_pop_tiles.main([str(tmp_path / 'p.tif'), '--out', str(out), '--bbox', '1', '1', '2', '2', *META]) == 0
    m = json.loads((out / 'index.json').read_text())
    assert m['tiles'] == 1 and m['bbox'] == [1, 1, 2, 2] and m['total_population'] == 14400


def test_rejects_projected_or_odd_resolution(tmp_path):
    a = np.ones((10, 10), np.float32)
    with rasterio.open(tmp_path / 'm.tif', 'w', driver='GTiff', width=10, height=10, count=1, dtype='float32', crs='EPSG:3857',
                       transform=from_origin(0, 0, 1000, 1000)) as d:
        d.write(a, 1)
    assert build_pop_tiles.main([str(tmp_path / 'm.tif'), '--out', str(tmp_path / 'o'), *META]) == 2
    write(tmp_path / 'r.tif', a, 0, 1, 7 / 3600)
    assert build_pop_tiles.main([str(tmp_path / 'r.tif'), '--out', str(tmp_path / 'o2'), *META]) == 2
