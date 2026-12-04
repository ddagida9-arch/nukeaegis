"""Worker job: collect official disaster messages and push new ones to subscribers of the matching regions."""
from __future__ import annotations

import json
from typing import Any

from sqlalchemy import text

from ..db import engine
from . import disaster_sms as D
from . import push

LICENSE = '공공누리 (출처: 행정안전부, 재난안전데이터공유플랫폼)'


async def store(items: list[dict[str, Any]], source_id: int) -> list[int]:
    """Insert new messages; returns ids of the rows that were not there before."""
    new: list[int] = []
    async with engine().begin() as c:
        for it in items:
            kind = it['kind'] or '재난문자'
            title = f"[{it['level'] or '재난문자'}] {kind}"
            r = (await c.execute(text("""
                INSERT INTO alerts (source_id, external_id, alert_type, level, official, title, body, area, issued_at, url, collected_at, license, raw)
                VALUES (:sid, :ext, 'disaster_sms', :lvl, TRUE, :title, :body, :area, :issued, :url, now(), :lic, CAST(:raw AS jsonb))
                ON CONFLICT (source_id, external_id) DO NOTHING RETURNING id"""),
                {'sid': source_id, 'ext': it['external_id'], 'lvl': it['level'], 'title': title, 'body': it['message'], 'area': it['area'],
                 'issued': it['issued_at'], 'url': D.PAGE_URL, 'lic': LICENSE, 'raw': json.dumps(it['raw'], ensure_ascii=False)})).first()
            if r:
                new.append(r.id)
    return new


async def job_disaster_sms(cfg: dict[str, Any], key: str | None) -> dict[str, Any]:
    if not key:
        raise RuntimeError('SAFETYDATA_KEY not configured')
    async with engine().connect() as c:
        sid = (await c.execute(text("SELECT id FROM data_sources WHERE key = 'mois_disaster_sms'"))).scalar_one()
    raw = D.parse_payload(await D.fetch(key, int(cfg.get('rows', 50))))
    items, skipped = D.normalize(raw)
    new = await store(items, sid)
    pushed = await push.dispatch(new) if new else {'sent': 0, 'gone': 0, 'errors': 0}
    out: dict[str, Any] = {'messages': len(items), 'new': len(new), 'pushed': pushed['sent']}
    if skipped:
        out['errors'] = [f'{skipped} items without text or time were skipped']
    return out


JOBS = {'mois_disaster_sms': job_disaster_sms}
