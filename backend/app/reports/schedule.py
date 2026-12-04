"""Scheduled report generation (worker) and the training comparison report.

- kind 'scenario': the same report as the manual export, built on the server from the saved scenario and the
  current approved data. There is no browser, so the map chapter states that no screen capture was taken.
- kind 'training': a comparison table of finished instructor-led sessions (training_results) in the period.
Files are kept in REPORT_STORE_DIR for REPORT_KEEP_DAYS and listed in the admin screen.
"""
from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import anyio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..db import engine
from ..security import User
from . import collect, render_docx, render_pdf
from .models import Block, ChapterDoc, MapImage, ReportDoc, ReportOptions, ReportRequest, ScenarioIn, Table

log = logging.getLogger('kgdi.report-schedule')
KST = timezone(timedelta(hours=9))
PERIOD_DAYS = {'daily': 1, 'weekly': 7, 'monthly': 30}


def next_run(every: str, hour_kst: int, weekday: int | None, after: datetime) -> datetime:
    """Next run strictly after `after`: daily at HH:00 KST, weekly on `weekday` (0 = Mon), monthly on the 1st."""
    a = after.astimezone(KST)
    cand = a.replace(hour=hour_kst, minute=0, second=0, microsecond=0)
    if every == 'daily':
        if cand <= a:
            cand += timedelta(days=1)
    elif every == 'weekly':
        wd = 0 if weekday is None else weekday
        cand += timedelta(days=(wd - cand.weekday()) % 7)
        if cand <= a:
            cand += timedelta(days=7)
    else:
        cand = cand.replace(day=1)
        if cand <= a:
            y, m = (cand.year + 1, 1) if cand.month == 12 else (cand.year, cand.month + 1)
            cand = cand.replace(year=y, month=m)
    return cand.astimezone(timezone.utc)


async def training_doc(c: AsyncConnection, title: str, days: int, by: str) -> ReportDoc:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rs = (await c.execute(text("""
        SELECT id, session_code, course, title, org, started_at, ended_at, participants, completed, avg_score, step_stats
        FROM training_results WHERE ended_at >= :s ORDER BY ended_at"""), {'s': since})).all()
    now = datetime.now(timezone.utc)
    no = collect.report_no(now)
    fmt = lambda d: d.astimezone(KST).strftime('%Y-%m-%d %H:%M') if d else '—'   # noqa: E731
    pct = lambda v: '—' if v is None else f'{float(v):.1f}%'   # noqa: E731
    sessions = Table(caption='훈련 세션별 결과', columns=['종료 시각 (KST)', '훈련', '기관', '참가', '완료', '평균 정답률'], widths=[2, 3, 2, 1, 1, 1.4],
                     rows=[[fmt(r.ended_at), r.title, r.org or '—', str(r.participants), str(r.completed), pct(r.avg_score)] for r in rs])
    # per-step comparison: one row per step title, one column per session (latest 6)
    recent = rs[-6:]
    titles: list[str] = []
    for r in recent:
        for s in r.step_stats or []:
            if s.get('title') and s['title'] not in titles:
                titles.append(s['title'])
    step_rows = []
    for t in titles:
        row = [t]
        for r in recent:
            hit = next((s for s in (r.step_stats or []) if s.get('title') == t), None)
            row.append(pct(hit.get('correct_rate')) if hit else '—')
        step_rows.append(row)
    steps = Table(caption='단계별 정답률 비교 (최근 6개 세션)', columns=['단계'] + [f"{fmt(r.ended_at)[:10]} {r.title[:10]}" for r in recent], rows=step_rows)
    total = sum(r.participants for r in rs)
    avg = [float(r.avg_score) for r in rs if r.avg_score is not None]
    blocks = [Block(no='1.1', title='기간 요약', paragraphs=[
        f'{fmt(since)} ~ {fmt(now)} 동안 끝난 교관 진행 훈련 {len(rs)}회, 참가 연인원 {total}명.',
        f'세션 평균 정답률의 평균: {pct(sum(avg) / len(avg)) if avg else "—"} (퀴즈가 있는 단계 기준).',
    ])]
    if rs:
        blocks.append(Block(no='1.2', title='세션별 결과', tables=[sessions]))
        blocks.append(Block(no='1.3', title='단계별 정답률 비교', tables=[steps] if step_rows else [],
                            paragraphs=[] if step_rows else ['단계별 기록이 없습니다.']))
    else:
        blocks.append(Block(no='1.2', title='세션별 결과', status='no_data', status_note='데이터 미연동 — 이 기간에 끝난 교관 진행 훈련이 없습니다.'))
    ch = ChapterDoc(no='제1장', key='training', title='훈련 결과 비교', blocks=blocks)
    ap = ChapterDoc(no='부록 A', key='notes', title='자료와 한계', blocks=[Block(no='A.1', title='자료', bullets=[
        '교관이 훈련을 마칠 때 저장한 익명 요약(참가 수, 완료 수, 정답률)만 사용합니다. 참가자 이름은 저장하지 않습니다.',
        '정답률은 교관 화면이 강의 자료의 정답과 참가자 선택을 비교해 계산한 값입니다.',
        '훈련 결과는 교육 효과를 보는 참고 자료이며 개인 평가나 실제 대응 능력의 증명이 아닙니다.',
    ])])
    return ReportDoc(report_no=no, version='1.0', title=title, org=get_settings().report_org, generated_at=now, generated_by=by,
                     target=f'최근 {days}일', scenario_title='교관 진행 훈련', simulation_id=f'TRAINING-{days}D', summary=[
                         f'끝난 훈련 {len(rs)}회, 참가 연인원 {total}명.', '자동 생성 보고서 (일정에 따라 서버가 생성).'],
                     chapters=[ch], appendices=[ap], map=MapImage(status='excluded', caption='', note='훈련 보고서에는 지도가 없습니다.'),
                     disclaimer='교육·훈련 기록입니다. 실제 재난 대응 판단에 쓰지 마십시오.')


