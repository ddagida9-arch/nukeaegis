"""Shelter administration: public-data sync, facility registration, attribute corrections, photos, protection documents,
entrances, verified 3D/BIM models, capacity & operating status, review/approval and the change history (audit log).

Every proposal (registration, attribute change, document, photo, entrance, model) starts 'pending' and takes effect only
when someone other than the submitter approves it (SHELTER_ALLOW_SELF_REVIEW=false). Operational values — operating
status, available-now capacity, real-time occupancy — are applied immediately by an operator and logged with their time.
"""
from __future__ import annotations

import hashlib
import io
import json
import pathlib
from datetime import date, datetime, timezone
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, HttpUrl
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..pipeline.runner import import_shelter_csv, run_shelter_source
from ..security import User, require
from ..shelters import fields as F
from ..shelters import grade as G
from ..shelters import quality as Q
from ..shelters import service as S
from .shelters import filters

router = APIRouter(prefix='/api/admin/shelters', tags=['shelter-admin'])
Operator = Annotated[User, Depends(require('operator'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]


def tgt(sid: int) -> str:
    return f'shelter:{sid}'


async def _exists(c: AsyncConnection, sid: int) -> Any:
    r = (await c.execute(text('SELECT id, origin, publish_status, source_id FROM shelters WHERE id = :i'), {'i': sid})).first()
    if r is None:
        raise HTTPException(404, 'shelter not found')
    return r


def _files_dir(kind: str) -> pathlib.Path:
    p = pathlib.Path(get_settings().shelter_files_dir) / kind
    p.mkdir(parents=True, exist_ok=True)
    return p


async def _read_upload(file: UploadFile) -> bytes:
    lim = get_settings().shelter_max_upload_mb * 1024 * 1024
    data = await file.read(lim + 1)
    if len(data) > lim:
        raise HTTPException(413, f'file too large (max {get_settings().shelter_max_upload_mb} MB)')
    if not data:
        raise HTTPException(422, 'empty file')
    return data


# ------------------------------------------------------------------ sources & sync
@router.get('/sources')
async def sources(_: Operator, c: DB) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT s.key, s.name, s.provider, s.url, s.license, s.terms_url, s.enabled, s.interval_s, s.requires_key, s.config,
               s.last_run_at, s.last_success_at, s.last_status, s.last_error, s.last_count,
               (SELECT count(*) FROM shelters x WHERE x.source_id = s.id AND x.publish_status = 'published') AS published
        FROM data_sources s WHERE s.category = 'shelter' ORDER BY s.key""")))


@router.post('/sync')
async def sync(user: Operator, c: DB, request: Request, source: str = Query('mois_shelter_file', max_length=60),
               file: UploadFile | None = File(None)) -> dict[str, Any]:
    """Run a shelter source now: download its configured file/API, or ingest an uploaded official file (CSV or ZIP)."""
    src = (await c.execute(text("SELECT * FROM data_sources WHERE key = :k AND category = 'shelter'"), {'k': source})).first()
    if src is None:
        raise HTTPException(404, 'shelter source not found')
    if source == 'shelter_admin':
        raise HTTPException(422, '관리자 등록 시설은 동기화 대상이 아닙니다')
    if not (src.config or {}).get('etl'):
        raise HTTPException(422, 'this source has no ETL')
    if file is not None:
        data = await _read_upload(file)
        out = (await import_shelter_csv(data, source, triggered_by=f"upload:{user.get('email')}"))['sync']
    else:
        out = await run_shelter_source(src, force=True, triggered_by=f"manual:{user.get('email')}")
    await audit(c, 'shelter_sync', user=user, target=source, detail={k: v for k, v in out.items() if k != 'notes'}, request=request)
    return out


@router.get('/sync-runs')
async def sync_runs(_: Operator, c: DB, limit: int = Query(30, ge=1, le=200)) -> list[dict[str, Any]]:
    return rows(await c.execute(text('SELECT * FROM shelter_sync_runs ORDER BY id DESC LIMIT :l'), {'l': limit}))


@router.get('/quality')
async def quality(_: Operator, c: DB, code: str | None = Query(None, max_length=60), limit: int = Query(50, ge=1, le=500)) -> dict[str, Any]:
    out = await Q.summary(c)
    if code:
        out['items'] = rows(await c.execute(text("""SELECT q.code, q.severity, q.detail, s.id, s.name, s.address_road, s.sido, src.key AS source_key
            FROM shelter_quality_issues q JOIN shelters s ON s.id = q.shelter_id JOIN data_sources src ON src.id = s.source_id
            WHERE q.code = :c ORDER BY s.id LIMIT :l"""), {'c': code, 'l': limit}))
    return out


@router.post('/quality/recheck')
async def quality_recheck(user: Operator, c: DB, request: Request) -> dict[str, Any]:
    n = await G.recompute(c)
    out = await Q.check(c)
    await audit(c, 'shelter_quality_recheck', user=user, detail={'grade_changes': n, 'issues': out}, request=request)
    return {'grade_changes': n, 'issues': out}


# ------------------------------------------------------------------ search & detail (includes unpublished)
@router.get('')
async def admin_list(_: Operator, c: DB, f: Annotated[S.Filters, Depends(filters)], status: str | None = Query(None, description='published,pending,rejected,removed'),
                     origin: Literal['public', 'admin'] | None = None, limit: int = Query(100, ge=1, le=1000), offset: int = Query(0, ge=0)) -> dict[str, Any]:
    f.include_unpublished = True
    where, p = f.where()
    extra = []
    if status:
        extra.append('s.publish_status = ANY(:pst)')
        p['pst'] = [x for x in status.split(',') if x]
    if origin:
        extra.append('s.origin = :org')
        p['org'] = origin
    if extra:
        where = (where + ' AND ' if where else ' WHERE ') + ' AND '.join(extra)
    total = (await c.execute(text(f'SELECT count(*) {S.FROM}{where}'), p)).scalar_one()
    rs = await c.execute(text(f"""SELECT {S.COLS}, s.publish_status AS pst,
        (SELECT count(*) FROM shelter_quality_issues q WHERE q.shelter_id = s.id AND q.severity <> 'info') AS issues
        {S.FROM}{where} ORDER BY s.id DESC LIMIT :lim OFFSET :off"""), {**p, 'lim': limit, 'off': offset})
    items = []
    for r in rs:
        d = dict(r._mapping)
        items.append({**S.summary(d), 'publish_status': d['pst'], 'issues': d['issues']})
    return {'total': total, 'items': items}


@router.get('/{sid:int}')
async def admin_detail(sid: int, _: Operator, c: DB) -> dict[str, Any]:
    d = await S.detail(c, sid, admin=True)
    if d is None:
        raise HTTPException(404, 'shelter not found')
    d['changes'] = rows(await c.execute(text("""SELECT ch.*, u.email AS submitted_by_email, r.email AS reviewed_by_email FROM shelter_changes ch
        LEFT JOIN users u ON u.id = ch.submitted_by LEFT JOIN users r ON r.id = ch.reviewed_by WHERE ch.shelter_id = :i ORDER BY ch.id DESC"""), {'i': sid}))
    return d


@router.get('/{sid:int}/history')
async def history(sid: int, _: Operator, c: DB, limit: int = Query(200, ge=1, le=1000)) -> dict[str, Any]:
    await _exists(c, sid)
    audit_rows = rows(await c.execute(text("""SELECT id, at, actor, action, detail FROM audit_logs WHERE target = :t ORDER BY id DESC LIMIT :l"""),
                                      {'t': tgt(sid), 'l': limit}))
    cap = rows(await c.execute(text('SELECT kind, value, source, recorded_at, recorded_by FROM shelter_capacity_log WHERE shelter_id = :i ORDER BY id DESC LIMIT :l'),
                               {'i': sid, 'l': limit}))
    return {'audit': audit_rows, 'capacity_log': cap}


# ------------------------------------------------------------------ registration
class NewShelter(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    address_road: str | None = Field(None, max_length=300)
    address_jibun: str | None = Field(None, max_length=300)
    lat: float = Field(ge=33, le=39)
    lon: float = Field(ge=124, le=132)
    facility_type: str | None = Field(None, max_length=60)
    is_underground: bool | None = None
    capacity: int | None = Field(None, ge=0, description='운영기관이 정한 수용인원 (공시값이 아니면 비워 두고 현장 검증값으로 제안)')
    area_m2: float | None = Field(None, ge=0)
    manager_org: str | None = Field(None, max_length=120)
    manager_tel: str | None = Field(None, max_length=40)
    evidence: str = Field(min_length=3, max_length=1000, description='등록 근거 (공문, 현장조사 등)')


@router.post('')
async def register(body: NewShelter, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    from ..shelters.etl import region, type_group
    src = (await c.execute(text("SELECT id, license FROM data_sources WHERE key = 'shelter_admin'"))).first()
    sido, sgg = region(body.address_road or body.address_jibun)
    ext = 'admin-' + hashlib.sha1(f'{body.name}|{body.lat:.6f}|{body.lon:.6f}|{datetime.now(timezone.utc).isoformat()}'.encode()).hexdigest()[:12]
    sid = (await c.execute(text("""INSERT INTO shelters (source_id, external_id, name, facility_type, address_road, address_jibun, geom, capacity, area_m2,
          is_underground, manager_org, manager_tel, license, origin, publish_status, sido, sigungu, type_group, coord_source, created_by)
        VALUES (:src, :ext, :name, :ft, :road, :jibun, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :cap, :area, :ug, :org, :tel,
          :lic, 'admin', 'pending', :sido, :sgg, :tg, '관리자 입력 (WGS84)', :uid) RETURNING id"""),
        {'src': src.id, 'ext': ext, 'name': body.name, 'ft': body.facility_type, 'road': body.address_road, 'jibun': body.address_jibun,
         'lat': body.lat, 'lon': body.lon, 'cap': body.capacity, 'area': body.area_m2, 'ug': body.is_underground, 'org': body.manager_org,
         'tel': body.manager_tel, 'lic': src.license, 'sido': sido, 'sgg': sgg, 'tg': type_group(body.facility_type, None, body.name, body.is_underground),
         'uid': user.id})).scalar_one()
    await G.recompute(c, shelter_id=sid)
    await Q.check(c, shelter_id=sid)
    await audit(c, 'shelter_register', user=user, target=tgt(sid), detail=body.model_dump(), request=request)
    return {'id': sid, 'publish_status': 'pending', 'grade': 'U', 'note': '다른 관리자가 승인하면 시민용 지도에 표시됩니다. 등급은 승인된 문서가 있어야 바뀝니다.'}


# ------------------------------------------------------------------ attribute changes
class ChangeIn(BaseModel):
    changes: dict[str, Any] = Field(min_length=1, max_length=25, description='{field: value}; null = 미확인으로 되돌림')
    evidence: str = Field(min_length=3, max_length=1000)
    observed_on: date | None = None


@router.post('/{sid:int}/changes')
async def propose(sid: int, body: ChangeIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    sh = await _exists(c, sid)
    ids = []
    for key, v in body.changes.items():
        if key == 'location':
            if sh.origin != 'admin':
                raise HTTPException(422, '공공데이터 시설의 좌표는 원천 기관에 정정을 요청하세요 (동기화 때 덮어써집니다)')
            try:
                lat, lon = float(v['lat']), float(v['lon'])
            except (TypeError, KeyError, ValueError):
                raise HTTPException(422, 'location needs {lat, lon}')
            if not (33 <= lat <= 39 and 124 <= lon <= 132):
                raise HTTPException(422, 'location outside Korea')
            val: Any = {'lat': lat, 'lon': lon}
        elif key not in F.EDITABLE or key == 'capacity_published':
            raise HTTPException(422, f'수정할 수 없는 항목: {key}' + (' (공시 수용인원은 공공데이터 값만 사용합니다 — 현장 검증 수용인원으로 제안하세요)' if key == 'capacity_published' else ''))
        else:
            try:
                val = F.coerce(F.BY_KEY[key], v)
            except (ValueError, TypeError) as e:
                raise HTTPException(422, str(e))
        ids.append((await c.execute(text("""INSERT INTO shelter_changes (shelter_id, field, value, evidence, observed_on, submitted_by)
            VALUES (:s, :f, CAST(:v AS jsonb), :e, :o, :u) RETURNING id"""),
            {'s': sid, 'f': key, 'v': json.dumps(val, ensure_ascii=False), 'e': body.evidence, 'o': body.observed_on, 'u': user.id})).scalar_one())
    await audit(c, 'shelter_change_propose', user=user, target=tgt(sid), detail={'change_ids': ids, **body.model_dump()}, request=request)
    return {'change_ids': ids, 'status': 'pending'}


# ------------------------------------------------------------------ entrances & models
class EntranceIn(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=33, le=39)
    lon: float = Field(ge=124, le=132)
    step_free: bool | None = None
    note: str | None = Field(None, max_length=300)


@router.post('/{sid:int}/entrances')
async def add_entrance(sid: int, body: EntranceIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    await _exists(c, sid)
    near = (await c.execute(text('SELECT geom IS NULL OR ST_DWithin(geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, 1000) FROM shelters WHERE id = :i'),
                            {'i': sid, 'lat': body.lat, 'lon': body.lon})).scalar_one()
    if not near:
        raise HTTPException(422, '출입구가 시설 위치에서 1km 이상 떨어져 있습니다')
    eid = (await c.execute(text("""INSERT INTO shelter_entrances (shelter_id, label, geom, step_free, note, submitted_by)
        VALUES (:s, :l, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :sf, :n, :u) RETURNING id"""),
        {'s': sid, 'l': body.label, 'lat': body.lat, 'lon': body.lon, 'sf': body.step_free, 'n': body.note, 'u': user.id})).scalar_one()
    await audit(c, 'shelter_entrance_add', user=user, target=tgt(sid), detail={'entrance_id': eid, **body.model_dump()}, request=request)
    return {'id': eid, 'status': 'pending'}


class Provenance(BaseModel):
    producer: str = Field(min_length=2, max_length=200)
    version: str = Field(min_length=1, max_length=60)
    verified_by: str = Field(min_length=2, max_length=200, description='모델 검증 기관·담당')
    verified_on: date
    license: str = Field(min_length=2, max_length=200)


class ModelIn(BaseModel):
    format: Literal['3dtiles', 'glb']
    url: HttpUrl
    detail_level: Literal['exterior', 'public_interior']
    internal_protection_detail: bool = Field(False, description='내부 방호 구조·도면 포함 여부 — true 이면 등록할 수 없습니다')
    provenance: Provenance
    height_offset_m: float = Field(0, ge=-200, le=200)


@router.post('/{sid:int}/models')
async def add_model(sid: int, body: ModelIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    await _exists(c, sid)
    if body.internal_protection_detail:
        raise HTTPException(422, '공개되지 않은 내부 방호시설 도면·구조 정보는 지도 모델로 등록할 수 없습니다')
    u = str(body.url)
    if not u.startswith('https://'):
        raise HTTPException(422, 'model url must be https')
    mid = (await c.execute(text("""INSERT INTO shelter_models (shelter_id, format, url, detail_level, provenance, height_offset_m, submitted_by)
        VALUES (:s, :f, :u, :d, CAST(:p AS jsonb), :h, :by) RETURNING id"""),
        {'s': sid, 'f': body.format, 'u': u, 'd': body.detail_level, 'p': body.provenance.model_dump_json(), 'h': body.height_offset_m, 'by': user.id})).scalar_one()
    await audit(c, 'shelter_model_add', user=user, target=tgt(sid), detail={'model_id': mid, **json.loads(body.model_dump_json())}, request=request)
    return {'id': mid, 'status': 'pending'}


# ------------------------------------------------------------------ documents & photos
DOC_MAGIC = {b'%PDF': ('application/pdf', '.pdf'), b'\x89PNG': ('image/png', '.png'), b'\xff\xd8\xff': ('image/jpeg', '.jpg')}


@router.post('/{sid:int}/documents')
async def add_document(sid: int, user: Operator, c: DB, request: Request, file: UploadFile = File(...),
                       kind: Literal['protection_full', 'protection_partial', 'designation', 'survey', 'other'] = Form(...),
                       title: str = Form(..., min_length=2, max_length=200), issuer: str = Form(..., min_length=2, max_length=200),
                       doc_no: str | None = Form(None, max_length=100), issued_on: date | None = Form(None),
                       sensitivity: Literal['public', 'restricted'] = Form('restricted')) -> dict[str, Any]:
    await _exists(c, sid)
    data = await _read_upload(file)
    mime_ext = next((v for k, v in DOC_MAGIC.items() if data.startswith(k)), None)
    if mime_ext is None:
        raise HTTPException(415, '지원 형식: PDF, PNG, JPEG')
    digest = hashlib.sha256(data).hexdigest()
    path = _files_dir('documents') / f'{digest}{mime_ext[1]}'
    path.write_bytes(data)
    did = (await c.execute(text("""INSERT INTO shelter_documents (shelter_id, kind, title, issuer, doc_no, issued_on, sensitivity, file_name, file_path,
          mime, size_bytes, sha256, submitted_by) VALUES (:s, :k, :t, :i, :n, :d, :sens, :fn, :fp, :m, :sz, :h, :u) RETURNING id"""),
        {'s': sid, 'k': kind, 't': title, 'i': issuer, 'n': doc_no, 'd': issued_on, 'sens': sensitivity, 'fn': (file.filename or 'document')[:200],
         'fp': str(path), 'm': mime_ext[0], 'sz': len(data), 'h': digest, 'u': user.id})).scalar_one()
    await audit(c, 'shelter_document_add', user=user, target=tgt(sid),
                detail={'document_id': did, 'kind': kind, 'title': title, 'issuer': issuer, 'sha256': digest, 'sensitivity': sensitivity}, request=request)
    return {'id': did, 'status': 'pending', 'sha256': digest, 'note': '다른 관리자가 승인해야 내부 관리등급에 반영됩니다.'}


@router.get('/documents/{did}/file')
async def document_file(did: int, user: Operator, c: DB, request: Request) -> FileResponse:
    r = (await c.execute(text('SELECT shelter_id, file_path, mime, file_name FROM shelter_documents WHERE id = :i'), {'i': did})).first()
    if r is None or not pathlib.Path(r.file_path).is_file():
        raise HTTPException(404, 'document not found')
    await audit(c, 'shelter_document_download', user=user, target=tgt(r.shelter_id), detail={'document_id': did}, request=request)
    return FileResponse(r.file_path, media_type=r.mime, filename=r.file_name, headers={'Cache-Control': 'no-store'})


@router.post('/{sid:int}/photos')
async def add_photo(sid: int, user: Operator, c: DB, request: Request, file: UploadFile = File(...), caption: str = Form('', max_length=200),
                    taken_on: date | None = Form(None), is_public: bool = Form(True)) -> dict[str, Any]:
    from PIL import Image, UnidentifiedImageError
    await _exists(c, sid)
    data = await _read_upload(file)
    try:
        img = Image.open(io.BytesIO(data))
        img.verify()
        img = Image.open(io.BytesIO(data))
        if img.width * img.height > 60_000_000:
            raise HTTPException(422, 'image too large')
        from PIL import ImageOps
        img = ImageOps.exif_transpose(img).convert('RGB')
    except (UnidentifiedImageError, OSError, SyntaxError):
        raise HTTPException(415, '이미지 파일이 아닙니다')
    img.thumbnail((2560, 2560))
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=85, optimize=True)   # re-encoded without EXIF (location, device) metadata
    out = buf.getvalue()
    digest = hashlib.sha256(out).hexdigest()
    path = _files_dir('photos') / f'{digest}.jpg'
    path.write_bytes(out)
    pid = (await c.execute(text("""INSERT INTO shelter_photos (shelter_id, caption, taken_on, is_public, file_path, width, height, sha256, submitted_by)
        VALUES (:s, :c, :t, :p, :fp, :w, :h, :d, :u) RETURNING id"""),
        {'s': sid, 'c': caption, 't': taken_on, 'p': is_public, 'fp': str(path), 'w': img.width, 'h': img.height, 'd': digest, 'u': user.id})).scalar_one()
    await audit(c, 'shelter_photo_add', user=user, target=tgt(sid), detail={'photo_id': pid, 'caption': caption, 'sha256': digest}, request=request)
    return {'id': pid, 'status': 'pending', 'width': img.width, 'height': img.height, 'exif_removed': True}


@router.get('/photos/{pid}/file')
async def photo_file(pid: int, _: Operator, c: DB) -> FileResponse:
    r = (await c.execute(text('SELECT file_path FROM shelter_photos WHERE id = :i'), {'i': pid})).first()
    if r is None or not pathlib.Path(r.file_path).is_file():
        raise HTTPException(404, 'photo not found')
    return FileResponse(r.file_path, media_type='image/jpeg', headers={'Cache-Control': 'no-store'})


# ------------------------------------------------------------------ operations: status & capacity (immediate, logged)
class OpsIn(BaseModel):
    operating: Literal['open', 'closed', 'full', 'unknown'] | None = None
    available_now: int | None = Field(None, ge=0, le=1_000_000, description='현재 이용 가능 인원')
    occupancy: int | None = Field(None, ge=0, le=1_000_000, description='실시간 입실 인원')
    occupancy_measured_at: datetime | None = None
    occupancy_source: Literal['manual_report', 'counter_api'] = 'manual_report'
    clear: list[Literal['available_now', 'occupancy']] = Field(default_factory=list, description='값을 지워 미확인/미제공으로 되돌림')
    reported_by: str | None = Field(None, max_length=120)


@router.put('/{sid:int}/operations')
async def operations(sid: int, body: OpsIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    await _exists(c, sid)
    now = datetime.now(timezone.utc)
    m = body.occupancy_measured_at
    if m is not None:
        if m.tzinfo is None:
            raise HTTPException(422, 'occupancy_measured_at needs a time zone')
        if m > now:
            raise HTTPException(422, 'occupancy_measured_at is in the future')
    await c.execute(text("""INSERT INTO shelter_status (shelter_id, operating, reported_by, updated_at) VALUES (:s, 'unknown', :rb, now())
        ON CONFLICT (shelter_id) DO NOTHING"""), {'s': sid, 'rb': body.reported_by or user.get('email')})
    sets, p, log = ['updated_at = now()', 'reported_by = :rb'], {'s': sid, 'rb': body.reported_by or user.get('email')}, []
    if body.operating is not None:
        sets.append('operating = :op')
        p['op'] = body.operating
        log.append(('operating', body.operating, 'operator'))
    if body.available_now is not None or 'available_now' in body.clear:
        sets += ['capacity_override = :av', 'available_at = :avt']
        p['av'] = None if 'available_now' in body.clear else body.available_now
        p['avt'] = None if p['av'] is None else now
        log.append(('available', None if p['av'] is None else str(p['av']), 'operator'))
    if body.occupancy is not None or 'occupancy' in body.clear:
        sets += ['occupancy = :oc', 'occupancy_at = :oct', 'occupancy_source = :ocs']
        p['oc'] = None if 'occupancy' in body.clear else body.occupancy
        p['oct'] = None if p['oc'] is None else (m or now)
        p['ocs'] = None if p['oc'] is None else body.occupancy_source
        log.append(('occupancy', None if p['oc'] is None else str(p['oc']), p['ocs']))
    if len(sets) == 2:
        raise HTTPException(422, 'nothing to change')
    await c.execute(text(f'UPDATE shelter_status SET {", ".join(sets)} WHERE shelter_id = :s'), p)
    for kind, val, src in log:
        await c.execute(text('INSERT INTO shelter_capacity_log (shelter_id, kind, value, source, recorded_by) VALUES (:s, :k, :v, :src, :u)'),
                        {'s': sid, 'k': kind, 'v': val, 'src': src, 'u': user.id})
    await audit(c, 'shelter_operations', user=user, target=tgt(sid), detail=json.loads(body.model_dump_json()), request=request)
    rs = (await c.execute(text(f'SELECT {S.COLS} {S.FROM} WHERE s.id = :i'), {'i': sid})).first()
    r = dict(rs._mapping)
    return {'operating': S.operating_of(r), **S.capacity_of(r)}


# ------------------------------------------------------------------ review queue
KINDS = {'change': 'shelter_changes', 'entrance': 'shelter_entrances', 'document': 'shelter_documents', 'photo': 'shelter_photos',
         'model': 'shelter_models', 'facility': 'shelters'}


@router.get('/queue')
async def queue(_: Operator, c: DB) -> dict[str, Any]:
    q = {
        'facility': "SELECT s.id, s.id AS shelter_id, s.name AS shelter_name, s.created_by AS submitted_by, s.collected_at AS submitted_at, s.address_road AS summary FROM shelters s WHERE s.publish_status = 'pending'",
        'change': "SELECT x.id, x.shelter_id, s.name AS shelter_name, x.submitted_by, x.submitted_at, x.field || ' = ' || coalesce(x.value::text, '미확인') || ' · 근거: ' || x.evidence AS summary FROM shelter_changes x JOIN shelters s ON s.id = x.shelter_id WHERE x.status = 'pending'",
        'document': "SELECT x.id, x.shelter_id, s.name AS shelter_name, x.submitted_by, x.submitted_at, x.kind || ' · ' || x.title || ' · ' || x.issuer AS summary FROM shelter_documents x JOIN shelters s ON s.id = x.shelter_id WHERE x.status = 'pending'",
        'photo': "SELECT x.id, x.shelter_id, s.name AS shelter_name, x.submitted_by, x.submitted_at, x.caption AS summary FROM shelter_photos x JOIN shelters s ON s.id = x.shelter_id WHERE x.status = 'pending'",
        'entrance': "SELECT x.id, x.shelter_id, s.name AS shelter_name, x.submitted_by, x.submitted_at, x.label AS summary FROM shelter_entrances x JOIN shelters s ON s.id = x.shelter_id WHERE x.status = 'pending'",
        'model': "SELECT x.id, x.shelter_id, s.name AS shelter_name, x.submitted_by, x.submitted_at, x.format || ' · ' || x.detail_level || ' · ' || x.url AS summary FROM shelter_models x JOIN shelters s ON s.id = x.shelter_id WHERE x.status = 'pending'",
    }
    out: dict[str, Any] = {}
    for k, sql in q.items():
        out[k] = rows(await c.execute(text(f'SELECT q.*, u.email AS submitted_by_email FROM ({sql}) q LEFT JOIN users u ON u.id = q.submitted_by ORDER BY q.submitted_at LIMIT 200')))
    return {'items': out, 'total': sum(len(v) for v in out.values())}


class ReviewIn(BaseModel):
    kind: Literal['change', 'entrance', 'document', 'photo', 'model', 'facility']
    id: int
    decision: Literal['approve', 'reject']
    note: str | None = Field(None, max_length=500)


@router.post('/review')
async def review(body: ReviewIn, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    table = KINDS[body.kind]
    if body.kind == 'facility':
        r = (await c.execute(text("SELECT id, id AS shelter_id, created_by AS submitted_by, publish_status AS status FROM shelters WHERE id = :i FOR UPDATE"), {'i': body.id})).first()
    else:
        r = (await c.execute(text(f'SELECT * FROM {table} WHERE id = :i FOR UPDATE'), {'i': body.id})).first()
    if r is None:
        raise HTTPException(404, f'{body.kind} not found')
    if r.status != 'pending':
        raise HTTPException(409, f'already {r.status}')
    if r.submitted_by == user.id and not get_settings().shelter_allow_self_review:
        raise HTTPException(403, '제출자 본인은 승인·반려할 수 없습니다 (다른 관리자 검토 필요)')
    status = 'approved' if body.decision == 'approve' else 'rejected'
    sid = r.shelter_id
    if body.kind == 'facility':
        await c.execute(text('UPDATE shelters SET publish_status = :st, reviewed_by = :u WHERE id = :i'),
                        {'st': 'published' if status == 'approved' else 'rejected', 'u': user.id, 'i': sid})
    else:
        extra = ', review_note = :n' if body.kind in ('change', 'document') else ''
        await c.execute(text(f'UPDATE {table} SET status = :st, reviewed_by = :u, reviewed_at = now(){extra} WHERE id = :i'),
                        {'st': status, 'u': user.id, 'i': body.id, **({'n': body.note} if extra else {})})
    if status == 'approved' and body.kind == 'change':
        await c.execute(text("""UPDATE shelter_changes SET status = 'superseded' WHERE shelter_id = :s AND field = :f AND status = 'approved' AND id <> :i"""),
                        {'s': sid, 'f': r.field, 'i': r.id})
        if r.field == 'location':
            await c.execute(text("UPDATE shelters SET geom = ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography WHERE id = :s AND origin = 'admin'"),
                            {'s': sid, 'lat': r.value['lat'], 'lon': r.value['lon']})
        elif r.value is None:
            await c.execute(text('UPDATE shelters SET admin_attrs = admin_attrs - CAST(:f AS text) WHERE id = :s'), {'s': sid, 'f': r.field})
        else:
            entry = {'value': r.value, 'change_id': r.id, 'evidence': r.evidence, 'observed_on': r.observed_on.isoformat() if r.observed_on else None,
                     'approved_at': datetime.now(timezone.utc).isoformat(), 'approved_by': user.get('email')}
            await c.execute(text('UPDATE shelters SET admin_attrs = admin_attrs || jsonb_build_object(CAST(:f AS text), CAST(:v AS jsonb)) WHERE id = :s'),
                            {'s': sid, 'f': r.field, 'v': json.dumps(entry, ensure_ascii=False)})
    changed = await G.recompute(c, shelter_id=sid)
    await Q.check(c, shelter_id=sid)
    g = (await c.execute(text('SELECT mgmt_grade, mgmt_grade_basis FROM shelters WHERE id = :i'), {'i': sid})).first()
    await audit(c, f'shelter_review_{body.kind}', user=user, target=tgt(sid),
                detail={'id': body.id, 'decision': body.decision, 'note': body.note, 'grade': g.mgmt_grade, 'grade_changed': bool(changed)}, request=request)
    return {'ok': True, 'status': status, 'grade': G.describe(g.mgmt_grade, g.mgmt_grade_basis)}
