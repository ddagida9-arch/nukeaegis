"""Nuclear-disaster EDUCATION scenarios and reviewed external model outputs.

• Scenario settings only drive visuals and teaching content — no damage numbers are produced here.
• Hazard layers come from model_outputs: uploaded by an operator with full provenance, visible to the public
  only after an admin (other than the uploader, unless SCENARIO_ALLOW_SELF_REVIEW=true) approves them.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..scenario import adapters as ad
from ..security import ROLE_RANK, User, require

router = APIRouter(prefix='/api', tags=['scenario'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]
SEED = Path(__file__).resolve().parents[2] / 'seed'


@lru_cache
def reference() -> dict[str, Any]:
    return json.loads((SEED / 'scenario_reference.json').read_text(encoding='utf-8'))


def is_operator(u: User) -> bool:
    return ROLE_RANK.get(u.role, 0) >= ROLE_RANK['operator']


# ------------------------------------------------------------------ models
class Location(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    name: str = Field('', max_length=120)
    virtual_city: bool = True


class Settings(BaseModel):
    """Presentation settings. visual_class only scales the on-screen effect; it is not a yield."""
    location: Location
    burst: Literal['air', 'surface'] = 'air'
    visual_class: Literal['S', 'M', 'L'] = 'M'
    local_time: str = Field('11:00', pattern=r'^([01]\d|2[0-3]):[0-5]\d$')
    date: str | None = Field(None, pattern=r'^\d{4}-\d{2}-\d{2}$')
    lighting: Literal['day', 'night', 'auto'] = 'auto'
    camera: Literal['map', 'orbit', 'ground'] = 'orbit'
    wind_to_deg: float = Field(90, ge=0, lt=360)
    focus: list[Literal['thermal', 'blast', 'initial_radiation', 'fallout', 'building_protection', 'indoor_outdoor']] = []

    model_config = {'extra': 'forbid'}


class ScenarioIn(BaseModel):
    slug: str = Field(..., pattern=r'^[a-z0-9][a-z0-9-]{1,62}$')
    title_ko: str = Field(..., min_length=1, max_length=160)
    title_en: str = Field('', max_length=160)
    summary_ko: str = Field('', max_length=2000)
    settings: Settings
    status: Literal['draft', 'published'] = 'draft'


class ScenarioPatch(BaseModel):
    title_ko: str | None = Field(None, min_length=1, max_length=160)
    title_en: str | None = Field(None, max_length=160)
    summary_ko: str | None = Field(None, max_length=2000)
    settings: Settings | None = None
    status: Literal['draft', 'published'] | None = None


class OutputIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    layer_kind: Literal['thermal', 'blast', 'initial_radiation', 'fallout', 'building_protection', 'shelter_exposure', 'other']
    scenario_id: int | None = None
    provenance: dict[str, Any]
    format: Literal['geojson', '3dtiles'] = 'geojson'
    geojson: dict[str, Any] | None = None
    tileset_url: str | None = None
    tileset: dict[str, Any] | None = Field(None, description='the tileset.json content, checked at registration')

    @field_validator('provenance')
    @classmethod
    def _prov(cls, v: dict[str, Any]) -> dict[str, Any]:
        return v  # validated by the adapter so all problems are reported together


class Review(BaseModel):
    decision: Literal['approve', 'reject']
    note: str = Field('', max_length=2000)


# ------------------------------------------------------------------ reference & presets
@router.get('/scenario/reference')
async def get_reference(_: Viewer, response: Response) -> dict[str, Any]:
    """Teaching content: concepts, protective actions, timeline cues, official links — each with sources."""
    response.headers['Cache-Control'] = 'public, max-age=3600'
    return reference()


SC_COLS = 'id, slug, title_ko, title_en, summary_ko, settings, is_preset, status, created_at, updated_at'


@router.get('/scenarios')
async def list_scenarios(user: Viewer, c: DB, response: Response, include_drafts: bool = False) -> dict[str, Any]:
    response.headers['Cache-Control'] = 'no-store' if include_drafts else 'public, max-age=120'
    where = '' if include_drafts and is_operator(user) else "WHERE status = 'published'"
    items = rows(await c.execute(text(f'SELECT {SC_COLS} FROM edu_scenarios {where} ORDER BY is_preset DESC, id')))
    return {'count': len(items), 'items': items, 'disclaimer': reference()['disclaimer']}


async def _scenario(c: AsyncConnection, key: str, user: User) -> dict[str, Any]:
    col = 'id' if key.isdigit() else 'slug'
    r = rows(await c.execute(text(f'SELECT {SC_COLS} FROM edu_scenarios WHERE {col} = :k'), {'k': int(key) if key.isdigit() else key}))
    if not r or (r[0]['status'] != 'published' and not is_operator(user)):
        raise HTTPException(404, 'scenario not found')
    return r[0]


@router.get('/scenarios/{key}')
async def get_scenario(key: str, user: Viewer, c: DB) -> dict[str, Any]:
    return await _scenario(c, key, user)


@router.post('/scenarios', status_code=201)
async def create_scenario(body: ScenarioIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    if (await c.execute(text('SELECT 1 FROM edu_scenarios WHERE slug = :s'), {'s': body.slug})).first():
        raise HTTPException(409, 'slug already exists')
    r = (await c.execute(text("""INSERT INTO edu_scenarios (slug, title_ko, title_en, summary_ko, settings, status, created_by)
        VALUES (:slug, :tk, :te, :sk, CAST(:st AS jsonb), :status, :uid) RETURNING id"""),
        {'slug': body.slug, 'tk': body.title_ko, 'te': body.title_en, 'sk': body.summary_ko, 'st': body.settings.model_dump_json(),
         'status': body.status, 'uid': user.id})).scalar_one()
    await audit(c, 'scenario_create', user=user, target=body.slug, request=request)
    return {'id': r}


@router.patch('/scenarios/{sid}')
async def patch_scenario(sid: int, body: ScenarioPatch, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    cur = rows(await c.execute(text('SELECT is_preset FROM edu_scenarios WHERE id = :i'), {'i': sid}))
    if not cur:
        raise HTTPException(404, 'scenario not found')
    if cur[0]['is_preset'] and user.role != 'admin':
        raise HTTPException(403, 'preset scenarios can only be changed by an admin')
    ch = body.model_dump(exclude_none=True)
    if not ch:
        raise HTTPException(422, 'nothing to change')
    sets, params = [], {'i': sid}
    for k, v in ch.items():
        if k == 'settings':
            sets.append('settings = CAST(:settings AS jsonb)')
            params['settings'] = body.settings.model_dump_json()  # type: ignore[union-attr]
        else:
            sets.append(f'{k} = :{k}')
            params[k] = v
    await c.execute(text(f"UPDATE edu_scenarios SET {', '.join(sets)}, updated_at = now() WHERE id = :i"), params)
    await audit(c, 'scenario_update', user=user, target=str(sid), detail={'fields': list(ch)}, request=request)
    return {'ok': True}


@router.delete('/scenarios/{sid}')
async def delete_scenario(sid: int, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    cur = rows(await c.execute(text('SELECT is_preset FROM edu_scenarios WHERE id = :i'), {'i': sid}))
    if not cur:
        raise HTTPException(404, 'scenario not found')
    if cur[0]['is_preset']:
        raise HTTPException(409, 'preset scenarios cannot be deleted')
    await c.execute(text('DELETE FROM edu_scenarios WHERE id = :i'), {'i': sid})
    await audit(c, 'scenario_delete', user=user, target=str(sid), request=request)
    return {'ok': True}


# ------------------------------------------------------------------ model outputs
OUT_COLS = """id, scenario_id, title, layer_kind, format, tileset_url, tileset_meta, feature_count, provenance, sha256,
    review_status, review_note, reviewed_at, created_at,
    CASE WHEN geom_bbox IS NULL THEN NULL ELSE ARRAY[ST_XMin(geom_bbox), ST_YMin(geom_bbox), ST_XMax(geom_bbox), ST_YMax(geom_bbox)] END AS bbox"""
LABEL = {'kind': 'model_output', 'label_ko': '외부 모델 결과 (시각 연출 아님)',
         'note_ko': '이 레이어는 등록된 외부 모델의 출력입니다. 모델의 가정·불확실성·적용 한계 안에서만 의미가 있습니다.'}


def _public(o: dict[str, Any]) -> dict[str, Any]:
    return o | LABEL | {'geojson_url': f"/api/model-outputs/{o['id']}/geojson" if o['format'] == 'geojson' else None}


@router.get('/model-outputs')
async def list_outputs(user: Viewer, c: DB, scenario_id: int | None = None,
                       status: Literal['approved', 'pending', 'rejected', 'all'] = 'approved') -> dict[str, Any]:
    if status != 'approved' and not is_operator(user):
        raise HTTPException(403, 'operator role required to list unreviewed outputs')
    cond, p = [], {}
    if status != 'all':
        cond.append('review_status = :st')
        p['st'] = status
    if scenario_id is not None:
        cond.append('(scenario_id = :sid OR scenario_id IS NULL)')
        p['sid'] = scenario_id
    where = ('WHERE ' + ' AND '.join(cond)) if cond else ''
    items = [_public(o) for o in rows(await c.execute(text(f'SELECT {OUT_COLS} FROM model_outputs {where} ORDER BY created_at DESC LIMIT 200'), p))]
    return {'count': len(items), 'items': items}


async def _output(c: AsyncConnection, oid: int, user: User, cols: str = OUT_COLS) -> dict[str, Any]:
    r = rows(await c.execute(text(f'SELECT {cols}, review_status AS _rs FROM model_outputs WHERE id = :i'), {'i': oid}))
    if not r or (r[0]['_rs'] != 'approved' and not is_operator(user)):
        raise HTTPException(404, 'model output not found')
    r[0].pop('_rs')
    return r[0]


@router.get('/model-outputs/{oid}')
async def get_output(oid: int, user: Viewer, c: DB) -> dict[str, Any]:
    return _public(await _output(c, oid, user))


@router.get('/model-outputs/{oid}/geojson')
async def get_output_geojson(oid: int, user: Viewer, c: DB, response: Response) -> dict[str, Any]:
    o = await _output(c, oid, user, 'geojson, format, review_status, provenance, layer_kind, title')
    if o['format'] != 'geojson':
        raise HTTPException(404, 'this output is a 3D Tiles layer')
    response.headers['Cache-Control'] = 'public, max-age=300' if o['review_status'] == 'approved' else 'no-store'
    fc = o['geojson']
    # RFC 7946 allows foreign members: provenance travels with the data
    return fc | {'k_global': {'layer_kind': o['layer_kind'], 'title': o['title'], 'review_status': o['review_status'], 'provenance': o['provenance']} | LABEL}


async def _store(c: AsyncConnection, user: User, request: Request, *, title: str, kind: str, scenario_id: int | None,
                 prov: dict[str, Any], fmt: str, fc: dict[str, Any] | None = None, url: str | None = None,
                 meta: dict[str, Any] | None = None, warnings: list[str] | None = None) -> dict[str, Any]:
    if scenario_id is not None and not (await c.execute(text('SELECT 1 FROM edu_scenarios WHERE id = :i'), {'i': scenario_id})).first():
        raise HTTPException(422, 'scenario_id does not exist')
    if fc is not None:
        w, s, e, n = ad.bbox(fc)
        sha = ad.digest(fc)
        count = len(fc['features'])
    else:
        bb = (meta or {}).get('bbox')
        w, s, e, n = bb if bb else (None, None, None, None)
        sha = ad.digest({'url': url, 'meta': meta})
        count = 0
    if (await c.execute(text('SELECT 1 FROM model_outputs WHERE sha256 = :h AND COALESCE(scenario_id, 0) = COALESCE(CAST(:sid AS bigint), 0)'),
                        {'h': sha, 'sid': scenario_id})).first():
        raise HTTPException(409, 'identical output already registered')
    if w is not None and (e - w < 1e-9 or n - s < 1e-9):  # point-like extent → small envelope
        w, s, e, n = w - 1e-6, s - 1e-6, e + 1e-6, n + 1e-6
    oid = (await c.execute(text("""INSERT INTO model_outputs (scenario_id, title, layer_kind, format, geojson, tileset_url, tileset_meta, geom_bbox,
            feature_count, provenance, sha256, uploaded_by)
        VALUES (:sid, :title, :kind, :fmt, CAST(:fc AS jsonb), :url, CAST(:meta AS jsonb),
            CASE WHEN CAST(:w AS double precision) IS NULL THEN NULL ELSE ST_MakeEnvelope(:w, :s, :e, :n, 4326) END,
            :cnt, CAST(:prov AS jsonb), :sha, :uid) RETURNING id"""),
        {'sid': scenario_id, 'title': title, 'kind': kind, 'fmt': fmt, 'fc': json.dumps(fc) if fc is not None else None, 'url': url,
         'meta': json.dumps(meta) if meta is not None else None, 'w': w, 's': s, 'e': e, 'n': n, 'cnt': count,
         'prov': json.dumps(prov, ensure_ascii=False), 'sha': sha, 'uid': user.id})).scalar_one()
    await audit(c, 'model_output_upload', user=user, target=str(oid), detail={'title': title, 'kind': kind, 'format': fmt, 'model': prov.get('model_name'),
                                                                                'version': prov.get('model_version'), 'features': count}, request=request)
    return {'id': oid, 'review_status': 'pending', 'feature_count': count, 'warnings': warnings or [],
            'note': '관리자 검토 후 승인되면 공개 지도에 표시됩니다.'}


@router.post('/model-outputs', status_code=201)
async def upload_output(body: OutputIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    errs: list[str] = []
    prov: dict[str, Any] = {}
    try:
        prov = ad.validate_provenance(body.provenance)
    except ad.AdapterError as e:
        errs += e.errors
    if body.format == 'geojson':
        if body.geojson is None:
            raise HTTPException(422, {'errors': errs + ['geojson is required for format=geojson']})
        try:
            fc, warns = ad.normalize_geojson(body.geojson)
        except ad.AdapterError as e:
            raise HTTPException(422, {'errors': errs + e.errors})
        if errs:
            raise HTTPException(422, {'errors': errs})
        return await _store(c, user, request, title=body.title, kind=body.layer_kind, scenario_id=body.scenario_id, prov=prov, fmt='geojson', fc=fc, warnings=warns)
    try:
        meta = ad.validate_tileset(body.tileset_url or '', body.tileset)
    except ad.AdapterError as e:
        raise HTTPException(422, {'errors': errs + e.errors})
    if errs:
        raise HTTPException(422, {'errors': errs})
    return await _store(c, user, request, title=body.title, kind=body.layer_kind, scenario_id=body.scenario_id, prov=prov, fmt='3dtiles',
                        url=body.tileset_url, meta=meta)


@router.post('/model-outputs/kml', status_code=201)
async def upload_kml(user: Operator, c: DB, request: Request, file: UploadFile = File(...),
                     meta: str = Form(..., description='JSON: {title, layer_kind, scenario_id?, provenance}')) -> dict[str, Any]:
    """KML/KMZ contour files (e.g. HotSpot 'TEDE / Deposition Contour File') → GeoJSON layer."""
    limit = get_settings().scenario_max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, 'file too large')
    try:
        m = json.loads(meta)
        info = OutputIn.model_validate(m | {'format': 'geojson', 'geojson': {'type': 'FeatureCollection', 'features': []}})
    except (json.JSONDecodeError, ValueError) as e:
        raise HTTPException(422, f'invalid meta: {e}')
    errs: list[str] = []
    try:
        prov = ad.validate_provenance(info.provenance)
    except ad.AdapterError as e:
        errs += e.errors
        prov = {}
    try:
        fc, warns = ad.kml_to_geojson(data, file.filename or '')
    except ad.AdapterError as e:
        raise HTTPException(422, {'errors': errs + e.errors})
    if errs:
        raise HTTPException(422, {'errors': errs})
    prov = prov | {'input_format': 'KML' if not (file.filename or '').lower().endswith('.kmz') else 'KMZ', 'input_filename': (file.filename or '')[:200]}
    return await _store(c, user, request, title=info.title, kind=info.layer_kind, scenario_id=info.scenario_id, prov=prov, fmt='geojson', fc=fc, warnings=warns)


@router.post('/model-outputs/{oid}/review')
async def review_output(oid: int, body: Review, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = rows(await c.execute(text('SELECT uploaded_by, review_status FROM model_outputs WHERE id = :i'), {'i': oid}))
    if not r:
        raise HTTPException(404, 'model output not found')
    if r[0]['uploaded_by'] == user.id and body.decision == 'approve' and not get_settings().scenario_allow_self_review:
        raise HTTPException(403, 'an output must be approved by someone other than its uploader')
    st = 'approved' if body.decision == 'approve' else 'rejected'
    await c.execute(text('UPDATE model_outputs SET review_status = :st, review_note = :n, reviewed_by = :u, reviewed_at = :t WHERE id = :i'),
                    {'st': st, 'n': body.note or None, 'u': user.id, 't': datetime.now(timezone.utc), 'i': oid})
    await audit(c, f'model_output_{st}', user=user, target=str(oid), detail={'note': body.note}, request=request)
    return {'id': oid, 'review_status': st}


@router.delete('/model-outputs/{oid}')
async def delete_output(oid: int, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    n = (await c.execute(text('DELETE FROM model_outputs WHERE id = :i'), {'i': oid})).rowcount
    if not n:
        raise HTTPException(404, 'model output not found')
    await audit(c, 'model_output_delete', user=user, target=str(oid), request=request)
    return {'ok': True}


@router.get('/scenarios/{key}/layers')
async def scenario_layers(key: str, user: Viewer, c: DB, include_unreviewed: bool = Query(False)) -> dict[str, Any]:
    sc = await _scenario(c, key, user)
    status = 'all' if include_unreviewed and is_operator(user) else 'approved'
    out = await list_outputs(user, c, scenario_id=sc['id'], status=status)
    return {'scenario_id': sc['id'], **out,
            'empty_note_ko': None if out['count'] else '이 시나리오에 승인된 외부 모델 결과가 없습니다. 지도에는 피해·위험 구역을 표시하지 않습니다.'}
