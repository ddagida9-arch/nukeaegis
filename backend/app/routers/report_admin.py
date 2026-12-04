"""Report automation (operators): schedules, run now, generated files (list / download)."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..reports import schedule as S
from ..reports.models import Chapter
from ..security import User, require

router = APIRouter(prefix='/api/admin/report-schedules', tags=['report-schedules'])
files = APIRouter(prefix='/api/admin/generated-reports', tags=['report-schedules'])
Operator = Annotated[User, Depends(require('operator'))]
DB = Annotated[AsyncConnection, Depends(conn)]
MIME = {'pdf': 'application/pdf', 'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}


class Opts(BaseModel):
    chapters: list[Chapter] | None = None
    shelter_radius_km: float = Field(2.0, gt=0, le=20)


class ScheduleIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    kind: Literal['scenario', 'training']
    scenario_id: int | None = None
    formats: list[Literal['pdf', 'docx']] = Field(default_factory=lambda: ['pdf'], min_length=1, max_length=2)
    every: Literal['daily', 'weekly', 'monthly']
    hour_kst: int = Field(8, ge=0, le=23)
    weekday: int | None = Field(None, ge=0, le=6)
    enabled: bool = True
    options: Opts = Field(default_factory=Opts)

    @model_validator(mode='after')
    def _check(self) -> 'ScheduleIn':
        if self.kind == 'scenario' and not self.scenario_id:
            raise ValueError('scenario_id is required for a scenario report')
        self.formats = list(dict.fromkeys(self.formats))
        return self


@router.get('')
async def list_schedules(c: DB, _: Operator) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT s.*, e.title_ko AS scenario_title FROM report_schedules s LEFT JOIN edu_scenarios e ON e.id = s.scenario_id ORDER BY s.id""")))


@router.post('', status_code=201)
async def create(b: ScheduleIn, c: DB, user: Operator, request: Request) -> dict[str, Any]:
    if b.kind == 'scenario' and not (await c.execute(text('SELECT 1 FROM edu_scenarios WHERE id = :i'), {'i': b.scenario_id})).first():
        raise HTTPException(404, '시나리오를 찾을 수 없습니다.')
    nxt = S.next_run(b.every, b.hour_kst, b.weekday, datetime.now(timezone.utc))
    opts = {k: v for k, v in b.options.model_dump().items() if v is not None}
    r = (await c.execute(text("""
        INSERT INTO report_schedules (title, kind, scenario_id, formats, every, hour_kst, weekday, options, enabled, next_run_at, created_by)
        VALUES (:t, :k, :sid, :f, :e, :h, :w, CAST(:o AS jsonb), :en, :n, :u) RETURNING *"""),
        {'t': b.title, 'k': b.kind, 'sid': b.scenario_id if b.kind == 'scenario' else None, 'f': b.formats, 'e': b.every, 'h': b.hour_kst,
         'w': b.weekday, 'o': json.dumps(opts), 'en': b.enabled, 'n': nxt, 'u': user.id})).first()
    await audit(c, 'report_schedule_create', user=user, target=str(r.id), detail={'kind': b.kind, 'every': b.every}, request=request)
    return dict(r._mapping)


class PatchIn(BaseModel):
    enabled: bool


@router.patch('/{sid}')
async def patch(sid: int, b: PatchIn, c: DB, user: Operator) -> dict[str, Any]:
    r = (await c.execute(text('UPDATE report_schedules SET enabled = :e WHERE id = :i RETURNING *'), {'e': b.enabled, 'i': sid})).first()
    if not r:
        raise HTTPException(404, '일정을 찾을 수 없습니다.')
    await audit(c, 'report_schedule_update', user=user, target=str(sid), detail={'enabled': b.enabled})
    return dict(r._mapping)


@router.delete('/{sid}')
async def delete(sid: int, c: DB, user: Operator) -> dict[str, bool]:
    n = (await c.execute(text('DELETE FROM report_schedules WHERE id = :i'), {'i': sid})).rowcount
    if not n:
        raise HTTPException(404, '일정을 찾을 수 없습니다.')
    await audit(c, 'report_schedule_delete', user=user, target=str(sid))
    return {'ok': True}


@router.post('/{sid}/run')
async def run_now(sid: int, c: DB, user: Operator) -> dict[str, Any]:
    sched = (await c.execute(text('SELECT * FROM report_schedules WHERE id = :i'), {'i': sid})).first()
    if not sched:
        raise HTTPException(404, '일정을 찾을 수 없습니다.')
    await c.commit()   # release this request's transaction; generation opens its own
    out = await S.generate(sched)
    return {'results': out}


@files.get('')
async def generated(c: DB, _: Operator, limit: int = 100) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT id, schedule_id, kind, title, report_no, format, filename, size_bytes, sha256, status, error, created_at, (path IS NOT NULL) AS available
        FROM generated_reports ORDER BY created_at DESC LIMIT :l"""), {'l': max(1, min(500, limit))}))


@files.get('/{rid}/download')
async def download(rid: int, c: DB, user: Operator) -> FileResponse:
    r = (await c.execute(text('SELECT * FROM generated_reports WHERE id = :i'), {'i': rid})).first()
    if not r or r.status != 'ok':
        raise HTTPException(404, '보고서 파일이 없습니다.')
    root = Path(get_settings().report_store_dir).resolve()
    p = Path(r.path or '').resolve()
    if not r.path or root not in p.parents or not p.is_file():
        raise HTTPException(410, f'보관 기간({get_settings().report_keep_days}일)이 지나 파일이 삭제되었습니다.')
    await audit(c, 'report_download', user=user, target=r.report_no, detail={'id': rid, 'sha256': r.sha256})
    ko = quote(f'NUKE_AEGIS_{"훈련" if r.kind == "training" else "시나리오"}_보고서_{r.report_no}.{r.format}')
    return FileResponse(p, media_type=MIME[r.format], headers={
        'Content-Disposition': f"attachment; filename=\"{r.filename}\"; filename*=UTF-8''{ko}", 'X-Report-No': r.report_no or '', 'Cache-Control': 'no-store'})
