"""Model-output file converters: approved dispersion-model results → time-stamped grid / vector frames.

The physics runs elsewhere (e.g. NOAA HYSPLIT, FLEXPART, an agency's operational system). This module only
reads the files, checks them and normalises them for display.

Formats
  netcdf        CF-style NetCDF (e.g. HYSPLIT `con2cdf4` output, FLEXPART NetCDF). The variable is named by the uploader.
  grib          GRIB1/2 via ecCodes/cfgrib.
  geojson       FeatureCollection whose features carry valid_start / valid_end / level_m / value (vector frames).
  hysplit_cdump HYSPLIT binary concentration file, PACKED form (HYSPLIT ≥ 4.5 default), big-endian Fortran records,
                per the HYSPLIT User's Guide "concentration file format". Unpacked files: convert with con2cdf4 first.
  hysplit_tdump HYSPLIT ASCII trajectory endpoint file (User's Guide S263).
"""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

MAX_CELLS = 1_500_000      # per frame after optional subsampling
MAX_FRAMES = 2000


class ConvertError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__('; '.join(errors[:5]))
        self.errors = errors


@dataclass
class Frame:
    valid_start: datetime
    valid_end: datetime
    level_m: float
    species: str
    lats: np.ndarray | None = None       # 1-D, north→south after normalisation
    lons: np.ndarray | None = None       # 1-D, west→east
    values: np.ndarray | None = None     # (nlat, nlon) float32
    spread: np.ndarray | None = None     # optional uncertainty field (same shape), e.g. ensemble std
    geojson: dict[str, Any] | None = None  # vector frames


@dataclass
class Converted:
    frames: list[Frame] = field(default_factory=list)
    trajectories: list[dict[str, Any]] = field(default_factory=list)
    unit_in_file: str | None = None
    species: list[str] = field(default_factory=list)
    levels: list[float] = field(default_factory=list)
    info: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def _utc(d: Any) -> datetime:
    if isinstance(d, np.datetime64):
        d = d.astype('datetime64[s]').astype(datetime)
    if isinstance(d, str):
        d = datetime.fromisoformat(d.replace('Z', '+00:00'))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _orient(lats: np.ndarray, lons: np.ndarray, vals: np.ndarray, spread: np.ndarray | None):
    """lat north→south, lon −180..180 ascending."""
    lats = np.asarray(lats, dtype=np.float64)
    lons = np.asarray(lons, dtype=np.float64)
    if lats[0] < lats[-1]:
        lats, vals = lats[::-1], vals[::-1]
        spread = spread[::-1] if spread is not None else None
    lons = np.where(lons > 180, lons - 360, lons)
    order = np.argsort(lons, kind='stable')
    if not np.all(order == np.arange(lons.size)):
        lons, vals = lons[order], vals[:, order]
        spread = spread[:, order] if spread is not None else None
    return lats, lons, vals, spread


def _finish(c: Converted) -> Converted:
    if not c.frames and not c.trajectories:
        raise ConvertError(['file contains no frames or trajectories'])
    if len(c.frames) > MAX_FRAMES:
        raise ConvertError([f'too many frames ({len(c.frames)} > {MAX_FRAMES})'])
    c.frames.sort(key=lambda f: (f.valid_start, f.level_m, f.species))
    c.species = sorted({f.species for f in c.frames})
    c.levels = sorted({f.level_m for f in c.frames})
    return c


# ------------------------------------------------------------------ NetCDF / GRIB (xarray)
def _pick(ds: Any, names: tuple[str, ...], std: tuple[str, ...]) -> str | None:
    for n in list(ds.coords) + list(ds.dims):
        a = ds[n].attrs if n in ds.variables else {}
        if n.lower() in names or a.get('standard_name') in std or a.get('axis', '').lower() in names:
            return n
    return None


