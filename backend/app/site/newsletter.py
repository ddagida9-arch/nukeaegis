"""Newsletter content, consent history, sending and SNS settings (명령서: 뉴스레터 및 SNS 통합 커뮤니케이션).

Rules enforced here (not only in the UI):
  • Only campaigns an admin approved are sent; approval checks every item has a category, a fact/analysis/opinion/
    outlook/notice label and — except NUKE AEGIS notices — a source name and an https source link.
  • AI-written summaries must be marked as fact-checked by the admin before approval.
  • Advertising mail goes only to subscribers whose marketing consent is active, with "(광고)" in front of the subject.
  • Recipients are read at send time, so anyone who unsubscribed after scheduling is skipped.
  • Every mail ends with: 뉴스레터 구독 해지 | 광고성 정보 수신 철회 | 개인정보처리방침 | 홈페이지 (+ List-Unsubscribe headers).
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, time, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlparse

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..security import decrypt_secret
from . import mailer
from .privacy import new_token

log = logging.getLogger('kgdi.newsletter')
KST = timezone(timedelta(hours=9))

# wording shown in the sign-up form; bump when the text changes (stored with every consent)
CONSENT_VERSION = '2026-12-01.v2'   # v2: 광고성 정보 수신 동의가 필수 (v1: 선택)

CATEGORIES: list[tuple[str, str, str]] = [
    ('nuclear-security', '핵안보', 'NUCLEAR SECURITY'),
    ('war', '전쟁', 'WAR & CONFLICT'),
    ('climate', '기후위기', 'CLIMATE CRISIS'),
    ('geopolitics', '국제정세', 'GEOPOLITICS'),
    ('disaster', '재난안전', 'DISASTER SAFETY'),
    ('survival', '생존정보', 'SURVIVAL INFORMATION'),
    ('cbrn', '화생방 대응', 'CBRN SAFETY'),
    ('shelter', '핵대피시설 및 핵벙커', 'SHELTER & BUNKER'),
    ('survival-tech', '생존기술 및 생존장비', 'SURVIVAL TECHNOLOGY'),
    ('preparedness', '글로벌 생존정책', 'GLOBAL PREPAREDNESS'),
    ('research', '연구보고서 및 전문교육', 'RESEARCH & EDUCATION'),
    ('aegis-news', 'NUKE AEGIS NEWS', 'NUKE AEGIS NEWS'),
]
CAT_KEYS = {k for k, _, _ in CATEGORIES}
CAT_NAME = {k: f'{ko} {en}' if ko != en else en for k, ko, en in CATEGORIES}
KINDS = {'fact': '사실', 'analysis': '분석', 'opinion': '의견', 'outlook': '전망', 'notice': '공지'}

# ── SNS ───────────────────────────────────────────────────────────────────────────────────────────────────────
SNS_KEYS = ('kakao', 'youtube', 'instagram', 'tiktok')
SNS_HOSTS = {
    'kakao': ('pf.kakao.com',),
    'youtube': ('youtube.com', 'www.youtube.com', 'm.youtube.com'),
    'instagram': ('instagram.com', 'www.instagram.com'),
    'tiktok': ('tiktok.com', 'www.tiktok.com'),
}
_ENV = {'kakao': 'kakao_channel_url', 'youtube': 'youtube_channel_url', 'instagram': 'instagram_profile_url', 'tiktok': 'tiktok_profile_url'}


def valid_sns_url(key: str, url: str) -> bool:
    """Official-account links only: https, the platform's own host, a path (no bare domain), no credentials."""
    try:
        u = urlparse(url)
    except ValueError:
        return False
    return (u.scheme == 'https' and (u.hostname or '') in SNS_HOSTS[key] and not u.username and not u.password
            and len(u.path.strip('/')) >= 2 and len(url) <= 300)


def valid_source_url(url: str) -> bool:
    try:
        u = urlparse(url)
    except ValueError:
        return False
    return u.scheme == 'https' and bool(u.hostname) and '.' in (u.hostname or '') and not u.username and len(url) <= 500


async def get_setting(c: AsyncConnection, key: str) -> Any:
    r = (await c.execute(text('SELECT value FROM site_settings WHERE key = :k'), {'k': key})).first()
    return r.value if r else None


async def put_setting(c: AsyncConnection, key: str, value: Any, by: str | None) -> None:
    await c.execute(text('INSERT INTO site_settings (key, value, updated_by) VALUES (:k, CAST(:v AS jsonb), :u) '
                         'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by'),
                    {'k': key, 'v': json.dumps(value, ensure_ascii=False), 'u': by})


