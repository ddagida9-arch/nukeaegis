"""Admin & operator API: data sources, API keys, collection runs, users, audit log, shelters, watch areas."""
from __future__ import annotations

import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..db import conn, rows
from ..pipeline.runner import import_shelter_csv, run_source
from ..security import User, encrypt_secret, hash_password, require

router = APIRouter(prefix='/api', tags=['admin'])
Admin = Annotated[User, Depends(require('admin'))]
Operator = Annotated[User, Depends(require('operator'))]
Viewer = Annotated[User, Depends(require('viewer'))]
DB = Annotated[AsyncConnection, Depends(conn)]


@router.get('/admin/sources')
async def sources(_: Admin, c: DB) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT id, key, name, provider, category, url, license, terms_url, enabled, interval_s, requires_key,
               (api_key_enc IS NOT NULL) AS has_key, config, reliability, retention_days, last_run_at, last_success_at,
               last_status, last_error, last_count, last_latency_ms, updated_at
        FROM data_sources ORDER BY category, key""")))


class SourcePatch(BaseModel):
    enabled: bool | None = None
    interval_s: int | None = Field(None, ge=60, le=7 * 86400)
    retention_days: int | None = Field(None, ge=1, le=3650)
    reliability: float | None = Field(None, ge=0, le=1)
    config: dict[str, Any] | None = None


@router.patch('/admin/sources/{key}')
async def patch_source(key: str, body: SourcePatch, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(422, 'nothing to change')
    sets = ', '.join(f'{k} = CAST(:{k} AS jsonb)' if k == 'config' else f'{k} = :{k}' for k in changes)
    params = {**changes, 'key': key}
    if 'config' in params:
        params['config'] = json.dumps(params['config'], ensure_ascii=False)
    r = await c.execute(text(f'UPDATE data_sources SET {sets}, updated_at = now() WHERE key = :key'), params)
    if not r.rowcount:
        raise HTTPException(404, 'source not found')
    await audit(c, 'source_update', user=user, target=key, detail=changes, request=request)
    return {'ok': True}


class KeyBody(BaseModel):
    api_key: str = Field(min_length=4, max_length=500)


@router.put('/admin/sources/{key}/api-key')
async def set_key(key: str, body: KeyBody, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = await c.execute(text('UPDATE data_sources SET api_key_enc = :k, updated_at = now() WHERE key = :key'), {'k': encrypt_secret(body.api_key), 'key': key})
    if not r.rowcount:
        raise HTTPException(404, 'source not found')
    await audit(c, 'api_key_set', user=user, target=key, request=request)  # the key itself is never logged
    return {'ok': True}


@router.delete('/admin/sources/{key}/api-key')
async def del_key(key: str, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    await c.execute(text('UPDATE data_sources SET api_key_enc = NULL, updated_at = now() WHERE key = :key'), {'key': key})
    await audit(c, 'api_key_delete', user=user, target=key, request=request)
    return {'ok': True}


@router.post('/admin/sources/{key}/run')
async def run_now(key: str, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    await audit(c, 'source_run', user=user, target=key, request=request)
    await c.commit()
    try:
        return await run_source(key, force=True)
    except KeyError:
        raise HTTPException(404, 'source not found')


@router.get('/admin/audit')
async def audit_log(_: Admin, c: DB, limit: int = 200) -> list[dict[str, Any]]:
    return rows(await c.execute(text('SELECT id, at, user_id, actor, action, target, detail, ip FROM audit_logs ORDER BY at DESC LIMIT :l'), {'l': min(limit, 1000)}))


class NewUser(BaseModel):
    email: str = Field(pattern=r'^[^@\s]+@[^@\s]+\.[^@\s]+$', max_length=200)
    password: str = Field(min_length=10, max_length=200)
    display_name: str = ''
    role: Literal['admin', 'operator', 'viewer'] = 'viewer'


@router.get('/admin/users')
async def users(_: Admin, c: DB) -> list[dict[str, Any]]:
    return rows(await c.execute(text('SELECT u.id, u.email, u.display_name, r.name AS role, u.is_active, u.created_at, u.last_login_at FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id')))


@router.post('/admin/users')
async def create_user(body: NewUser, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = (await c.execute(text("""INSERT INTO users (email, password_hash, display_name, role_id)
        SELECT :e, :h, :d, id FROM roles WHERE name = :r ON CONFLICT (email) DO NOTHING RETURNING id"""),
        {'e': body.email.lower(), 'h': hash_password(body.password), 'd': body.display_name, 'r': body.role})).first()
    if not r:
        raise HTTPException(409, 'email already exists')
    await audit(c, 'user_create', user=user, target=body.email, detail={'role': body.role}, request=request)
    return {'id': r.id}


class UserPatch(BaseModel):
    role: Literal['admin', 'operator', 'viewer'] | None = None
    is_active: bool | None = None
    password: str | None = Field(None, min_length=10, max_length=200)


@router.patch('/admin/users/{uid}')
async def patch_user(uid: int, body: UserPatch, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    if uid == user.id and (body.is_active is False or (body.role and body.role != 'admin')):
        raise HTTPException(400, 'cannot demote or disable yourself')
    if body.role:
        await c.execute(text('UPDATE users SET role_id = (SELECT id FROM roles WHERE name = :r) WHERE id = :id'), {'r': body.role, 'id': uid})
    if body.is_active is not None:
        await c.execute(text('UPDATE users SET is_active = :a WHERE id = :id'), {'a': body.is_active, 'id': uid})
    if body.password:
        await c.execute(text('UPDATE users SET password_hash = :h WHERE id = :id'), {'h': hash_password(body.password), 'id': uid})
    await audit(c, 'user_update', user=user, target=str(uid), detail={k: v for k, v in body.model_dump(exclude_none=True).items() if k != 'password'}, request=request)
    return {'ok': True}


@router.post('/admin/shelters/import')
async def shelters_import(user: Operator, c: DB, request: Request, file: UploadFile = File(...)) -> dict[str, Any]:
    data = await file.read()
    if len(data) > 30 * 1024 * 1024:
        raise HTTPException(413, 'file too large (max 30 MB)')
    out = await import_shelter_csv(data)
    await audit(c, 'shelter_import', user=user, target=file.filename, detail=out, request=request)
    return out


class Protection(BaseModel):
    protection_class: Literal['A', 'B', 'C']
    evidence: str | None = Field(None, max_length=1000, description='검증 문서 번호·기관·일자 등 (B/C 필수)')


@router.patch('/shelters/{sid}/protection')
async def set_protection(sid: int, body: Protection, user: Operator, c: DB, request: Request) -> dict[str, Any]:
    if body.protection_class in ('B', 'C') and not (body.evidence and body.evidence.strip()):
        raise HTTPException(422, 'B/C 등급은 방호성능 검증 근거(evidence)가 필요합니다')
    verified = body.protection_class != 'A'
    r = await c.execute(text('UPDATE shelters SET protection_class = :p, protection_verified = :v, protection_evidence = :e WHERE id = :id'),
                        {'p': body.protection_class, 'v': verified, 'e': body.evidence if verified else None, 'id': sid})
    if not r.rowcount:
        raise HTTPException(404, 'shelter not found')
    from ..shelters import grade, quality
    await grade.recompute(c, shelter_id=sid)      # internal grade: a legacy evidence reference counts as B (일부 자료)
    await quality.check(c, shelter_id=sid)
    await audit(c, 'shelter_protection', user=user, target=f'shelter:{sid}', detail=body.model_dump(), request=request)
    return {'ok': True}


class WatchArea(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    radius_km: float = Field(gt=0, le=5000)


@router.get('/watch-areas')
async def watch_areas(user: Viewer, c: DB) -> list[dict[str, Any]]:
    if not user.id:
        return []
    return rows(await c.execute(text("""
        SELECT w.id, w.name, ST_Y(w.center::geometry) AS lat, ST_X(w.center::geometry) AS lon, w.radius_km,
               (SELECT count(*) FROM geo_events e WHERE e.duplicate_of IS NULL AND e.occurred_at > now() - interval '7 days'
                  AND ST_DWithin(e.geom, w.center, w.radius_km * 1000)) AS events_7d,
               (SELECT coalesce(max(e.risk_level), 1) FROM geo_events e WHERE e.duplicate_of IS NULL AND e.occurred_at > now() - interval '7 days'
                  AND ST_DWithin(e.geom, w.center, w.radius_km * 1000)) AS max_risk_7d
        FROM watch_areas w WHERE w.user_id = :u ORDER BY w.id"""), {'u': user.id}))


@router.post('/watch-areas')
async def add_watch(body: WatchArea, user: Viewer, c: DB, request: Request) -> dict[str, Any]:
    if not user.id:
        raise HTTPException(401, 'login required')
    r = (await c.execute(text("INSERT INTO watch_areas (user_id, name, center, radius_km) VALUES (:u, :n, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r) RETURNING id"),
                         {'u': user.id, 'n': body.name, 'lon': body.lon, 'lat': body.lat, 'r': body.radius_km})).first()
    await audit(c, 'watch_area_add', user=user, target=body.name, request=request)
    return {'id': r.id}


@router.delete('/watch-areas/{wid}')
async def del_watch(wid: int, user: Viewer, c: DB, request: Request) -> dict[str, Any]:
    if not user.id:
        raise HTTPException(401, 'login required')
    await c.execute(text('DELETE FROM watch_areas WHERE id = :id AND user_id = :u'), {'id': wid, 'u': user.id})
    await audit(c, 'watch_area_delete', user=user, target=str(wid), request=request)
    return {'ok': True}
