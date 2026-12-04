"""KMA 5 km forecast grid (단기예보 격자) ↔ WGS84, Lambert Conformal Conic.

Parameters are those of KMA's published conversion (Earth radius 6371.00877 km, 5 km grid,
standard parallels 30°N/60°N, origin 38°N 126°E at grid (43, 136)). The implementation is checked in
tests against the grid numbers KMA itself lists (e.g. 서울 청운효자동 = 60,127; 제주 남원읍 = 56,33).
"""
from __future__ import annotations

import math

RE = 6371.00877  # km
GRID = 5.0       # km
SLAT1, SLAT2 = 30.0, 60.0
OLON, OLAT = 126.0, 38.0
XO, YO = 43, 136
NX, NY = 149, 253

_D = math.pi / 180.0
_re = RE / GRID
_s1, _s2, _olon, _olat = SLAT1 * _D, SLAT2 * _D, OLON * _D, OLAT * _D
_sn = math.log(math.cos(_s1) / math.cos(_s2)) / math.log(math.tan(math.pi * 0.25 + _s2 * 0.5) / math.tan(math.pi * 0.25 + _s1 * 0.5))
_sf = math.pow(math.tan(math.pi * 0.25 + _s1 * 0.5), _sn) * math.cos(_s1) / _sn
_ro = _re * _sf / math.pow(math.tan(math.pi * 0.25 + _olat * 0.5), _sn)


def to_grid(lat: float, lon: float) -> tuple[int, int]:
    ra = _re * _sf / math.pow(math.tan(math.pi * 0.25 + lat * _D * 0.5), _sn)
    theta = lon * _D - _olon
    if theta > math.pi:
        theta -= 2 * math.pi
    if theta < -math.pi:
        theta += 2 * math.pi
    theta *= _sn
    x = math.floor(ra * math.sin(theta) + XO + 0.5)
    y = math.floor(_ro - ra * math.cos(theta) + YO + 0.5)
    return int(x), int(y)


def to_latlon(x: int, y: int) -> tuple[float, float]:
    xn, yn = x - XO, _ro - (y - YO)
    ra = math.copysign(math.hypot(xn, yn), _sn)
    alat = 2.0 * math.atan(math.pow(_re * _sf / ra, 1.0 / _sn)) - math.pi * 0.5
    if abs(xn) <= 0.0:
        theta = 0.0
    elif abs(yn) <= 0.0:
        theta = math.pi * 0.5 * (1 if xn > 0 else -1)
    else:
        theta = math.atan2(xn, yn)
    alon = theta / _sn + _olon
    return alat / _D, alon / _D


def in_grid(x: int, y: int) -> bool:
    return 1 <= x <= NX and 1 <= y <= NY