async def sns_config(c: AsyncConnection) -> dict[str, Any]:
    """Effective SNS settings: admin values (site_settings 'sns') over environment defaults. Invalid URLs are dropped."""
    st = get_settings()
    saved = await get_setting(c, 'sns') or {}
    out: dict[str, Any] = {}
    for k in SNS_KEYS:
        s = saved.get(k) or {}
        url = (s.get('url') if 'url' in s else getattr(st, _ENV[k])) or ''
        url = url.strip()
        out[k] = {'url': url if url and valid_sns_url(k, url) else '', 'enabled': bool(s.get('enabled', True))}
    nl = saved.get('newsletter') or {}
    out['newsletter'] = {'enabled': bool(nl.get('enabled', True))}
    return out


async def send_time(c: AsyncConnection) -> str:
    v = await get_setting(c, 'newsletter_send_time')
    t = v if isinstance(v, str) and re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', v) else get_settings().newsletter_send_time
    return t if re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', t) else '07:00'


def next_slot(hhmm: str, now: datetime | None = None) -> datetime:
    """Next daily send time (KST) after now."""
    now = (now or datetime.now(timezone.utc)).astimezone(KST)
    h, m = map(int, hhmm.split(':'))
    slot = datetime.combine(now.date(), time(h, m), KST)
    if slot <= now:
        slot += timedelta(days=1)
    return slot.astimezone(timezone.utc)


# ── consent history ───────────────────────────────────────────────────────────────────────────────────────────
async def log_consent(c: AsyncConnection, email_h: str, event: str, source: str | None = None, version: str | None = CONSENT_VERSION) -> None:
    await c.execute(text('INSERT INTO newsletter_consent_events (email_hash, event, consent_version, source) VALUES (:h, :e, :v, :s)'),
                    {'h': email_h, 'e': event, 'v': version, 's': source})


# ── campaign content ─────────────────────────────────────────────────────────────────────────────────────────
def problems(items: list[dict[str, Any]], subject: str) -> list[str]:
    """Why a campaign cannot be approved yet (empty list = OK)."""
    out: list[str] = []
    if not subject.strip():
        out.append('제목이 없습니다.')
    if not items:
        out.append('기사가 하나도 없습니다.')
    for n, it in enumerate(items, 1):
        p = f'{n}번 기사'
        if it.get('category') not in CAT_KEYS:
            out.append(f'{p}: 분야를 고르세요.')
        if it.get('kind') not in KINDS:
            out.append(f'{p}: 사실·분석·의견·전망·공지 중 하나를 고르세요.')
        if not (it.get('title') or '').strip():
            out.append(f'{p}: 제목이 없습니다.')
        if not (it.get('summary') or '').strip():
            out.append(f'{p}: 본문(요약)이 없습니다.')
        own = it.get('category') == 'aegis-news'
        if not own:
            if not (it.get('source_name') or '').strip():
                out.append(f'{p}: 출처(기관·매체명)를 적으세요.')
            if not valid_source_url(it.get('source_url') or ''):
                out.append(f'{p}: 원문 링크(https)를 넣으세요.')
            if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', it.get('event_date') or ''):
                out.append(f'{p}: 실제 사건 발생일(YYYY-MM-DD)을 넣으세요.')
        if it.get('ai_summary') and not it.get('fact_checked'):
            out.append(f'{p}: AI 요약은 원문과 대조해 사실 확인을 표시해야 승인할 수 있습니다.')
    return out


def _base() -> str:
    st = get_settings()
    return (st.newsletter_unsubscribe_url or st.public_base_url).rstrip('/')


