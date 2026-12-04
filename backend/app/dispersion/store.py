"""Import, storage and read-back of dispersion-model results (files on disk + metadata in PostGIS)."""
from __future__ import annotations

import hashlib
import json
import tempfile
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..radiation import qc, units
from ..scenario.adapters import AdapterError, validate_provenance
from . import convert as cv

QUANTITIES = ('air_concentration', 'time_integrated_concentration', 'deposition', 'ambient_dose_equivalent_rate', 'dose', 'trajectory', 'other')
FORMATS = ('netcdf', 'grib', 'geojson', 'hysplit_cdump', 'hysplit_tdump')
QUANTITY_KO = {'air_concentration': '공기 중 방사능 농도', 'time_integrated_concentration': '시간적분 농도', 'deposition': '지표 침적량',
               'ambient_dose_equivalent_rate': '주변선량당량률 (공간선량률)', 'dose': '누적 선량', 'trajectory': '공기 이동 궤적', 'other': '기타'}


class ImportFailed(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__('; '.join(errors[:5]))
        self.errors = errors


def data_dir() -> Path:
    p = Path(get_settings().dispersion_data_dir)
    p.mkdir(parents=True, exist_ok=True)
    return p


def convert_file(data: bytes, filename: str, meta: dict[str, Any]) -> cv.Converted:
    fmt = meta.get('format')
    if fmt not in FORMATS:
        raise ImportFailed([f'format must be one of {FORMATS}'])
    if fmt in ('netcdf', 'grib'):
        if not meta.get('variable'):
            raise ImportFailed(['variable is required for NetCDF/GRIB (name of the data variable to display)'])
        with tempfile.NamedTemporaryFile(suffix='.nc' if fmt == 'netcdf' else '.grib2') as tf:
            tf.write(data)
            tf.flush()
            fn = cv.read_netcdf if fmt == 'netcdf' else cv.read_grib
            return fn(Path(tf.name), meta['variable'], spread_variable=meta.get('spread_variable'), species=meta.get('species') or '')
    if fmt == 'geojson':
        try:
            return cv.read_geojson(json.loads(data))
        except json.JSONDecodeError as e:
            raise ImportFailed([f'invalid JSON: {e}'])
    if fmt == 'hysplit_cdump':
        return cv.read_cdump(data, levels=meta.get('levels'))
    return cv.read_tdump(data.decode('utf-8', 'replace'))


async def import_run(c: AsyncConnection, data: bytes, filename: str, meta: dict[str, Any], *, user_id: int | None, is_sample: bool = False,
                     auto_approve: bool = False) -> dict[str, Any]:
    errs: list[str] = []
    try:
        prov = validate_provenance(meta.get('provenance'))
    except AdapterError as e:
        errs += e.errors
        prov = {}
    q = meta.get('quantity')
    if q not in QUANTITIES:
        errs.append(f'quantity must be one of {QUANTITIES}')
    if not meta.get('title'):
        errs.append('title is required')
    try:
        conv = convert_file(data, filename, meta)
    except (cv.ConvertError, ImportFailed) as e:
        raise ImportFailed(errs + e.errors)
    fmt = meta['format']
    if fmt == 'hysplit_tdump' and q != 'trajectory':
        errs.append('a trajectory file must be imported with quantity=trajectory')
    if q == 'trajectory' and fmt != 'hysplit_tdump':
        errs.append('quantity=trajectory is only for trajectory files')
    if fmt == 'hysplit_cdump' and q == 'air_concentration' and 0.0 in {f.level_m for f in conv.frames}:
        errs.append('HYSPLIT level 0 holds deposition: import it separately with quantity=deposition (levels=[0]) or pass levels without 0')
    unit = meta.get('unit') or conv.unit_in_file
    if q != 'trajectory':
        if not unit:
            errs.append('unit is required (not present in the file) — it is never assumed')
        else:
            try:
                units.check_model_unit(q, unit)
                if conv.unit_in_file and meta.get('unit') and units.factor_to(conv.unit_in_file, meta['unit']) != 1.0:
                    errs.append(f"declared unit {meta['unit']!r} differs from the file's {conv.unit_in_file!r}")
            except units.UnitError as e:
                errs.append(str(e))
    if errs:
        raise ImportFailed(errs)
    sha = hashlib.sha256(data).hexdigest()
    if (await c.execute(text('SELECT 1 FROM dispersion_runs WHERE file_sha256 = :h'), {'h': sha})).first():
        raise ImportFailed(['identical file already imported'])
    reports = [qc.grid_report(f.values) for f in conv.frames if f.values is not None]
    qc_rep = {'frames': len(conv.frames), 'trajectories': len(conv.trajectories), 'warnings': conv.warnings,
              'nan_or_inf': sum(r['nan_or_inf'] for r in reports), 'negative': sum(r['negative'] for r in reports),
              'all_zero_frames': sum(1 for r in reports if r['nonzero'] == 0), 'file_info': conv.info}
    qc_rep['ok'] = qc_rep['nan_or_inf'] == 0 and qc_rep['negative'] == 0
    lats = [x for f in conv.frames if f.lats is not None for x in (f.lats.min(), f.lats.max())]
    lons = [x for f in conv.frames if f.lons is not None for x in (f.lons.min(), f.lons.max())]
    for t in conv.trajectories:
        lats += [p['lat'] for p in t['points']]
        lons += [p['lon'] for p in t['points']]
    if conv.frames and conv.frames[0].geojson is not None:
        from ..scenario.adapters import bbox
        for f in conv.frames:
            w, s, e, n = bbox(f.geojson)
            lats += [s, n]
            lons += [w, e]
    times = [f.valid_start for f in conv.frames] + [f.valid_end for f in conv.frames] + \
            [datetime.fromisoformat(p['t']) for t in conv.trajectories for p in t['points']]
    unc = prov.get('uncertainty', {})
    if any(f.spread is not None for f in conv.frames):
        unc = unc | {'spread_field': meta.get('spread_variable'), 'spread_note': '파일에 불확실성(분산·표준편차 등) 격자가 포함되어 있습니다.'}
    rid = (await c.execute(text("""
        INSERT INTO dispersion_runs (title, model_name, model_version, organization, source_url, license, quantity, unit, species, levels_m,
          input_format, file_path, file_sha256, run_at, valid_from, valid_to, geom_bbox, met_data, release_info, assumptions, limitations,
          uncertainty, validation, qc_report, review_status, uploaded_by, is_sample, reviewed_at, review_note)
        VALUES (:title, :mn, :mv, :org, :url, :lic, :q, :unit, :sp, :lv, :fmt, '', :sha, CAST(:run_at AS timestamptz), :vf, :vt,
          CASE WHEN CAST(:w AS double precision) IS NULL THEN NULL ELSE ST_MakeEnvelope(:w, :s, :e, :n, 4326) END,
          CAST(:met AS jsonb), CAST(:rel AS jsonb), :ass, :lim, CAST(:unc AS jsonb), :val, CAST(:qc AS jsonb), :rs, :uid, :smp,
          CASE WHEN :rs = 'approved' THEN now() END, CASE WHEN :rs = 'approved' THEN '샘플 모드 자동 승인 (실제 모델 결과 아님)' END)
        RETURNING id"""),
        {'title': meta['title'], 'mn': prov['model_name'], 'mv': prov['model_version'], 'org': prov['organization'], 'url': prov['source_url'],
         'lic': prov['license'], 'q': q, 'unit': unit or '', 'sp': [s for s in (conv.species or [meta.get('species') or '']) if s],
         'lv': conv.levels, 'fmt': fmt, 'sha': sha, 'run_at': prov.get('run_at') or meta.get('run_at'),
         'vf': min(times) if times else None, 'vt': max(times) if times else None,
         'w': min(lons) if lons else None, 's': min(lats) if lats else None, 'e': max(lons) if lons else None, 'n': max(lats) if lats else None,
         'met': json.dumps(meta.get('met_data') or {}, ensure_ascii=False), 'rel': json.dumps(meta.get('release_info') or {}, ensure_ascii=False),
         'ass': prov['assumptions'], 'lim': prov['limitations'], 'unc': json.dumps(unc, ensure_ascii=False), 'val': prov.get('validation'),
         'qc': cv.dumps(qc_rep), 'rs': 'approved' if auto_approve else 'pending', 'uid': user_id, 'smp': is_sample})).scalar_one()
    d = data_dir() / f'run-{rid}'
    d.mkdir(parents=True, exist_ok=True)
    orig = d / f'original{Path(filename).suffix or ".bin"}'
    orig.write_bytes(data)
    await c.execute(text('UPDATE dispersion_runs SET file_path = :p WHERE id = :i'), {'p': str(orig), 'i': rid})
    for i, f in enumerate(conv.frames):
        if f.geojson is not None:
            p = d / f'frame-{i:04d}.geojson'
            p.write_text(json.dumps(f.geojson), encoding='utf-8')
            kind = 'vector'
        else:
            p = d / f'frame-{i:04d}.npz'
            arrays = {'lats': f.lats.astype(np.float32), 'lons': f.lons.astype(np.float32), 'values': f.values.astype(np.float32)}
            if f.spread is not None:
                arrays['spread'] = f.spread.astype(np.float32)
            np.savez_compressed(p, **arrays)
            kind = 'grid'
        st = cv.frame_stats(f)
        await c.execute(text("""INSERT INTO dispersion_frames (run_id, idx, valid_start, valid_end, level_m, species, kind, path, vmin, vmax, nonzero, has_spread)
            VALUES (:r, :i, :vs, :ve, :lv, :sp, :k, :p, :mn, :mx, :nz, :hs)"""),
            {'r': rid, 'i': i, 'vs': f.valid_start, 've': f.valid_end, 'lv': f.level_m, 'sp': f.species, 'k': kind, 'p': str(p),
             'mn': st['vmin'], 'mx': st['vmax'], 'nz': st['nonzero'], 'hs': f.spread is not None})
    for t in conv.trajectories:
        await c.execute(text('INSERT INTO dispersion_trajectories (run_id, traj_no, points) VALUES (:r, :n, CAST(:p AS jsonb))'),
                        {'r': rid, 'n': t['traj_no'], 'p': json.dumps(t['points'])})
    return {'id': rid, 'frames': len(conv.frames), 'trajectories': len(conv.trajectories), 'warnings': conv.warnings, 'qc': qc_rep,
            'review_status': 'approved' if auto_approve else 'pending'}


@lru_cache(maxsize=64)
def load_grid(path: str) -> dict[str, np.ndarray]:
    with np.load(path) as z:
        return {k: z[k] for k in z.files}


def subset(g: dict[str, np.ndarray], bbox: tuple[float, float, float, float] | None, max_cells: int = 160_000) -> dict[str, Any]:
    lats, lons, v = g['lats'], g['lons'], g['values']
    sp = g.get('spread')
    if bbox:
        w, s, e, n = bbox
        li = np.where((lats >= s - 1e-9) & (lats <= n + 1e-9))[0]
        lo = np.where((lons >= w - 1e-9) & (lons <= e + 1e-9))[0]
        if li.size == 0 or lo.size == 0:
            return {'lats': [], 'lons': [], 'values': [], 'stride': 1}
        sl = (slice(max(0, li[0] - 1), li[-1] + 2), slice(max(0, lo[0] - 1), lo[-1] + 2))
        lats, lons, v = lats[sl[0]], lons[sl[1]], v[sl]
        sp = sp[sl] if sp is not None else None
    stride = max(1, int(np.ceil(np.sqrt(lats.size * lons.size / max_cells))))
    lats, lons, v = lats[::stride], lons[::stride], v[::stride, ::stride]
    out = {'lats': np.round(lats.astype(float), 5).tolist(), 'lons': np.round(lons.astype(float), 5).tolist(),
           'values': [[None if not np.isfinite(x) else float(f'{x:.4g}') for x in row] for row in v], 'stride': stride}
    if sp is not None:
        sp = sp[::stride, ::stride]
        out['spread'] = [[None if not np.isfinite(x) else float(f'{x:.4g}') for x in row] for row in sp]
    return out


def sample_point(g: dict[str, np.ndarray], lat: float, lon: float) -> float | None:
    """Bilinear value at a point inside the grid (None outside)."""
    lats, lons, v = g['lats'].astype(float), g['lons'].astype(float), g['values']
    if lats[0] > lats[-1]:
        lats, v = lats[::-1], v[::-1]
    if not (lats[0] <= lat <= lats[-1] and lons[0] <= lon <= lons[-1]):
        return None
    i = int(np.clip(np.searchsorted(lats, lat) - 1, 0, lats.size - 2))
    j = int(np.clip(np.searchsorted(lons, lon) - 1, 0, lons.size - 2))
    ty = (lat - lats[i]) / (lats[i + 1] - lats[i]) if lats[i + 1] != lats[i] else 0
    tx = (lon - lons[j]) / (lons[j + 1] - lons[j]) if lons[j + 1] != lons[j] else 0
    q = v[i:i + 2, j:j + 2].astype(float)
    if not np.all(np.isfinite(q)):
        return None
    return float((q[0, 0] * (1 - tx) + q[0, 1] * tx) * (1 - ty) + (q[1, 0] * (1 - tx) + q[1, 1] * tx) * ty)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)
