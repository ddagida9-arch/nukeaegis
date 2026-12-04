"""Report export API.

  POST /api/reports/preview       → JSON {outline, html, map_status} (same content as the files)
  POST /api/reports/export/pdf    → application/pdf     (download)
  POST /api/reports/export/docx   → application/vnd.openxmlformats-officedocument.wordprocessingml.document

Security: a signed-in user is required even when PUBLIC_READ is on (reports are heavy and audited); request size
limit (Content-Length); per-user hourly quota in Redis; the server — not the browser — reads every result from the
database (only approved / non-sample data); e-mail addresses and phone numbers in free text and the author are
masked; every export is written to the audit log with its report number and SHA-256; working files live in a
per-request temporary directory that is removed after the response is built, and stale leftovers are swept.
"""
from __future__ import annotations

import hashlib
import logging
import shutil
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import quote

import anyio
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..audit import audit
from ..config import get_settings
from ..db import conn
from ..reports import collect, render_docx, render_html, render_pdf
from ..reports.models import ReportRequest
from ..security import User, current_user

log = logging.getLogger('kgdi.reports')
router = APIRouter(prefix='/api/reports', tags=['reports'])
DB = Annotated[AsyncConnection, Depends(conn)]
MIME = {'pdf': 'application/pdf', 'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}


async def member(request: Request, user: Annotated[User, Depends(current_user)]) -> User:
    if user.role == 'anonymous':
        raise HTTPException(401, '보고서를 만들려면 로그인이 필요합니다.')
    lim = get_settings().report_max_request_mb * 1024 * 1024
    try:
        size = int(request.headers.get('content-length') or 0)
    except ValueError:
        size = 0
    if size > lim:
        raise HTTPException(413, f'요청이 너무 큽니다 (최대 {get_settings().report_max_request_mb} MB). 지도 캡처 해상도를 낮추세요.')
    return user


Member = Annotated[User, Depends(member)]


async def quota(user: User) -> None:
    lim = get_settings().report_per_hour
    key = f"report:quota:{user.id}:{datetime.now(timezone.utc):%Y%m%d%H}"
    try:
        n = await bus.r().incr(key)
        if n == 1:
            await bus.r().expire(key, 3700)
    except Exception:  # noqa: BLE001 — Redis down: do not block reports, but log it
        log.warning('report quota check skipped (redis unavailable)')
        return
    if n > lim:
        raise HTTPException(429, f'보고서 생성 한도(시간당 {lim}건)를 넘었습니다. 잠시 후 다시 시도하세요.', headers={'Retry-After': '600'})


def _sweep(root: Path, max_age_s: int = 900) -> None:
    now = time.time()
    for p in root.glob('rpt-*'):
        try:
            if now - p.stat().st_mtime > max_age_s:
                shutil.rmtree(p, ignore_errors=True)
        except OSError:
            pass


async def _render(fmt: str, doc: Any) -> bytes:
    """Render in a worker thread inside a temporary directory that is always removed."""
    root = Path(get_settings().report_tmp_dir)
    root.mkdir(parents=True, exist_ok=True)
    _sweep(root)
    with tempfile.TemporaryDirectory(prefix='rpt-', dir=root) as tmp:
        data = await anyio.to_thread.run_sync(render_pdf.render if fmt == 'pdf' else render_docx.render, doc)
        path = Path(tmp) / f'report.{fmt}'
        path.write_bytes(data)          # the file exists only for the lifetime of this request
        return path.read_bytes()


def _filename(doc: Any, fmt: str) -> dict[str, str]:
    ko = f'핵재난_시나리오_보고서_{doc.report_no}.{fmt}'
    return {'Content-Disposition': f"attachment; filename=\"nuke-aegis-report-{doc.report_no}.{fmt}\"; filename*=UTF-8''{quote(ko)}",
            'X-Report-No': doc.report_no, 'Cache-Control': 'no-store', 'Access-Control-Expose-Headers': 'Content-Disposition, X-Report-No'}


async def _export(fmt: str, body: ReportRequest, user: User, c: AsyncConnection, request: Request) -> Response:
    await quota(user)
    doc = await collect.build(c, body, user)
    try:
        data = await _render(fmt, doc)
    except render_pdf.FontError as e:
        log.error('report %s font error: %s', doc.report_no, e)
        raise HTTPException(500, f'보고서 글꼴 설정 오류: {e}')
    except Exception:
        log.exception('report %s (%s) failed', doc.report_no, fmt)
        await audit(c, 'report_export_failed', user=user, target=doc.report_no, detail={'format': fmt}, request=request)
        raise HTTPException(500, f'보고서를 만들지 못했습니다 (오류 번호 {doc.report_no}). 관리자에게 문의하세요.')
    digest = hashlib.sha256(data).hexdigest()
    await audit(c, 'report_export', user=user, target=doc.report_no, request=request, detail={
        'format': fmt, 'bytes': len(data), 'sha256': digest, 'simulation_id': doc.simulation_id, 'scenario': doc.scenario_title,
        'chapters': body.options.chapters, 'map': doc.map.status})
    log.info('report %s %s %d bytes', doc.report_no, fmt, len(data))
    return Response(content=data, media_type=MIME[fmt], headers={**_filename(doc, fmt), 'X-Report-SHA256': digest})


@router.post('/export/pdf')
async def export_pdf(body: ReportRequest, user: Member, c: DB, request: Request) -> Response:
    return await _export('pdf', body, user, c, request)


@router.post('/export/docx')
async def export_docx(body: ReportRequest, user: Member, c: DB, request: Request) -> Response:
    return await _export('docx', body, user, c, request)


@router.post('/preview')
async def preview(body: ReportRequest, user: Member, c: DB, request: Request) -> dict[str, Any]:
    await quota(user)
    doc = await collect.build(c, body, user, preview=True)
    await audit(c, 'report_preview', user=user, target=doc.simulation_id, request=request, detail={'chapters': body.options.chapters, 'map': doc.map.status})
    return {'report_no': doc.report_no, 'title': doc.title, 'generated_at': doc.generated_at, 'summary': doc.summary, 'outline': collect.outline(doc),
            'map': {'status': doc.map.status, 'note': doc.map.note}, 'html': render_html.render(doc)}
