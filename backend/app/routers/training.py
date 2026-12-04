"""Instructor-led training sessions (학교·기관 단체 훈련).

An instructor (operator or admin) opens a session and gets a short join code; trainees join with the code and a
nickname (no account). The instructor moves everyone through the steps; trainees answer each step's quiz.
Live session state lives in Redis and expires after 8 hours. Only an anonymous summary (counts and correct
rates) is kept in the database when the instructor finishes — used by the training comparison report.
The course content and answer keys are in the web app (lib/training/course.ts); the instructor's screen
computes scores from the raw choices stored here.
"""
from __future__ import annotations

import json
import secrets
import time
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..audit import audit
from ..db import conn, rows
from ..security import User, require

router = APIRouter(prefix='/api/training', tags=['training'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
DB = Annotated[AsyncConnection, Depends(conn)]
TTL = 8 * 3600
MAX_PEOPLE = 300
CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   # no 0/O, 1/I


def _k(code: str, part: str = '') -> str:
    return f'train:{code}{":" + part if part else ""}'


async def _meta(code: str) -> dict[str, Any]:
    raw = await bus.r().get(_k(code))
    if not raw:
        raise HTTPException(404, '훈련 세션을 찾을 수 없습니다. 코드를 확인하거나 교관에게 문의하세요.')
    return json.loads(raw)


async def _save(code: str, meta: dict[str, Any]) -> None:
    await bus.r().set(_k(code), json.dumps(meta, ensure_ascii=False), ex=TTL)


def _instructor(meta: dict[str, Any], key: str | None) -> None:
    if not key or not secrets.compare_digest(key, meta['instructor_key']):
        raise HTTPException(403, '교관 키가 올바르지 않습니다.')


class CreateIn(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    org: str = Field('', max_length=80)
    course: str = Field('nuclear-basic-v1', pattern=r'^[a-z0-9-]{3,40}$')
    steps: int = Field(4, ge=1, le=20)


@router.post('/sessions', status_code=201)
async def create(b: CreateIn, user: Operator) -> dict[str, Any]:
    if not await bus.lock(f'train-create:{user.id}', 5):
        raise HTTPException(429, '잠시 후 다시 시도하세요.')
    for _ in range(10):
        code = ''.join(secrets.choice(CODE_CHARS) for _ in range(6))
        if not await bus.r().exists(_k(code)):
            break
    else:
        raise HTTPException(503, '세션 코드를 만들지 못했습니다.')
    meta = {'code': code, 'title': b.title, 'org': b.org, 'course': b.course, 'steps': b.steps, 'step': 0, 'state': 'lobby',
            'instructor_key': secrets.token_urlsafe(24), 'created_by': user.id, 'created_at': time.time(), 'started_at': None}
    await _save(code, meta)
    return {'code': code, 'instructor_key': meta['instructor_key'], 'expires_in_s': TTL,
            'join_url': f'/training?code={code}'}


class JoinIn(BaseModel):
    name: str = Field(min_length=1, max_length=20)


@router.post('/sessions/{code}/join')
async def join(code: str, b: JoinIn, _: Viewer) -> dict[str, Any]:
    code = code.upper()
    meta = await _meta(code)
    if meta['state'] == 'ended':
        raise HTTPException(409, '이미 끝난 훈련입니다.')
    r = bus.r()
    if await r.hlen(_k(code, 'p')) >= MAX_PEOPLE:
        raise HTTPException(409, f'참가 인원이 가득 찼습니다 (최대 {MAX_PEOPLE}명).')
    pid = secrets.token_hex(6)
    token = secrets.token_urlsafe(18)
    name = ' '.join(b.name.split())[:20]
    await r.hset(_k(code, 'p'), pid, json.dumps({'name': name, 'token': token, 'joined_at': time.time(), 'answers': {}}, ensure_ascii=False))
    await r.expire(_k(code, 'p'), TTL)
    return {'pid': pid, 'token': token, 'title': meta['title'], 'course': meta['course'], 'steps': meta['steps']}


async def _participant(code: str, pid: str, token: str) -> dict[str, Any]:
    raw = await bus.r().hget(_k(code, 'p'), pid)
    if not raw:
        raise HTTPException(404, '참가 정보가 없습니다. 다시 참가하세요.')
    p = json.loads(raw)
    if not secrets.compare_digest(p['token'], token):
        raise HTTPException(403, '참가 정보가 올바르지 않습니다.')
    return p


@router.get('/sessions/{code}/state')
async def state(code: str, _: Viewer, pid: str = '', token: str = '') -> dict[str, Any]:
    code = code.upper()
    meta = await _meta(code)
    out = {k: meta[k] for k in ('code', 'title', 'org', 'course', 'steps', 'step', 'state')}
    if pid:
        out['my_answers'] = (await _participant(code, pid, token))['answers']
    return out


class AnswerIn(BaseModel):
    pid: str = Field(min_length=4, max_length=40)
    token: str = Field(min_length=8, max_length=80)
    qid: str = Field(pattern=r'^[a-z0-9-]{1,40}$')
    choice: int = Field(ge=0, le=9)


@router.post('/sessions/{code}/answer')
async def answer(code: str, b: AnswerIn, _: Viewer) -> dict[str, bool]:
    code = code.upper()
    meta = await _meta(code)
    if meta['state'] != 'running':
        raise HTTPException(409, '교관이 훈련을 진행 중일 때만 답할 수 있습니다.')
    p = await _participant(code, b.pid, b.token)
    if b.qid in p['answers']:
        return {'ok': True, 'already': True}   # first answer counts
    p['answers'][b.qid] = b.choice
    await bus.r().hset(_k(code, 'p'), b.pid, json.dumps(p, ensure_ascii=False))
    return {'ok': True, 'already': False}


class ControlIn(BaseModel):
    action: Literal['start', 'next', 'prev', 'goto', 'end']
    step: int | None = Field(None, ge=0, le=20)


@router.post('/sessions/{code}/control')
async def control(code: str, b: ControlIn, _: Viewer, x_instructor_key: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    code = code.upper()
    meta = await _meta(code)
    _instructor(meta, x_instructor_key)
    if b.action == 'start':
        meta.update(state='running', step=0, started_at=meta['started_at'] or time.time())
    elif b.action == 'next':
        meta['step'] = min(meta['steps'] - 1, meta['step'] + 1)
    elif b.action == 'prev':
        meta['step'] = max(0, meta['step'] - 1)
    elif b.action == 'goto' and b.step is not None:
        meta['step'] = max(0, min(meta['steps'] - 1, b.step))
    elif b.action == 'end':
        meta['state'] = 'ended'
    await _save(code, meta)
    return {k: meta[k] for k in ('step', 'state')}


@router.get('/sessions/{code}/dashboard')
async def dashboard(code: str, _: Viewer, x_instructor_key: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    code = code.upper()
    meta = await _meta(code)
    _instructor(meta, x_instructor_key)
    people = await bus.r().hgetall(_k(code, 'p'))
    parts = []
    for pid, raw in people.items():
        p = json.loads(raw)
        parts.append({'pid': pid if isinstance(pid, str) else pid.decode(), 'name': p['name'], 'answers': p['answers'], 'joined_at': p['joined_at']})
    parts.sort(key=lambda x: x['joined_at'])
    return {**{k: meta[k] for k in ('code', 'title', 'org', 'course', 'steps', 'step', 'state', 'started_at')}, 'participants': parts}


class StepStat(BaseModel):
    step: int = Field(ge=0, le=20)
    title: str = Field(max_length=80)
    answered: int = Field(ge=0)
    correct_rate: float | None = Field(None, ge=0, le=100)


class FinishIn(BaseModel):
    participants: int = Field(ge=0, le=MAX_PEOPLE)
    completed: int = Field(ge=0, le=MAX_PEOPLE)
    avg_score: float | None = Field(None, ge=0, le=100)
    step_stats: list[StepStat] = Field(max_length=20)


@router.post('/sessions/{code}/finish')
async def finish(code: str, b: FinishIn, c: DB, user: Operator, x_instructor_key: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    """End the session and keep an anonymous summary (no names) for the comparison report."""
    code = code.upper()
    meta = await _meta(code)
    _instructor(meta, x_instructor_key)
    started = meta.get('started_at')
    r = (await c.execute(text("""
        INSERT INTO training_results (session_code, course, title, org, started_at, participants, completed, avg_score, step_stats, created_by)
        VALUES (:code, :course, :title, :org, to_timestamp(:st), :n, :done, :avg, CAST(:stats AS jsonb), :uid) RETURNING id"""),
        {'code': code, 'course': meta['course'], 'title': meta['title'], 'org': meta['org'], 'st': started, 'n': b.participants, 'done': b.completed,
         'avg': b.avg_score, 'stats': json.dumps([s.model_dump() for s in b.step_stats], ensure_ascii=False), 'uid': user.id})).first()
    meta['state'] = 'ended'
    await _save(code, meta)
    # names are not kept: each entry keeps only its answers and access token, so a trainee can still open the
    # certificate on their own screen until the session expires (TTL of the session key).
    r_ = bus.r()
    for pid, raw in (await r_.hgetall(_k(code, 'p'))).items():
        e = json.loads(raw)
        e['name'] = ''
        await r_.hset(_k(code, 'p'), pid, json.dumps(e, ensure_ascii=False))
    await audit(c, 'training_finish', user=user, target=str(r.id), detail={'code': code, 'participants': b.participants})
    return {'id': r.id, 'saved': True}


@router.get('/results')
async def results(c: DB, _: Operator, limit: int = 50) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT id, session_code, course, title, org, started_at, ended_at, participants, completed, avg_score, step_stats
        FROM training_results ORDER BY ended_at DESC LIMIT :l"""), {'l': max(1, min(200, limit))}))
