"""Site administration (admin role; with ADMIN_REQUIRE_2FA the admin must have signed in with a TOTP code).

  GET  /api/site/admin/overview?days=30     visitors, page views, countries, daily / monthly, returning trend, pages,
                                            simulation runs, paid orders
  GET  /api/site/admin/subscribers          masked list + counts
  GET  /api/site/admin/newsletter/stats?days=   subscribers (total/new/active/pending/unsubscribed), marketing consent
                                            and withdrawals, daily/weekly/monthly series, send success, SNS clicks
  GET  /api/site/admin/newsletter/meta      categories, labels, consent version, send time, provider / mail mode
  POST /api/site/admin/campaigns            {subject, intro, items[], is_ad} or legacy {subject, body, is_ad} → draft
  PUT  /api/site/admin/campaigns/{id}       edit a draft
  POST /api/site/admin/campaigns/{id}/approve  {when: 'now'|'next'|ISO time}  → checks, then send now or schedule
  POST /api/site/admin/campaigns/{id}/cancel   draft / scheduled → canceled
  GET  /api/site/admin/campaigns            list with status and send statistics
  GET  /api/site/admin/settings             SNS URLs + on/off, newsletter on/off, daily send time
  PUT  /api/site/admin/settings             same (URLs must be the platform's own https address)
  GET  /api/site/admin/outbox               recent mails (test mode keeps the body for 30 days)
  GET  /api/site/admin/orders?status=       orders
  POST /api/site/admin/orders/{id}/cancel   {reason[, amount]}  → refund via Toss / DEMO
  GET  /api/site/admin/system               payment / mail / visit-country modes, error log (failed sources + mails)
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..audit import audit
from ..config import get_settings
from ..db import conn
from ..security import User, decrypt_secret, require
from .. import cost
from ..site import mailer, newsletter as NL, toss
from ..site.privacy import mask_email, mask_name

router = APIRouter(prefix='/api/site/admin', tags=['site-admin'])
DB = Annotated[AsyncConnection, Depends(conn)]
_admin = require('admin')


async def strong_admin(request: Request, user: Annotated[User, Depends(_admin)]) -> User:
    import jwt
    if get_settings().admin_require_2fa:
        claims = jwt.decode(request.headers['authorization'][7:], get_settings().secret_key, algorithms=['HS256'])
        if not claims.get('mfa'):
            raise HTTPException(403, '2단계 인증(인증 앱 코드)으로 로그인해야 사이트 운영 메뉴를 쓸 수 있습니다.')
    return user


Admin = Annotated[User, Depends(strong_admin)]


def _rows(res: Any) -> list[dict[str, Any]]:
    return [dict(r._mapping) for r in res]


@router.get('/overview')
async def overview(_: Admin, c: DB, days: int = 30) -> dict[str, Any]:
    days = max(7, min(400, days))
    p = {'d': days}
    win = "day >= CURRENT_DATE - make_interval(days => :d) AND NOT is_bot"
    tot = (await c.execute(text(f'SELECT count(DISTINCT (day, visitor)) AS visitors, count(*) FILTER (WHERE NOT is_dup) AS pageviews, '
                                f'count(*) FILTER (WHERE is_dup) AS reloads FROM site_visits WHERE {win}'), p)).first()
    bots = (await c.execute(text('SELECT count(*) FROM site_visits WHERE day >= CURRENT_DATE - make_interval(days => :d) AND is_bot'), p)).scalar()
    daily = _rows(await c.execute(text(f'SELECT day::text, count(DISTINCT visitor) AS visitors, count(*) FILTER (WHERE NOT is_dup) AS pageviews, '
                                       f'count(DISTINCT visitor) FILTER (WHERE is_return) AS returning FROM site_visits WHERE {win} GROUP BY day ORDER BY day'), p))
    monthly = _rows(await c.execute(text("SELECT to_char(day, 'YYYY-MM') AS month, count(DISTINCT (day, visitor)) AS visitor_days, count(*) FILTER (WHERE NOT is_dup) AS pageviews "
                                         "FROM site_visits WHERE NOT is_bot AND day >= date_trunc('month', CURRENT_DATE) - interval '12 months' GROUP BY 1 ORDER BY 1")))
    countries = _rows(await c.execute(text(f'SELECT country, count(DISTINCT (day, visitor)) AS visitors, count(*) FILTER (WHERE NOT is_dup) AS pageviews '
                                           f'FROM site_visits WHERE {win} GROUP BY country ORDER BY visitors DESC LIMIT 60'), p))
    pages = _rows(await c.execute(text(f'SELECT path, count(*) FILTER (WHERE NOT is_dup) AS pageviews, count(DISTINCT (day, visitor)) AS visitors '
                                       f'FROM site_visits WHERE {win} GROUP BY path ORDER BY pageviews DESC LIMIT 40'), p))
    sims = _rows(await c.execute(text('SELECT kind, count(*) AS n FROM site_events WHERE day >= CURRENT_DATE - make_interval(days => :d) GROUP BY kind ORDER BY n DESC'), p))
    pay = (await c.execute(text("SELECT count(*) FILTER (WHERE status = 'DONE') AS paid, coalesce(sum(amount) FILTER (WHERE status = 'DONE'), 0) AS revenue, "
                                "count(*) FILTER (WHERE status IN ('CANCELED','PARTIAL_CANCELED')) AS refunded, count(*) FILTER (WHERE status IN ('FAILED','ABORTED')) AS failed, "
                                "count(*) FILTER (WHERE status = 'READY') AS pending FROM report_orders WHERE created_at >= now() - make_interval(days => :d)"), p)).first()
    nl = (await c.execute(text("SELECT count(*) FILTER (WHERE status = 'active') AS active, count(*) FILTER (WHERE status = 'pending') AS pending, "
                               "count(*) FILTER (WHERE status = 'unsubscribed') AS unsubscribed, count(*) FILTER (WHERE status = 'active' AND consent_marketing) AS marketing "
                               'FROM newsletter_subscribers'))).first()
    unknown = sum(x['visitors'] for x in countries if x['country'] == 'ZZ')
    return {'days': days, 'visitors': tot.visitors, 'pageviews': tot.pageviews, 'reloads': tot.reloads, 'bot_hits': bots,
            'daily': daily, 'monthly': monthly, 'countries': countries, 'pages': pages, 'simulations': sims,
            'payments': dict(pay._mapping), 'newsletter': dict(nl._mapping), 'country_unknown_share': (unknown / tot.visitors) if tot.visitors else None,
            'notes': ['방문자 = 날짜별 고유 방문자의 합(일 단위 해시가 매일 바뀌므로 기간 전체의 고유 인원은 계산하지 않음)',
                      '재방문 = 브라우저가 이전 날짜에 방문한 적이 있다고 알려 온 방문자(식별자 없이 예/아니요만 전송)',
                      '봇·자동화 도구로 보이는 접속과 30분 안 새로고침은 방문 수에서 뺌',
                      '국가 = 호스팅 프록시(Cloudflare·Vercel 등)가 붙인 국가 헤더. 없으면 ZZ(알 수 없음). IP 원문은 저장하지 않음']}


@router.get('/subscribers')
async def subscribers(_: Admin, c: DB, status: str | None = None, limit: int = 200) -> dict[str, Any]:
    q = 'SELECT id, email_enc, name_enc, country, status, consent_marketing, consent_newsletter_at, consent_marketing_at, confirmed_at, unsubscribed_at, created_at FROM newsletter_subscribers'
    rows = (await c.execute(text(q + (' WHERE status = :s' if status else '') + ' ORDER BY created_at DESC LIMIT :l'), {'s': status, 'l': min(limit, 1000)})).all()
    items = []
    for r in rows:
        e, n = decrypt_secret(r.email_enc), decrypt_secret(r.name_enc)
        items.append({'id': r.id, 'email': mask_email(e) if e else '(해지 후 삭제됨)', 'name': mask_name(n) if n else '-', 'country': r.country, 'status': r.status, 'consent_marketing': r.consent_marketing,
                      'consent_newsletter_at': r.consent_newsletter_at, 'consent_marketing_at': r.consent_marketing_at, 'confirmed_at': r.confirmed_at,
                      'unsubscribed_at': r.unsubscribed_at, 'created_at': r.created_at})
    by_country = _rows(await c.execute(text("SELECT country, count(*) AS n FROM newsletter_subscribers WHERE status = 'active' GROUP BY country ORDER BY n DESC")))
    return {'items': items, 'by_country': by_country, 'mail_mode': mailer.mode()}


class Item(BaseModel):
    category: str = Field(max_length=40)
    kind: str = Field(max_length=20)
    title: str = Field(max_length=200)
    summary: str = Field(max_length=4000)
    source_name: str = Field(default='', max_length=120)
    source_url: str = Field(default='', max_length=500)
    event_date: str = Field(default='', max_length=10)
    ai_summary: bool = False
    fact_checked: bool = False


class Campaign(BaseModel):
    subject: str = Field(min_length=2, max_length=150)
    intro: str = Field(default='', max_length=4000)
    items: list[Item] = Field(default_factory=list, max_length=40)
    body: str = Field(default='', max_length=20000)   # legacy free-text campaign (no items)
    is_ad: bool = False


def _items_from(body: Campaign) -> list[dict[str, Any]]:
    if body.items:
        return [i.model_dump() for i in body.items]
    if body.body.strip():   # legacy free text → one NUKE AEGIS notice item
        return [{'category': 'aegis-news', 'kind': 'notice', 'title': body.subject.strip(), 'summary': body.body.strip(),
                 'source_name': '', 'source_url': '', 'event_date': '', 'ai_summary': False, 'fact_checked': False}]
    return []


@router.post('/campaigns')
async def create_campaign(body: Campaign, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    items = _items_from(body)
    cid = (await c.execute(text("INSERT INTO newsletter_campaigns (subject, body, intro, items, is_ad, created_by, mode, status) "
                                "VALUES (:s, '', :i, CAST(:it AS jsonb), :a, :u, :m, 'draft') RETURNING id"),
                           {'s': body.subject.strip(), 'i': body.intro, 'it': json.dumps(items, ensure_ascii=False), 'a': body.is_ad,
                            'u': user.get('email'), 'm': mailer.mode()})).scalar()
    await audit(c, 'newsletter_draft', user=user, target=str(cid), detail={'items': len(items), 'is_ad': body.is_ad}, request=request)
    return {'id': cid, 'status': 'draft', 'problems': NL.problems(items, body.subject)}


@router.put('/campaigns/{cid}')
async def edit_campaign(cid: int, body: Campaign, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    items = _items_from(body)
    r = (await c.execute(text("UPDATE newsletter_campaigns SET subject = :s, intro = :i, items = CAST(:it AS jsonb), is_ad = :a, updated_at = now() "
                              "WHERE id = :id AND status = 'draft' RETURNING id"),
                         {'s': body.subject.strip(), 'i': body.intro, 'it': json.dumps(items, ensure_ascii=False), 'a': body.is_ad, 'id': cid})).first()
    if not r:
        raise HTTPException(409, '작성 중(초안) 상태의 뉴스레터만 고칠 수 있습니다.')
    await audit(c, 'newsletter_edit', user=user, target=str(cid), request=request)
    return {'id': cid, 'status': 'draft', 'problems': NL.problems(items, body.subject)}


class Approve(BaseModel):
    when: str = Field(default='next', max_length=40)   # 'now' | 'next' (daily send time, KST) | ISO datetime


@router.post('/campaigns/{cid}/approve')
async def approve(cid: int, body: Approve, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    camp = (await c.execute(text('SELECT id, subject, items, status FROM newsletter_campaigns WHERE id = :id FOR UPDATE'), {'id': cid})).first()
    if not camp:
        raise HTTPException(404, '없는 뉴스레터입니다.')
    if camp.status != 'draft':
        raise HTTPException(409, '초안만 승인할 수 있습니다.')
    items = camp.items if isinstance(camp.items, list) else json.loads(camp.items or '[]')
    bad = NL.problems(items, camp.subject)
    if bad:
        raise HTTPException(422, {'code': 'CHECK', 'message': '승인 전에 고칠 점이 있습니다.', 'problems': bad})
    if body.when == 'now':
        when = None
    elif body.when == 'next':
        when = NL.next_slot(await NL.send_time(c))
    else:
        try:
            when = datetime.fromisoformat(body.when.replace('Z', '+00:00'))
        except ValueError:
            raise HTTPException(422, '예약 시각 형식이 올바르지 않습니다.')
        if when.tzinfo is None:
            when = when.replace(tzinfo=NL.KST)   # times without a zone are KST (NEWSLETTER_TIMEZONE)
        if when < datetime.now(timezone.utc) - timedelta(minutes=1):
            raise HTTPException(422, '지난 시각으로는 예약할 수 없습니다.')
    await c.execute(text("UPDATE newsletter_campaigns SET status = 'approved', approved_by = :u, approved_at = now(), scheduled_at = :w, updated_at = now() WHERE id = :id"),
                    {'u': user.get('email'), 'w': when or datetime.now(timezone.utc), 'id': cid})
    await audit(c, 'newsletter_approve', user=user, target=str(cid), detail={'when': when.isoformat() if when else 'now'}, request=request)
    if when is None:
        r = await NL.send_campaign(c, cid)
        await audit(c, 'newsletter_campaign', user=user, target=str(cid), detail={k: r.get(k) for k in ('recipients', 'delivered', 'failed', 'mode')}, request=request)
        return {**r, 'status': 'sent'}
    return {'id': cid, 'status': 'approved', 'scheduled_at': when.isoformat()}


@router.post('/campaigns/{cid}/cancel')
async def cancel_campaign(cid: int, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    r = (await c.execute(text("UPDATE newsletter_campaigns SET status = 'canceled', updated_at = now() WHERE id = :id AND status IN ('draft', 'approved') RETURNING id"),
                         {'id': cid})).first()
    if not r:
        raise HTTPException(409, '이미 발송했거나 취소된 뉴스레터입니다.')
    await audit(c, 'newsletter_cancel', user=user, target=str(cid), request=request)
    return {'id': cid, 'status': 'canceled'}


@router.get('/campaigns')
async def campaigns(_: Admin, c: DB) -> list[dict[str, Any]]:
    rows = _rows(await c.execute(text('SELECT id, subject, intro, items, is_ad, status, created_by, created_at, approved_by, approved_at, scheduled_at, sent_at, '
                                      'recipients, delivered, failed, mode FROM newsletter_campaigns ORDER BY id DESC LIMIT 100')))
    for r in rows:
        its = r['items'] if isinstance(r['items'], list) else json.loads(r['items'] or '[]')
        r['items'] = its
        r['problems'] = NL.problems(its, r['subject']) if r['status'] == 'draft' else []
    return rows


@router.get('/newsletter/meta')
async def nl_meta(_: Admin, c: DB) -> dict[str, Any]:
    st = get_settings()
    return {'categories': [{'key': k, 'ko': ko, 'en': en} for k, ko, en in NL.CATEGORIES], 'kinds': NL.KINDS,
            'consent_version': NL.CONSENT_VERSION, 'send_time': await NL.send_time(c), 'timezone': st.newsletter_timezone,
            'provider': st.newsletter_provider, 'mail_mode': mailer.mode(), 'next_slot': NL.next_slot(await NL.send_time(c)).isoformat()}


@router.get('/newsletter/stats')
async def nl_stats(_: Admin, c: DB, days: int = 30) -> dict[str, Any]:
    days = max(7, min(400, days))
    p = {'d': days}
    subs = (await c.execute(text("SELECT count(*) AS total, count(*) FILTER (WHERE status = 'active') AS active, count(*) FILTER (WHERE status = 'pending') AS pending, "
                                 "count(*) FILTER (WHERE status = 'unsubscribed') AS unsubscribed, count(*) FILTER (WHERE confirmed_at IS NOT NULL) AS verified, "
                                 "count(*) FILTER (WHERE status = 'active' AND consent_marketing) AS marketing_active, "
                                 "count(*) FILTER (WHERE marketing_withdrawn_at IS NOT NULL) AS marketing_withdrawn, "
                                 'count(*) FILTER (WHERE created_at >= now() - make_interval(days => :d)) AS new_in_period FROM newsletter_subscribers'), p)).first()
    ev = "day >= CURRENT_DATE - make_interval(days => :d)"
    series = lambda unit: f"""SELECT to_char(date_trunc('{unit}', day), 'YYYY-MM-DD') AS period,
        count(*) FILTER (WHERE event = 'signup') AS signups, count(*) FILTER (WHERE event = 'confirm') AS confirms,
        count(*) FILTER (WHERE event = 'unsubscribe') AS unsubscribes, count(*) FILTER (WHERE event = 'marketing_consent') AS marketing_consents,
        count(*) FILTER (WHERE event = 'marketing_withdraw') AS marketing_withdrawals
        FROM newsletter_consent_events WHERE {ev} GROUP BY 1 ORDER BY 1"""
    daily = _rows(await c.execute(text(series('day')), p))
    weekly = _rows(await c.execute(text(series('week')), p))
    monthly = _rows(await c.execute(text(series('month').replace(ev, "day >= date_trunc('month', CURRENT_DATE) - interval '12 months'"))))
    send = (await c.execute(text("SELECT count(*) AS campaigns, coalesce(sum(recipients), 0) AS recipients, coalesce(sum(delivered), 0) AS delivered, "
                                 "coalesce(sum(failed), 0) AS failed FROM newsletter_campaigns WHERE status = 'sent' AND sent_at >= now() - make_interval(days => :d)"), p)).first()
    clicks = _rows(await c.execute(text(f'SELECT channel, place, count(*) AS n FROM sns_clicks WHERE {ev} GROUP BY channel, place ORDER BY channel, place'), p))
    click_daily = _rows(await c.execute(text(f'SELECT day::text, channel, count(*) AS n FROM sns_clicks WHERE {ev} GROUP BY day, channel ORDER BY day'), p))
    rate = (send.delivered / send.recipients) if send.recipients else None
    return {'days': days, 'subscribers': dict(subs._mapping), 'daily': daily, 'weekly': weekly, 'monthly': monthly,
            'send': {**dict(send._mapping), 'success_rate': rate}, 'sns_clicks': clicks, 'sns_clicks_daily': click_daily, 'mail_mode': mailer.mode(),
            'notes': ['구독자 수는 이 서버 데이터베이스의 실제 값입니다. 팔로워 수 등 외부 SNS 수치는 연동하지 않았으므로 표시하지 않습니다.',
                      '발송 성공률 = SMTP 서버가 받아들인 메일 / 대상자. 받는 쪽에서 나중에 돌려보낸 반송(bounce)은 SMTP 발송만으로는 알 수 없어 집계하지 않습니다.',
                      '테스트 모드(SMTP 미설정)에서는 메일이 실제로 나가지 않고 발송함에만 기록됩니다.',
                      'SNS 클릭 = 이 사이트의 아이콘을 누른 횟수(IP·쿠키 없이 채널·위치만 기록)입니다.']}


class SnsEntry(BaseModel):
    url: str = Field(default='', max_length=300)
    enabled: bool = True


class Settings(BaseModel):
    kakao: SnsEntry = SnsEntry()
    youtube: SnsEntry = SnsEntry()
    instagram: SnsEntry = SnsEntry()
    tiktok: SnsEntry = SnsEntry()
    newsletter_enabled: bool = True
    send_time: str = Field(default='07:00', pattern=r'^([01]\d|2[0-3]):[0-5]\d$')


@router.get('/settings')
async def get_settings_(_: Admin, c: DB) -> dict[str, Any]:
    cfg = await NL.sns_config(c)
    return {**{k: cfg[k] for k in NL.SNS_KEYS}, 'newsletter_enabled': cfg['newsletter']['enabled'], 'send_time': await NL.send_time(c),
            'allowed_hosts': NL.SNS_HOSTS}


@router.put('/settings')
async def put_settings(body: Settings, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k in NL.SNS_KEYS:
        e: SnsEntry = getattr(body, k)
        url = e.url.strip()
        if url and not NL.valid_sns_url(k, url):
            raise HTTPException(422, f'{k}: 공식 주소(https://{NL.SNS_HOSTS[k][0]}/…)만 등록할 수 있습니다.')
        out[k] = {'url': url, 'enabled': e.enabled}
    out['newsletter'] = {'enabled': body.newsletter_enabled}
    await NL.put_setting(c, 'sns', out, user.get('email'))
    await NL.put_setting(c, 'newsletter_send_time', body.send_time, user.get('email'))
    await audit(c, 'site_settings', user=user, detail={'sns': {k: bool(out[k]['url']) for k in NL.SNS_KEYS}, 'send_time': body.send_time}, request=request)
    return await get_settings_(user, c)


@router.get('/outbox')
async def outbox(_: Admin, c: DB, limit: int = 50) -> list[dict[str, Any]]:
    return _rows(await c.execute(text('SELECT id, at, kind, to_masked, subject, body, mode, ok, error FROM mail_outbox ORDER BY id DESC LIMIT :l'), {'l': min(limit, 500)}))


@router.get('/orders')
async def orders(_: Admin, c: DB, status: str | None = None, limit: int = 200) -> list[dict[str, Any]]:
    q = ('SELECT order_id, kind, title, amount, provider, status, method, approved_at, receipt_url, fail_code, fail_message, downloads, '
         'canceled_at, cancel_reason, cancel_amount, created_at, retain_until FROM report_orders')
    return _rows(await c.execute(text(q + (' WHERE status = :s' if status else '') + ' ORDER BY created_at DESC LIMIT :l'), {'s': status, 'l': min(limit, 1000)}))


class Cancel(BaseModel):
    reason: str = Field(min_length=2, max_length=200)
    amount: int | None = Field(None, gt=0)


@router.post('/orders/{order_id}/cancel')
async def cancel_order(order_id: str, body: Cancel, user: Admin, c: DB, request: Request) -> dict[str, Any]:
    o = (await c.execute(text('SELECT * FROM report_orders WHERE order_id = :o FOR UPDATE'), {'o': order_id})).first()
    if not o:
        raise HTTPException(404, 'order not found')
    if o.status not in ('DONE', 'PARTIAL_CANCELED'):
        raise HTTPException(409, f'환불할 수 없는 상태입니다: {o.status}')
    amount = body.amount or o.amount - (o.cancel_amount or 0)
    if amount > o.amount - (o.cancel_amount or 0):
        raise HTTPException(400, '환불 금액이 남은 결제 금액보다 큽니다.')
    if o.provider == 'toss':
        try:
            await toss.cancel(o.payment_key, body.reason, None if amount == o.amount else amount, idem=f'cancel-{o.order_id}-{(o.cancel_amount or 0) + amount}')
        except toss.TossError as e:
            raise HTTPException(502, {'code': e.code, 'message': e.message})
    total = (o.cancel_amount or 0) + amount
    status = 'CANCELED' if total >= o.amount else 'PARTIAL_CANCELED'
    # a refunded report can no longer be downloaded (full refund); a partial refund keeps the download
    await c.execute(text('UPDATE report_orders SET status = :s, canceled_at = now(), cancel_reason = :r, cancel_amount = :a, updated_at = now(), '
                         "download_token_hash = CASE WHEN :s = 'CANCELED' THEN NULL ELSE download_token_hash END WHERE order_id = :o"),
                    {'s': status, 'r': body.reason, 'a': total, 'o': order_id})
    await audit(c, 'report_refund', user=user, target=order_id, detail={'amount': amount, 'status': status, 'provider': o.provider}, request=request)
    return {'order_id': order_id, 'status': status, 'cancel_amount': total}


@router.get('/system')
async def system(_: Admin, c: DB) -> dict[str, Any]:
    st = get_settings()
    srcs = _rows(await c.execute(text('SELECT key, name, enabled, last_status, last_error, last_success_at, last_run_at FROM data_sources ORDER BY key')))
    mail_err = _rows(await c.execute(text('SELECT at, kind, to_masked, error FROM mail_outbox WHERE NOT ok ORDER BY id DESC LIMIT 30')))
    pay_err = _rows(await c.execute(text("SELECT updated_at AS at, order_id, fail_code, fail_message FROM report_orders WHERE status = 'FAILED' ORDER BY updated_at DESC LIMIT 30")))
    country_hdr = (await c.execute(text("SELECT count(*) FILTER (WHERE country <> 'ZZ') AS known, count(*) AS total FROM site_visits WHERE day >= CURRENT_DATE - 7"))).first()
    return {'payment': {'provider': 'toss' if toss.enabled() else 'demo', 'environment': toss.environment(), 'price': st.report_price_krw},
            'mail': {'mode': mailer.mode(), 'from': st.mail_from}, 'require_2fa': st.admin_require_2fa,
            'visits_country_known': dict(country_hdr._mapping), 'sources': srcs, 'mail_errors': mail_err, 'payment_errors': pay_err,
            'cost': cost.status()}


@router.get('/cost')
async def cost_status(_: Admin, c: DB) -> dict[str, Any]:
    """ZERO COST MODE state + figures this server can read itself (CPU, memory, disk, database size).
    Cloudflare / Oracle billing are not readable from here → None (조회 불가), never estimated."""
    st = get_settings()
    out = cost.status()
    if st.enable_usage_monitoring:
        paths = sorted({p for p in ['/', st.weather_data_dir, st.report_store_dir, st.shelter_files_dir] if p})
        out['resources'] = cost.resources(paths)
        try:
            out['database_bytes'] = (await c.execute(text('SELECT pg_database_size(current_database())'))).scalar()
        except Exception:
            out['database_bytes'] = None
    return out