async def scenario_doc(c: AsyncConnection, sched: Any, by: User) -> ReportDoc:
    sc = (await c.execute(text('SELECT id, slug, title_ko, summary_ko, settings FROM edu_scenarios WHERE id = :i'), {'i': sched.scenario_id})).first()
    if sc is None:
        raise RuntimeError('시나리오가 삭제되었습니다')
    opts = dict(sched.options or {})
    opts.setdefault('title', sched.title)
    req = ReportRequest(simulation_id=f'SCHEDULE-{sched.id}', scenario=ScenarioIn(id=sc.id, slug=sc.slug, title=sc.title_ko, summary=sc.summary_ko or '', settings=sc.settings),
                        options=ReportOptions(**opts), map_error='자동 생성 보고서 — 브라우저 화면 캡처 없이 서버가 만들었습니다.')
    return await collect.build(c, req, by)


async def generate(sched: Any) -> list[dict[str, Any]]:
    """Build and store every format of one schedule; returns the generated_reports rows written."""
    s = get_settings()
    by = User({'id': sched.created_by, 'role': 'admin', 'email': 'scheduler@nuke-aegis'})
    out = []
    async with engine().begin() as c:
        try:
            doc = await (training_doc(c, sched.title, PERIOD_DAYS[sched.every], '자동 생성 (일정)') if sched.kind == 'training' else scenario_doc(c, sched, by))
        except Exception as e:  # noqa: BLE001
            for fmt in sched.formats:
                await c.execute(text("INSERT INTO generated_reports (schedule_id, kind, title, format, status, error) VALUES (:s, :k, :t, :f, 'error', :e)"),
                                {'s': sched.id, 'k': sched.kind, 't': sched.title, 'f': fmt, 'e': f'{type(e).__name__}: {e}'[:500]})
            log.warning('schedule %s failed: %s', sched.id, e)
            return [{'format': f, 'status': 'error'} for f in sched.formats]
    for fmt in sched.formats:
        status, err, path, size, digest, name = 'ok', None, None, None, None, None
        try:
            data = await anyio.to_thread.run_sync(render_pdf.render if fmt == 'pdf' else render_docx.render, doc)
            day = datetime.now(KST)
            d = Path(s.report_store_dir) / f'{day:%Y}' / f'{day:%m}'
            d.mkdir(parents=True, exist_ok=True)
            name = f'nuke-aegis-{sched.kind}-{doc.report_no}.{fmt}'
            p = d / name
            p.write_bytes(data)
            path, size, digest = str(p), len(data), hashlib.sha256(data).hexdigest()
        except Exception as e:  # noqa: BLE001
            status, err = 'error', f'{type(e).__name__}: {e}'[:500]
            log.exception('render %s %s', sched.id, fmt)
        async with engine().begin() as c:
            await c.execute(text("""INSERT INTO generated_reports (schedule_id, kind, title, report_no, format, filename, path, size_bytes, sha256, status, error)
                VALUES (:s, :k, :t, :no, :f, :n, :p, :sz, :h, :st, :e)"""),
                {'s': sched.id, 'k': sched.kind, 't': sched.title, 'no': doc.report_no, 'f': fmt, 'n': name, 'p': path, 'sz': size, 'h': digest, 'st': status, 'e': err})
        out.append({'format': fmt, 'status': status, 'report_no': doc.report_no})
    return out


async def run_due() -> int:
    """Called by the worker every tick: generate schedules whose time has come, then move them to the next run."""
    async with engine().connect() as c:
        due = (await c.execute(text('SELECT * FROM report_schedules WHERE enabled AND next_run_at <= now() ORDER BY next_run_at LIMIT 5'))).all()
    for sched in due:
        await generate(sched)
        async with engine().begin() as c:
            await c.execute(text('UPDATE report_schedules SET last_run_at = now(), next_run_at = :n WHERE id = :i'),
                            {'n': next_run(sched.every, sched.hour_kst, sched.weekday, datetime.now(timezone.utc)), 'i': sched.id})
    return len(due)


async def sweep_old() -> int:
    """Delete stored files older than REPORT_KEEP_DAYS (rows stay, marked without a file)."""
    s = get_settings()
    async with engine().begin() as c:
        old = (await c.execute(text("SELECT id, path FROM generated_reports WHERE path IS NOT NULL AND created_at < now() - make_interval(days => :d)"),
                               {'d': s.report_keep_days})).all()
        for r in old:
            try:
                Path(r.path).unlink(missing_ok=True)
            except OSError:
                pass
            await c.execute(text('UPDATE generated_reports SET path = NULL WHERE id = :i'), {'i': r.id})
    return len(old)
