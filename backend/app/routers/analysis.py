"""Deterministic anomaly detection + Claude situation reports."""
from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..ai.claude import AIUnavailable, situation_report
from ..audit import audit
from ..config import get_settings
from ..db import conn, rows
from ..security import User, require

router = APIRouter(prefix='/api/analysis', tags=['analysis'])
Viewer = Annotated[User, Depends(require('viewer'))]
Operator = Annotated[User, Depends(require('operator'))]
DB = Annotated[AsyncConnection, Depends(conn)]


async def anomalies_q(c: AsyncConnection) -> list[dict[str, Any]]:
    """Per category: events in the last 24 h vs the daily mean/stddev of the previous 14 days (z-score)."""
    rs = rows(await c.execute(text("""
        WITH days AS (
          SELECT category, date_trunc('day', occurred_at) AS d, count(*) AS n
          FROM geo_events WHERE duplicate_of IS NULL AND occurred_at >= now() - interval '15 days' AND occurred_at < now() - interval '1 day'
          GROUP BY 1, 2),
        base AS (SELECT category, avg(n) AS mean, coalesce(stddev_samp(n), 0) AS sd, count(*) AS ndays FROM days GROUP BY 1),
        cur AS (SELECT category, count(*) AS n FROM geo_events WHERE duplicate_of IS NULL AND occurred_at >= now() - interval '1 day' GROUP BY 1)
        SELECT cur.category, cur.n AS last_24h, round(coalesce(base.mean, 0)::numeric, 2) AS daily_mean,
               round(coalesce(base.sd, 0)::numeric, 2) AS daily_sd, coalesce(base.ndays, 0) AS baseline_days
        FROM cur LEFT JOIN base USING (category)""")))
    out = []
    for r in rs:
        mean, sd = float(r['daily_mean']), float(r['daily_sd'])
        z = (r['last_24h'] - mean) / max(sd, 1.0)
        r['z'] = round(z, 2)
        r['anomalous'] = r['baseline_days'] >= 5 and z >= 3 and r['last_24h'] >= 3
        r['basis'] = f"최근 24시간 {r['last_24h']}건 vs 직전 {r['baseline_days']}일 평균 {mean:.1f}건 (z={z:.1f})"
        out.append(r)
    return sorted(out, key=lambda r: -r['z'])


@router.get('/anomalies')
async def anomalies(_: Viewer, c: DB) -> dict[str, Any]:
    return {'items': await anomalies_q(c), 'method': '범주별 최근 24시간 건수와 직전 14일 일평균·표준편차 비교 (z ≥ 3, 기준일 5일 이상)'}


@router.get('/reports')
async def reports(_: Viewer, c: DB, limit: int = Query(5, ge=1, le=50)) -> list[dict[str, Any]]:
    return rows(await c.execute(text('SELECT id, kind, model, output, risk_level, sources, created_at, error FROM ai_analyses ORDER BY created_at DESC LIMIT :l'), {'l': limit}))


@router.post('/reports')
async def create_report(user: Operator, c: DB, request: Request, hours: int = Query(48, ge=6, le=168)) -> dict[str, Any]:
    s = get_settings()
    if not await bus.lock('ai-report', 60):
        raise HTTPException(429, 'a report is already being generated')
    try:
        evs = rows(await c.execute(text("""
            SELECT e.id, s.key AS source, e.category, e.title, e.place, e.country_iso2, e.occurred_at, e.risk_level, e.risk_basis,
                   e.verification, e.value_type, e.severity_text, e.url
            FROM geo_events e JOIN data_sources s ON s.id = e.source_id
            WHERE e.duplicate_of IS NULL AND e.occurred_at >= now() - make_interval(hours => :h)
            ORDER BY e.risk_level DESC, e.occurred_at DESC LIMIT :n"""), {'h': hours, 'n': s.ai_max_events}))
        if not evs:
            raise HTTPException(409, '분석할 이벤트가 없습니다')
        stats = {'window_hours': hours, 'anomalies': await anomalies_q(c)}
        try:
            out, usage, model = await situation_report(evs, stats)
        except AIUnavailable as e:
            await c.execute(text("INSERT INTO ai_analyses (kind, model, output, error, created_by) VALUES ('situation_report', :m, '{}'::jsonb, :e, :u)"),
                            {'m': s.anthropic_model, 'e': str(e), 'u': user.id})
            raise HTTPException(503, str(e))
        by_id = {e['id']: e for e in evs}
        cited = sorted({i for k in out['key_points'] for i in k['event_ids']} | {i for a in out['anomalies'] for i in a['event_ids']})
        sources = [{'event_id': i, 'source': by_id[i]['source'], 'title': by_id[i]['title'], 'url': by_id[i]['url']} for i in cited]
        r = (await c.execute(text("""INSERT INTO ai_analyses (kind, model, input_event_ids, output, risk_level, sources, created_by, tokens_in, tokens_out)
            VALUES ('situation_report', :m, :ids, CAST(:o AS jsonb), :lvl, CAST(:src AS jsonb), :u, :ti, :to) RETURNING id, created_at"""),
            {'m': model, 'ids': [e['id'] for e in evs], 'o': json.dumps(out, ensure_ascii=False), 'lvl': out['overall_level'],
             'src': json.dumps(sources, ensure_ascii=False), 'u': user.id, 'ti': usage['in'], 'to': usage['out']})).first()
        await audit(c, 'ai_report', user=user, target=str(r.id), detail={'events': len(evs), 'model': model}, request=request)
        await bus.publish('ai_report', {'id': r.id})
        return {'id': r.id, 'created_at': r.created_at, 'model': model, 'output': out, 'sources': sources}
    finally:
        await bus.unlock('ai-report')