def from_xarray(ds: Any, variable: str, *, spread_variable: str | None = None, species: str = '', level_var: str | None = None) -> Converted:
    if variable not in ds.data_vars:
        raise ConvertError([f'variable {variable!r} not in file (available: {", ".join(list(ds.data_vars)[:20])})'])
    da = ds[variable]
    lat = _pick(ds, ('lat', 'latitude', 'y'), ('latitude',))
    lon = _pick(ds, ('lon', 'longitude', 'x'), ('longitude',))
    tim = _pick(ds, ('time', 'valid_time', 't'), ('time',))
    lev = level_var or _pick(ds, ('level', 'levels', 'height', 'z', 'altitude', 'heightaboveground'), ('height', 'altitude'))
    errs = []
    if not lat or not lon:
        errs.append('latitude/longitude coordinates not found (expected CF names lat/lon or standard_name latitude/longitude)')
    if not tim:
        errs.append('time coordinate not found')
    if errs:
        raise ConvertError(errs)
    unit = da.attrs.get('units') or da.attrs.get('GRIB_units')
    extra = [d for d in da.dims if d not in (lat, lon, tim, lev)]
    if any(da.sizes[d] > 1 for d in extra):
        raise ConvertError([f'unexpected dimension(s) {extra} on {variable!r}; select one slice before upload'])
    sp = ds[spread_variable] if spread_variable else None
    if spread_variable and spread_variable not in ds.data_vars:
        raise ConvertError([f'spread variable {spread_variable!r} not in file'])
    lats = ds[lat].values
    lons = ds[lon].values
    if lats.ndim != 1 or lons.ndim != 1:
        raise ConvertError(['only regular latitude/longitude grids (1-D lat and lon) are supported'])
    stride = max(1, int(np.ceil(np.sqrt(lats.size * lons.size / MAX_CELLS))))
    c = Converted(unit_in_file=unit)
    if stride > 1:
        c.warnings.append(f'grid subsampled every {stride} cells for display (original kept on disk)')
    times = np.atleast_1d(ds[tim].values)
    bnds_name = ds[tim].attrs.get('bounds')
    bnds = ds[bnds_name].values if bnds_name and bnds_name in ds.variables else None
    levels = np.atleast_1d(ds[lev].values) if lev and lev in da.dims else [None]
    lev_units = ds[lev].attrs.get('units', 'm') if lev and lev in ds.variables else 'm'
    if lev and lev in da.dims and lev_units not in ('m', 'meters', 'metre', 'metres', 'meter'):
        c.warnings.append(f'level units are {lev_units!r}; values stored as given')
    for ti, t in enumerate(times):
        for lv in levels:
            sel = {tim: ti} if tim in da.dims else {}
            if lv is not None:
                sel[lev] = int(np.where(np.atleast_1d(ds[lev].values) == lv)[0][0])
            a = da.isel(sel).squeeze()
            v = np.asarray(a.values, dtype=np.float32)
            if v.ndim != 2:
                raise ConvertError([f'expected a 2-D (lat, lon) field per time/level, got shape {v.shape}'])
            if a.dims[0] != lat:
                v = v.T
            s = None
            if sp is not None:
                sa = sp.isel({k: v_ for k, v_ in sel.items() if k in sp.dims}).squeeze()
                s = np.asarray(sa.values, dtype=np.float32)
                if sa.dims and sa.dims[0] != lat:
                    s = s.T
            la, lo, vv, ss = _orient(lats, lons, v, s)
            la, lo, vv = la[::stride], lo[::stride], vv[::stride, ::stride]
            ss = ss[::stride, ::stride] if ss is not None else None
            start = end = _utc(t)
            if bnds is not None:
                start, end = _utc(bnds[ti][0]), _utc(bnds[ti][1])
            c.frames.append(Frame(start, end, float(lv) if lv is not None else 0.0, species, la, lo, vv, ss))
    c.info = {'variable': variable, 'dims': list(da.dims), 'attrs': {k: str(v)[:200] for k, v in list(da.attrs.items())[:20]}, 'stride': stride}
    return _finish(c)


def read_netcdf(path: Path, variable: str, **kw: Any) -> Converted:
    import xarray as xr
    try:
        with xr.open_dataset(path, engine='netcdf4', decode_times=True) as ds:
            return from_xarray(ds.load(), variable, **kw)
    except ConvertError:
        raise
    except Exception as e:
        raise ConvertError([f'cannot read NetCDF: {type(e).__name__}: {e}'])


def read_grib(path: Path, variable: str, **kw: Any) -> Converted:
    import xarray as xr
    try:
        with xr.open_dataset(path, engine='cfgrib', backend_kwargs={'indexpath': ''}) as ds:
            ds = ds.load()
            if 'time' in ds.coords and 'step' in ds.dims:
                ds = ds.assign_coords(valid=ds['valid_time']).swap_dims({'step': 'valid'}).rename({'valid': 'vt'})
                ds['vt'].attrs['standard_name'] = 'time'
            return from_xarray(ds, variable, **kw)
    except ConvertError:
        raise
    except Exception as e:
        raise ConvertError([f'cannot read GRIB: {type(e).__name__}: {e}'])


