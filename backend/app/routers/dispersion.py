"""Atmospheric-dispersion MODEL RESULTS (computed elsewhere, imported here): runs, metadata, timeline, frames, trajectories,
model-vs-observation comparison, upload and independent review."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..dispersion import compare as cmp
from ..dispersion.store import QUANTITY_KO, ImportFailed, import_run, load_grid, subset
from ..security import ROLE_RANK, User, require

router = APIRouter(prefix='/api/dispersion', tags=['dispersion'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]

RUN_COLS = """id, title, model_name, model_version, organization, source_url, license, quantity, unit, species, levels_m, input_format,
    run_at, valid_from, valid_to, met_data, release_info, assumptions, limitations, uncertainty, validation, qc_report, review_status,
    review_note, reviewed_at, created_at, is_sample,
    CASE WHEN geom_bbox IS NULL THEN NULL ELSE ARRAY[ST_XMin(geom_bbox), ST_YMin(geom_bbox), ST_XMax(geom_bbox), ST_YMax(geom_bbox)] END AS bbox"""


def _op(u: User) -> bool:
    return ROLE_RANK.get(u.role, 0) >= ROLE_RANK['operator']


def _label(r: dict[str, Any]) -> dict[str, Any]:
    return r | {'kind': 'model', 'quantity_ko': QUANTITY_KO.get(r['quantity'], r['quantity']),
                'label_ko': ('샘플 — 실제 모델 결과 아님 · ' if r['is_sample'] else '') + '모델 예측값 (관측값 아님)',
                'time_note_ko': 'valid_from~valid_to는 모델이 계산한 예측(또는 재현) 유효시간입니다. 관측 시각과 다릅니다.'}


async def _run(c: AsyncConnection, rid: int, user: User) -> dict[str, Any]:
    r = rows(await c.execute(text(f'SELECT {RUN_COLS} FROM dispersion_runs WHERE id = :i'), {'i': rid}))
    if not r or (r[0]['review_status'] != 'approved' and not _op(user)):
        raise HTTPException(404, 'dispersion run not found')
    return r[0]


@router.get('/runs')
async def runs(user: Viewer, c: DB, status: Literal['approved', 'pending', 'rejected', 'all'] = 'approved',
               include_sample: bool = True) -> dict[str, Any]:
    if status != 'approved' and not _op(user):
        raise HTTPException(403, 'operator role required for unreviewed runs')
    cond, p = [], {}
    if status != 'all':
        cond.append('review_status = :st')
        p['st'] = status
    if not include_sample:
        cond.append('NOT is_sample')
    where = ('WHERE ' + ' AND '.join(cond)) if cond else ''
    items = [_label(r) for r in rows(await c.execute(text(f'SELECT {RUN_COLS} FROM dispersion_runs {where} ORDER BY created_at DESC LIMIT 200'), p))]
    return {'count': len(items), 'items': items}


@router.get('/metadata')
async def metadata(user: Viewer, c: DB, run_id: int) -> dict[str, Any]:
    """Provenance, meteorological input, uncertainty, QC report and the frame/level/species inventory of one run."""
    r = await _run(c, run_id, user)
    inv = rows(await c.execute(text("""SELECT level_m, species, count(*) AS frames, min(valid_start) AS first, max(valid_end) AS last,
        bool_or(has_spread) AS has_spread, max(vmax) AS vmax FROM dispersion_frames WHERE run_id = :i GROUP BY level_m, species ORDER BY level_m, species"""),
        {'i': run_id}))
    ntraj = (await c.execute(text('SELECT count(*) FROM dispersion_trajectories WHERE run_id = :i'), {'i': run_id})).scalar_one()
    return _label(r) | {'inventory': inv, 'trajectories': ntraj, 'comparable_with_stations': r['quantity'] in cmp.COMPARABLE}


@router.get('/timeline')
async def timeline(user: Viewer, c: DB, run_id: int, level_m: float | None = None, species: str | None = None) -> dict[str, Any]:
    r = await _run(c, run_id, user)
    cond, p = ['run_id = :i'], {'i': run_id}
    if level_m is not None:
        cond.append('level_m = :lv')
        p['lv'] = level_m
    if species is not None:
        cond.append('species = :sp')
        p['sp'] = species
    fr = rows(await c.execute(text(f"""SELECT idx, valid_start, valid_end, level_m, species, kind, vmin, vmax, nonzero, has_spread
        FROM dispersion_frames WHERE {' AND '.join(cond)} ORDER BY valid_start, level_m, species"""), p))
    return {'run_id': run_id, 'quantity': r['quantity'], 'unit': r['unit'], 'is_sample': r['is_sample'], 'count': len(fr), 'frames': fr,
            'global_vmax': max((f['vmax'] or 0 for f in fr), default=None), 'label_ko': _label(r)['label_ko']}


@router.get('/forecast')
async def forecast(user: Viewer, c: DB, response: Response, run_id: int, idx: int | None = None, time: datetime | None = None,
                   level_m: float | None = None, species: str | None = None, bbox: str | None = None,
                   max_cells: int = Query(60_000, ge=100, le=400_000)) -> dict[str, Any]:
    """One frame of a run (grid values + optional uncertainty spread, or vector GeoJSON), labelled as MODEL output."""
    r = await _run(c, run_id, user)
    cond, p = ['run_id = :i'], {'i': run_id}
    if idx is not None:
        cond.append('idx = :x')
        p['x'] = idx
    if level_m is not None:
        cond.append('level_m = :lv')
        p['lv'] = level_m
    if species is not None:
        cond.append('species = :sp')
        p['sp'] = species
    order = 'ORDER BY abs(extract(epoch FROM valid_start - CAST(:t AS timestamptz))), level_m' if time else 'ORDER BY valid_start, level_m'
    if time:
        p['t'] = time
    f = rows(await c.execute(text(f"SELECT idx, valid_start, valid_end, level_m, species, kind, path, vmin, vmax, has_spread FROM dispersion_frames WHERE {' AND '.join(cond)} {order} LIMIT 1"), p))
    if not f:
        raise HTTPException(404, 'no frame matches')
    fr = f[0]
    response.headers['Cache-Control'] = 'public, max-age=300' if r['review_status'] == 'approved' else 'no-store'
    head = {'run_id': run_id, 'kind': 'model', 'label_ko': _label(r)['label_ko'], 'is_sample': r['is_sample'], 'quantity': r['quantity'],
            'quantity_ko': QUANTITY_KO.get(r['quantity']), 'unit': r['unit'], 'model': f"{r['model_name']} {r['model_version']}",
            'frame': {k: fr[k] for k in ('idx', 'valid_start', 'valid_end', 'level_m', 'species', 'vmin', 'vmax', 'has_spread')}}
    if fr['kind'] == 'vector':
        return head | {'format': 'geojson', 'geojson': json.loads(Path(fr['path']).read_text(encoding='utf-8'))}
    bb = None
    if bbox:
        try:
            w, s, e, n = (float(x) for x in bbox.split(','))
            bb = (w, s, e, n)
        except ValueError:
            raise HTTPException(422, 'bbox must be west,south,east,north')
    return head | {'format': 'grid', **subset(load_grid(fr['path']), bb, max_cells)}


@router.get('/trajectories')
async def trajectories(user: Viewer, c: DB, run_id: int) -> dict[str, Any]:
    r = await _run(c, run_id, user)
    tr = rows(await c.execute(text('SELECT traj_no, points FROM dispersion_trajectories WHERE run_id = :i ORDER BY traj_no'), {'i': run_id}))
    return {'run_id': run_id, 'kind': 'model', 'label_ko': _label(r)['label_ko'], 'is_sample': r['is_sample'], 'count': len(tr), 'items': tr,
            'note_ko': '궤적은 공기 덩어리가 이동한 경로(모델 계산)입니다. 농도나 선량을 나타내지 않습니다.'}


@router.get('/compare')
async def compare(user: Viewer, c: DB, run_id: int, time: datetime | None = None, level_m: float | None = None) -> dict[str, Any]:
    await _run(c, run_id, user)
    try:
        return await cmp.compare(c, run_id, time, level_m)
    except cmp.NotComparable as e:
        raise HTTPException(409, str(e))


@router.post('/runs', status_code=201)
async def upload(user: Operator, c: DB, request: Request, file: UploadFile = File(...),
                 meta: str = Form(..., description='JSON: {title, format, quantity, unit?, variable?, spread_variable?, species?, levels?, '
                                                   'met_data{}, release_info{}, provenance{model_name, model_version, organization, source_url, license, '
                                                   'assumptions[], limitations[], uncertainty, run_at?, validation?}}')) -> dict[str, Any]:
    lim = get_settings().dispersion_max_upload_mb * 1024 * 1024
    data = await file.read(lim + 1)
    if len(data) > lim:
        raise HTTPException(413, 'file too large')
    try:
        m = json.loads(meta)
    except json.JSONDecodeError as e:
        raise HTTPException(422, f'invalid meta JSON: {e}')
    if not isinstance(m, dict):
        raise HTTPException(422, 'meta must be an object')
    try:
        res = await import_run(c, data, file.filename or 'upload.bin', m, user_id=user.id)
    except ImportFailed as e:
        raise HTTPException(422, {'errors': e.errors})
    await audit(c, 'dispersion_upload', user=user, target=str(res['id']),
                detail={'title': m.get('title'), 'format': m.get('format'), 'frames': res['frames'], 'model': (m.get('provenance') or {}).get('model_name')}, request=request)
    return res | {'note': '관리자 검토 후 승인되면 공개됩니다.'}


class Review(BaseModel):
    decision: Literal['approve', 'reject']
    note: str = Field('', max_length=2000)


@router.post('/runs/{rid}/review')
async def review(rid: int, body: Review, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = rows(await c.execute(text('SELECT uploaded_by, is_sample FROM dispersion_runs WHERE id = :i'), {'i': rid}))
    if not r:
        raise HTTPException(404, 'dispersion run not found')
    if r[0]['uploaded_by'] == user.id and body.decision == 'approve' and not get_settings().scenario_allow_self_review:
        raise HTTPException(403, 'a run must be approved by someone other than its uploader')
    st = 'approved' if body.decision == 'approve' else 'rejected'
    await c.execute(text('UPDATE dispersion_runs SET review_status = :s, review_note = :n, reviewed_by = :u, reviewed_at = :t WHERE id = :i'),
                    {'s': st, 'n': body.note or None, 'u': user.id, 't': datetime.now(timezone.utc), 'i': rid})
    await audit(c, f'dispersion_{st}', user=user, target=str(rid), detail={'note': body.note}, request=request)
    return {'id': rid, 'review_status': st}


@router.delete('/runs/{rid}')
async def delete(rid: int, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = rows(await c.execute(text('DELETE FROM dispersion_runs WHERE id = :i RETURNING file_path'), {'i': rid}))
    if not r:
        raise HTTPException(404, 'dispersion run not found')
    import shutil
    if r[0]['file_path']:
        shutil.rmtree(Path(r[0]['file_path']).parent, ignore_errors=True)
    await audit(c, 'dispersion_delete', user=user, target=str(rid), request=request)
    return {'ok': True}
