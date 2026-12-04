"""Write a small HYSPLIT binary concentration file (packed form) following the record layout in the HYSPLIT
User's Guide (S363): big-endian Fortran unformatted records. Values are a test pattern, not model output."""
from __future__ import annotations

import struct


def _rec(b: bytes) -> bytes:
    return struct.pack('>i', len(b)) + b + struct.pack('>i', len(b))


def write_cdump(cells: dict[tuple[int, int, int], float], *, nlat=10, nlon=12, dlat=0.1, dlon=0.1, lat0=35.0, lon0=126.0,
                levels=(0, 100), pols=('C137',), times=((26, 10, 29, 0), (26, 10, 29, 3)), packed=True) -> bytes:
    """cells: {(time_index, level_height, (i, j) packed as i*1000+j) ...} simplified: key = (t, level, i, j) → value."""
    out = _rec(b'GFSQ' + struct.pack('>6i', 26, 10, 28, 18, 6, 1) + struct.pack('>i', 1 if packed else 0))
    out += _rec(struct.pack('>4i', 26, 10, 28, 23) + struct.pack('>3f', 35.4, 126.5, 10.0) + struct.pack('>i', 0))
    out += _rec(struct.pack('>2i4f', nlat, nlon, dlat, dlon, lat0, lon0))
    out += _rec(struct.pack('>i', len(levels)) + struct.pack(f'>{len(levels)}i', *levels))
    out += _rec(struct.pack('>i', len(pols)) + b''.join(p.encode().ljust(4)[:4] for p in pols))
    for ti in range(len(times) - 1):
        y, m, d, h = times[ti]
        y2, m2, d2, h2 = times[ti + 1]
        out += _rec(struct.pack('>6i', y, m, d, h, 0, 0))
        out += _rec(struct.pack('>6i', y2, m2, d2, h2, 0, 3))
        for p in pols:
            for lv in levels:
                pts = [(i, j, v) for (t, l, i, j), v in cells.items() if t == ti and l == lv]
                body = p.encode().ljust(4)[:4] + struct.pack('>2i', lv, len(pts)) + b''.join(struct.pack('>2hf', i, j, v) for i, j, v in pts)
                out += _rec(body)
    return out