# ------------------------------------------------------------------ GeoJSON (vector frames)
def read_geojson(obj: dict[str, Any]) -> Converted:
    from ..scenario.adapters import AdapterError, normalize_geojson
    try:
        fc, warns = normalize_geojson(obj)
    except AdapterError as e:
        raise ConvertError(e.errors)
    groups: dict[tuple, list] = {}
    errs = []
    for i, f in enumerate(fc['features']):
        p = f['properties']
        try:
            vs = _utc(p['valid_start'])
            ve = _utc(p.get('valid_end') or p['valid_start'])
        except (KeyError, ValueError, TypeError):
            errs.append(f'features[{i}]: properties.valid_start (ISO 8601) is required')
            continue
        if not isinstance(p.get('value'), (int, float)):
            errs.append(f'features[{i}]: numeric properties.value is required')
            continue
        key = (vs, ve, float(p.get('level_m') or 0), str(p.get('species') or ''))
        groups.setdefault(key, []).append(f)
    if errs:
        raise ConvertError(errs[:30])
    c = Converted(warnings=warns)
    for (vs, ve, lv, sp), feats in groups.items():
        vals = [f['properties']['value'] for f in feats]
        c.frames.append(Frame(vs, ve, lv, sp, geojson={'type': 'FeatureCollection', 'features': feats}, values=np.asarray(vals, dtype=np.float32)))
    return _finish(c)


# ------------------------------------------------------------------ HYSPLIT binary concentration (cdump)
def _records(buf: bytes):
    """Fortran sequential unformatted records (big-endian 4-byte length markers)."""
    pos, n = 0, len(buf)
    while pos < n:
        if pos + 4 > n:
            raise ConvertError(['truncated record marker'])
        (ln,) = struct.unpack('>i', buf[pos:pos + 4])
        end = pos + 4 + ln
        if ln < 0 or end + 4 > n:
            raise ConvertError(['corrupt record length — not a big-endian HYSPLIT cdump file?'])
        (ln2,) = struct.unpack('>i', buf[end:end + 4])
        if ln2 != ln:
            raise ConvertError(['record markers do not match'])
        yield buf[pos + 4:end]
        pos = end + 4


def _yr(y: int) -> int:
    return y + (2000 if y < 70 else 1900) if y < 100 else y


def read_cdump(data: bytes, *, levels: list[float] | None = None) -> Converted:
    recs = _records(data)
    try:
        r1 = next(recs)
        model = r1[:4].decode('ascii', 'replace').strip()
        yr, mo, dy, hr, fh, nloc = struct.unpack('>6i', r1[4:28])
        packed = struct.unpack('>i', r1[28:32])[0] == 1 if len(r1) >= 32 else False
        if not packed:
            raise ConvertError(['unpacked HYSPLIT cdump is not supported here — convert with con2cdf4 and upload the NetCDF'])
        starts = []
        for _ in range(nloc):
            r2 = next(recs)
            y, m, d, h = struct.unpack('>4i', r2[:16])
            la, lo, z = struct.unpack('>3f', r2[16:28])
            mi = struct.unpack('>i', r2[28:32])[0] if len(r2) >= 32 else 0
            starts.append({'time': datetime(_yr(y), m, d, h, mi, tzinfo=timezone.utc).isoformat(), 'lat': round(la, 4), 'lon': round(lo, 4), 'height_m': z})
        nlat, nlon, dlat, dlon, lat0, lon0 = struct.unpack('>2i4f', next(recs)[:24])
        r4 = next(recs)
        nlev = struct.unpack('>i', r4[:4])[0]
        lev_h = list(struct.unpack(f'>{nlev}i', r4[4:4 + 4 * nlev]))
        r5 = next(recs)
        npol = struct.unpack('>i', r5[:4])[0]
        pols = [r5[4 + 4 * k:8 + 4 * k].decode('ascii', 'replace').strip() for k in range(npol)]
    except StopIteration:
        raise ConvertError(['file ends inside the header'])
    except struct.error as e:
        raise ConvertError([f'header does not match the HYSPLIT cdump layout: {e}'])
    want = set(levels) if levels else set(float(x) for x in lev_h)
    lats_asc = lat0 + dlat * np.arange(nlat)
    lons = lon0 + dlon * np.arange(nlon)
    c = Converted(unit_in_file=None, info={'model': 'HYSPLIT cdump', 'met_model': model, 'met_start': f'{_yr(yr)}-{mo:02d}-{dy:02d} {hr:02d}Z +{fh}h',
                                           'release_locations': starts, 'grid': {'nlat': nlat, 'nlon': nlon, 'dlat': dlat, 'dlon': dlon, 'lat0': lat0, 'lon0': lon0},
                                           'levels_m': lev_h, 'pollutants': pols})
    while True:
        try:
            r6 = next(recs)
        except StopIteration:
            break
        try:
            s = struct.unpack('>6i', r6[:24])
            e = struct.unpack('>6i', next(recs)[:24])
            t0 = datetime(_yr(s[0]), s[1], s[2], s[3], s[4], tzinfo=timezone.utc)
            t1 = datetime(_yr(e[0]), e[1], e[2], e[3], e[4], tzinfo=timezone.utc)
            for _ in range(npol * nlev):
                r8 = next(recs)
                pol = r8[:4].decode('ascii', 'replace').strip()
                lv, nxyp = struct.unpack('>2i', r8[4:12])
                grid = np.zeros((nlat, nlon), dtype=np.float32)
                if nxyp:
                    arr = np.frombuffer(r8[12:12 + nxyp * 8], dtype=[('i', '>i2'), ('j', '>i2'), ('c', '>f4')])
                    ii, jj = arr['i'].astype(int) - 1, arr['j'].astype(int) - 1   # I → longitude index, J → latitude index (1-based)
                    ok = (ii >= 0) & (ii < nlon) & (jj >= 0) & (jj < nlat)
                    grid[jj[ok], ii[ok]] = arr['c'][ok]
                if float(lv) in want:
                    la, lo, vv, _ = _orient(lats_asc, lons, grid, None)
                    c.frames.append(Frame(t0, t1, float(lv), pol, la, lo, vv))
        except StopIteration:
            raise ConvertError(['file ends inside a sampling period'])
    return _finish(c)


