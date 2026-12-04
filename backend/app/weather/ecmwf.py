"""ECMWF open data (IFS, 0.25°, CC BY 4.0) via the official `ecmwf-opendata` client, processed with
xarray + cfgrib (ecCodes) into compact 1° fields for the globe.

These are FORECAST fields (including step 0). They are never presented as observations.

Parameters (ECMWF open-data catalogue): 10u 10v 2t msl tp 10fg (surface); u v t gh on pressure levels.
Files: data.ecmwf.int/forecasts/{yyyymmdd}/{HH}z/ifs/0p25/oper/{yyyymmddHH0000}-{step}h-oper-fc.grib2 (+ .index);
the client downloads only the requested messages using the index byte ranges.
"""
from __future__ import annotations

import logging
import math
import os
import pathlib
from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np

log = logging.getLogger('kgdi.ecmwf')

MODEL = 'ecmwf-ifs-0p25'
SFC_PARAMS = ['10u', '10v', '2t', 'msl', 'tp', '10fg']
PL_PARAMS = ['u', 'v']
PL_LEVELS = [850, 500, 250]
DEFAULT_STEPS = [0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36, 42, 48, 60, 72]
LICENSE = 'ECMWF open data, CC BY 4.0 — © ECMWF'

# cfgrib/ecCodes shortName → our variable names (units after conversion)
SFC_MAP = {'10u': 'u10', '10v': 'v10', '2t': 't2m_c', 'msl': 'msl_hpa', 'tp': 'tp_mm', '10fg': 'gust_ms'}
LEVELS = {'10m': ('u10', 'v10')} | {f'{p}hPa': (f'u{p}', f'v{p}') for p in PL_LEVELS}


def data_dir() -> pathlib.Path:
    from ..config import get_settings
    d = pathlib.Path(get_settings().weather_data_dir)
    d.mkdir(parents=True, exist_ok=True)
    return d


# ---------------------------------------------------------------- download
def _client():
    from ecmwf.opendata import Client

    from ..config import get_settings
    return Client(source=get_settings().ecmwf_source, model='ifs', resol='0p25')


def latest_run(client: Any | None = None) -> datetime:
    c = client or _client()
    dt = c.latest(type='fc', step=0, param='2t')
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def download_step(run: datetime, step: int, target_dir: pathlib.Path, client: Any | None = None) -> list[pathlib.Path]:
    """Two requests per step (surface + pressure levels) so cfgrib sees homogeneous level types."""
    c = client or _client()
    base = dict(date=run.strftime('%Y-%m-%d'), time=run.hour, type='fc', step=step)
    sfc = target_dir / f'{run:%Y%m%d%H}-{step}h-sfc.grib2'
    pl = target_dir / f'{run:%Y%m%d%H}-{step}h-pl.grib2'
    params = SFC_PARAMS if step > 0 else [p for p in SFC_PARAMS if p not in ('tp', '10fg')]  # accumulations/maxima are undefined at step 0
    c.retrieve(**base, levtype='sfc', param=params, target=str(sfc))
    c.retrieve(**base, levtype='pl', levelist=PL_LEVELS, param=PL_PARAMS, target=str(pl))
    return [sfc, pl]


# ---------------------------------------------------------------- processing
def _to_1deg(da) -> tuple[np.ndarray, dict[str, Any]]:
    """Subsample a regular lat/lon grid to 1° (exact: 0.25° grid every 4th point) with lon 0..359 → -180..179."""
    lat = da['latitude'].values
    lon = da['longitude'].values
    step_lat = abs(float(lat[1] - lat[0])) if lat.size > 1 else 1.0
    k = max(1, int(round(1.0 / step_lat)))
    arr = np.asarray(da.values, dtype=np.float32)[::k, ::k]
    la = lat[::k]
    lo = lon[::k]
    lo = np.where(lo >= 180, lo - 360, lo)
    order = np.argsort(lo)
    arr, lo = arr[:, order], lo[order]
    if la[0] < la[-1]:  # store north → south
        arr, la = arr[::-1, :], la[::-1]
    grid = {'lat0': float(la[0]), 'dlat': float(la[1] - la[0]) if la.size > 1 else -1.0, 'nlat': int(la.size),
            'lon0': float(lo[0]), 'dlon': float(lo[1] - lo[0]) if lo.size > 1 else 1.0, 'nlon': int(lo.size)}
    return arr, grid