def render(subject: str, intro: str, items: list[dict[str, Any]], written: datetime, token: str | None, is_ad: bool) -> str:
    """Plain-text mail body. Written date (발행일) and event date (사건 발생일) are separate lines; every item shows
    its label (사실/분석/의견/전망/공지) and its source with the original link."""
    st = get_settings()
    home = st.public_base_url.rstrip('/')
    lines = ['NUKE AEGIS 뉴스레터', f'발행일: {written.astimezone(KST):%Y-%m-%d} (KST)', '']
    if intro.strip():
        lines += [intro.strip(), '']
    for it in items:
        lines.append(f'[{CAT_NAME.get(it.get("category"), "")}] [{KINDS.get(it.get("kind"), "")}] {it.get("title", "").strip()}')
        if it.get('event_date'):
            lines.append(f'사건 발생일: {it["event_date"]}')
        lines.append(it.get('summary', '').strip())
        if it.get('source_name') or it.get('source_url'):
            lines.append(f'출처: {it.get("source_name", "").strip()} {it.get("source_url", "").strip()}'.rstrip())
        if it.get('ai_summary'):
            lines.append('※ AI가 작성한 요약을 편집자가 원문과 대조해 확인했습니다.')
        lines.append('')
    lines += ['이 뉴스레터는 정보 제공용이며 공식 재난경보가 아닙니다. 실제 비상 상황에서는 정부 재난문자와 방송 안내를 따르세요.', '']
    if is_ad:
        lines.append('(이 메일은 광고성 정보 수신에 동의하신 분께만 보내는 광고성 정보입니다)')
    b = _base()
    if token:
        lines += ['—',
                  f'뉴스레터 구독 해지: {b}/newsletter/unsubscribe?token={quote(token)}',
                  f'광고성 정보 수신 철회: {b}/newsletter/marketing?token={quote(token)}',
                  f'개인정보처리방침: {home}/privacy',
                  f'홈페이지: {home}/']
    lines.append('NUKE AEGIS · GLOBAL NUCLEAR SAFETY & SURVIVAL PLATFORM · 생존은 운이 아니라 시스템이다.')
    return '\n'.join(lines)


def ad_subject(subject: str, is_ad: bool) -> str:
    s = subject.strip()
    return s if not is_ad or s.startswith('(광고)') else '(광고) ' + s   # 정보통신망법 제50조 제4항


async def send_campaign(c: AsyncConnection, cid: int) -> dict[str, Any]:
    """Send an approved campaign now. Recipients are read here (send time), so later unsubscribes are honoured."""
    camp = (await c.execute(text("SELECT id, subject, intro, items, body, is_ad, status, approved_at FROM newsletter_campaigns WHERE id = :id FOR UPDATE"),
                            {'id': cid})).first()
    if not camp or camp.status != 'approved':
        return {'id': cid, 'sent': False, 'reason': 'not approved'}
    await c.execute(text("UPDATE newsletter_campaigns SET status = 'sending', updated_at = now() WHERE id = :id"), {'id': cid})
    cond = "status = 'active' AND email_enc IS NOT NULL" + (' AND consent_marketing' if camp.is_ad else '')
    subs = (await c.execute(text(f'SELECT id, email_enc FROM newsletter_subscribers WHERE {cond} ORDER BY id'))).all()
    subject = ad_subject(camp.subject, camp.is_ad)
    items = camp.items if isinstance(camp.items, list) else json.loads(camp.items or '[]')
    now = datetime.now(timezone.utc)
    ok = fail = 0
    for s in subs:
        email = decrypt_secret(s.email_enc)
        if not email:
            fail += 1
            continue
        tok, th = new_token()   # personal links: a fresh token per mail (only its hash is stored)
        await c.execute(text('UPDATE newsletter_subscribers SET token_hash = :t WHERE id = :id'), {'t': th, 'id': s.id})
        body = render(subject, camp.intro or '', items, now, tok, camp.is_ad) if items else (
            (camp.body or '') + '\n\n' + render('', '', [], now, tok, camp.is_ad).split('\n—\n', 1)[-1])
        one_click = f'{_base()}/api/monitor/site/newsletter/one-click?token={quote(tok)}'
        if await mailer.send(c, to=email, subject=subject, body=body, kind='campaign', campaign_id=cid, unsubscribe=one_click):
            ok += 1
        else:
            fail += 1
    await c.execute(text("UPDATE newsletter_campaigns SET status = 'sent', sent_at = now(), recipients = :r, delivered = :o, failed = :f, "
                         'mode = :m, subject = :s, updated_at = now() WHERE id = :id'),
                    {'r': len(subs), 'o': ok, 'f': fail, 'm': mailer.mode(), 's': subject, 'id': cid})
    return {'id': cid, 'sent': True, 'recipients': len(subs), 'delivered': ok, 'failed': fail, 'mode': mailer.mode(), 'subject': subject}


async def run_due(c: AsyncConnection, limit: int = 3) -> int:
    """Worker tick: send approved campaigns whose scheduled time has come."""
    ids = [r.id for r in (await c.execute(text("SELECT id FROM newsletter_campaigns WHERE status = 'approved' AND scheduled_at IS NOT NULL "
                                                'AND scheduled_at <= now() ORDER BY scheduled_at LIMIT :n'), {'n': limit})).all()]
    for cid in ids:
        r = await send_campaign(c, cid)
        log.info('scheduled newsletter %s: %s', cid, r)
    return len(ids)