# ------------------------------------------------------------------ HYSPLIT trajectory endpoints (tdump)
def read_tdump(text: str) -> Converted:
    lines = [ln for ln in text.splitlines() if ln.strip()]
    try:
        i = 0
        ngrid = int(lines[i].split()[0]); i += 1
        mets = [lines[i + k].split()[0] for k in range(ngrid)]; i += ngrid
        ntraj, direction, method = (lambda p: (int(p[0]), p[1] if len(p) > 1 else '', p[2] if len(p) > 2 else ''))(lines[i].split()); i += 1
        starts = []
        for k in range(ntraj):
            p = lines[i + k].split()
            starts.append({'time': datetime(_yr(int(p[0])), int(p[1]), int(p[2]), int(p[3]), tzinfo=timezone.utc).isoformat(),
                           'lat': float(p[4]), 'lon': float(p[5]), 'agl_m': float(p[6])})
        i += ntraj
        hdr = lines[i].split(); i += 1
        ndiag, labels = int(hdr[0]), hdr[1:]
        trajs: dict[int, list[dict[str, Any]]] = {}
        for ln in lines[i:]:
            p = ln.split()
            if len(p) < 12:
                continue
            t = datetime(_yr(int(p[2])), int(p[3]), int(p[4]), int(p[5]), int(p[6]), tzinfo=timezone.utc)
            pt = {'t': t.isoformat(), 'age_h': float(p[8]), 'lat': float(p[9]), 'lon': float(p[10]), 'agl_m': float(p[11])}
            for k, lab in enumerate(labels[:ndiag]):
                if 12 + k < len(p):
                    pt[lab.lower()] = float(p[12 + k])
            trajs.setdefault(int(p[0]), []).append(pt)
    except (IndexError, ValueError) as e:
        raise ConvertError([f'not a HYSPLIT trajectory endpoint file: {e}'])
    c = Converted(info={'model': 'HYSPLIT tdump', 'met_models': mets, 'direction': direction, 'vertical_motion': method, 'starts': starts, 'diagnostics': labels})
    c.trajectories = [{'traj_no': k, 'points': sorted(v, key=lambda x: x['t'])} for k, v in sorted(trajs.items())]
    return _finish(c)


def frame_stats(f: Frame) -> dict[str, Any]:
    v = f.values if f.values is not None else np.zeros(0)
    fin = v[np.isfinite(v)] if v.size else v
    return {'vmin': float(fin.min()) if fin.size else None, 'vmax': float(fin.max()) if fin.size else None, 'nonzero': int((fin > 0).sum()) if fin.size else 0}


def dumps(o: Any) -> str:
    return json.dumps(o, default=str, ensure_ascii=False)