def process_files(paths: list[pathlib.Path]) -> tuple[dict[str, np.ndarray], dict[str, Any]]:
    """Read GRIB2 with xarray/cfgrib (ecCodes) and convert units: K→°C, Pa→hPa, m→mm."""
    import warnings

    import cfgrib

    warnings.filterwarnings('ignore', category=FutureWarning, module='cfgrib')

    out: dict[str, np.ndarray] = {}
    grid: dict[str, Any] = {}
    for p in paths:
        if not p.exists() or p.stat().st_size == 0:
            continue
        for ds in cfgrib.open_datasets(str(p), backend_kwargs={'indexpath': ''}):
            for name, da in ds.data_vars.items():
                sn = da.attrs.get('GRIB_shortName', name)
                if 'isobaricInhPa' in da.dims:
                    for lev in da['isobaricInhPa'].values:
                        lev = int(lev)
                        if lev in PL_LEVELS and sn in ('u', 'v'):
                            arr, grid = _to_1deg(da.sel(isobaricInhPa=lev))
                            out[f'{sn}{lev}'] = arr
                    continue
                # gust may be encoded as 10fg (since previous post-processing) or 10fg3 / 10fg6 depending on the step
                key = SFC_MAP.get(sn) or ('gust_ms' if sn.startswith('10fg') else None)
                if not key:
                    continue
                arr, grid = _to_1deg(da)
                if sn == '2t':
                    arr = arr - 273.15
                elif sn == 'msl':
                    arr = arr / 100.0
                elif sn == 'tp':
                    arr = arr * 1000.0
                out[key] = arr
            ds.close()
    return out, grid


def save_field(run: datetime, step: int, arrays: dict[str, np.ndarray], grid: dict[str, Any]) -> pathlib.Path:
    d = data_dir() / f'{run:%Y%m%d%H}'
    d.mkdir(parents=True, exist_ok=True)
    path = d / f'step{step:03d}.npz'
    np.savez_compressed(path, **{k: v.astype(np.float16) for k, v in arrays.items()}, _grid=np.array(
        [grid['lat0'], grid['dlat'], grid['nlat'], grid['lon0'], grid['dlon'], grid['nlon']], dtype=np.float64))
    return path


_cache: dict[str, tuple[float, dict[str, np.ndarray], dict[str, Any]]] = {}


def load_field(path: str) -> tuple[dict[str, np.ndarray], dict[str, Any]]:
    mt = os.path.getmtime(path)
    hit = _cache.get(path)
    if hit and hit[0] == mt:
        return hit[1], hit[2]
    with np.load(path) as z:
        g = z['_grid']
        grid = {'lat0': float(g[0]), 'dlat': float(g[1]), 'nlat': int(g[2]), 'lon0': float(g[3]), 'dlon': float(g[4]), 'nlon': int(g[5])}
        arrays = {k: z[k].astype(np.float32) for k in z.files if k != '_grid'}
    if len(_cache) > 24:
        _cache.pop(next(iter(_cache)))
    _cache[path] = (mt, arrays, grid)
    return arrays, grid


# ---------------------------------------------------------------- derived values
def speed_dir(u: np.ndarray | float, v: np.ndarray | float):
    """Speed (m/s) and meteorological direction (degrees the wind blows FROM, 0 = north)."""
    spd = np.hypot(u, v)
    d = (np.degrees(np.arctan2(-u, -v)) + 360.0) % 360.0
    return spd, d


def sample(arrays: dict[str, np.ndarray], grid: dict[str, Any], lat: float, lon: float) -> dict[str, float | None]:
    """Bilinear interpolation of every variable at a point."""
    fi = (lat - grid['lat0']) / grid['dlat']
    fj = ((lon - grid['lon0']) / grid['dlon']) % grid['nlon']
    i0 = int(math.floor(min(max(fi, 0), grid['nlat'] - 1.001)))
    j0 = int(math.floor(fj)) % grid['nlon']
    di, dj = min(max(fi - i0, 0.0), 1.0), fj - math.floor(fj)
    j1 = (j0 + 1) % grid['nlon']
    out: dict[str, float | None] = {}
    for k, a in arrays.items():
        v = (1 - di) * ((1 - dj) * a[i0, j0] + dj * a[i0, j1]) + di * ((1 - dj) * a[i0 + 1, j0] + dj * a[i0 + 1, j1])
        out[k] = None if not np.isfinite(v) else round(float(v), 2)
    return out


def subset(a: np.ndarray, grid: dict[str, Any], bbox: tuple[float, float, float, float] | None, stride: int):
    """Crop to bbox (west, south, east, north; may cross the date line) and subsample by stride."""
    lats = grid['lat0'] + grid['dlat'] * np.arange(grid['nlat'])
    lons = grid['lon0'] + grid['dlon'] * np.arange(grid['nlon'])
    if bbox is None:
        rows, cols = np.arange(grid['nlat']), np.arange(grid['nlon'])
    else:
        w, s, e, n = bbox
        rows = np.where((lats >= s - grid['dlon']) & (lats <= n + grid['dlon']))[0]
        if w <= e:
            cols = np.where((lons >= w - abs(grid['dlon'])) & (lons <= e + abs(grid['dlon'])))[0]
        else:
            cols = np.concatenate([np.where(lons >= w - abs(grid['dlon']))[0], np.where(lons <= e + abs(grid['dlon']))[0]])
    rows, cols = rows[::stride], cols[::stride]
    return a[np.ix_(rows, cols)], lats[rows], lons[cols]


def valid_time(run: datetime, step: int) -> datetime:
    return run + timedelta(hours=step)


def utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
