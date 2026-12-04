"""Public site endpoints: anonymous visit counter, newsletter (double opt-in, unsubscribe, deletion), paid reports.

  POST /api/site/visit                     {path, returning}           → 204   (no IP stored; daily-rotating hash)
  POST /api/site/event                     {kind}                      → 204   (simulation run counter, no inputs)
  POST /api/site/newsletter                {email, consent_privacy, consent_marketing, source}   (name/country: legacy, optional)
  POST /api/site/newsletter/confirm        {token}
  POST /api/site/newsletter/unsubscribe    {token}                     → address wiped, consent history kept (hash only)
  POST /api/site/newsletter/unsubscribe-request {email}                → mails an unsubscribe link (same answer either way)
  POST /api/site/newsletter/marketing-withdraw {token}                 → advertising consent withdrawn, newsletter stays
  GET|POST /api/site/newsletter/one-click?token=   RFC 8058 List-Unsubscribe-Post (GET only redirects: link scanners)
  GET  /api/site/sns                       official channel URLs (empty = 준비 중) + newsletter on/off
  POST /api/site/sns-click                 {channel, place}            → 204 (count only, no IP)
  POST /api/site/newsletter/delete-request {email}                     → mails a deletion link (same answer either way)
  POST /api/site/newsletter/delete         {token}                     → row removed
  GET  /api/site/pay/config                → {mode, client_key, price}
  POST /api/site/pay/orders                {content}                   → {order_id, amount, order_name, content_sha256}
  POST /api/site/pay/confirm               {paymentKey, orderId, amount} → server re-verifies amount & status → grant
  POST /api/site/pay/fail                  {orderId, code, message}
  GET  /api/site/pay/orders/{order_id}     ?token=                     → status / receipt (only with the download token)
  POST /api/site/pay/orders/{order_id}/pdf {token, content}            → application/pdf (hash must match the order)
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus, cost
from ..audit import client_ip
from ..config import get_settings
from ..db import conn
from ..security import decrypt_secret, encrypt_secret
from ..site import mailer, newsletter as NL, toss
from ..site.paid_report import KIND_KO, ReportContent, content_hash, render
from ..site.privacy import country_of, email_hash, is_bot, mask_email, new_token, sha256, today_kst, valid_email, visitor_hash

log = logging.getLogger('kgdi.site')
router = APIRouter(prefix='/api/site', tags=['site'])
DB = Annotated[AsyncConnection, Depends(conn)]
ISO2 = re.compile(r'^[A-Z]{2}$')


def _fail(status: int, code: str, message: str) -> JSONResponse:
    """Error answer that keeps the transaction (an HTTPException would roll back the FAILED status we just wrote)."""
    return JSONResponse({'detail': {'code': code, 'message': message}}, status_code=status, headers={'Cache-Control': 'no-store'})


async def _limit(request: Request, bucket: str, n: int) -> None:
    ok, wait = await bus.allow(f'site:{bucket}:{client_ip(request) or "?"}', n)
    if not ok:
        raise HTTPException(429, f'too many requests, retry in {wait}s')


# ── visitor statistics ─────────────────────────────────────────────────────────────────────────────────────────
class Visit(BaseModel):
    path: str = Field(min_length=1, max_length=200)
    returning: bool = False


def _clean_path(p: str) -> str:
    p = p.split('?')[0].split('#')[0]
    p = re.sub(r'/+$', '', p) or '/'
    return p if re.fullmatch(r'/[A-Za-z0-9/_\-.]*', p) else '/(other)'


async def _housekeeping(c: AsyncConnection) -> None:
    """At most once an hour: drop old anonymous visits, unconfirmed sign-ups and outbox bodies."""
    if not await bus.lock('site-housekeeping', 3600):
        return
    st = get_settings()
    await c.execute(text('DELETE FROM site_visits WHERE day < CURRENT_DATE - make_interval(days => :d)'), {'d': st.visit_keep_days})
    await c.execute(text('DELETE FROM site_events WHERE day < CURRENT_DATE - make_interval(days => :d)'), {'d': st.visit_keep_days})
    await c.execute(text("DELETE FROM newsletter_subscribers WHERE status = 'pending' AND created_at < now() - make_interval(days => :d)"),
                    {'d': st.newsletter_pending_days})
    await c.execute(text("UPDATE mail_outbox SET body = NULL WHERE body IS NOT NULL AND at < now() - interval '30 days'"))


@router.post('/visit', status_code=204)
async def visit(body: Visit, request: Request, c: DB) -> Response:
    await _limit(request, 'visit', 120)
    ua = request.headers.get('user-agent', '')[:400]
    day = today_kst()
    v = await visitor_hash(client_ip(request) or '?', ua, day)
    path = _clean_path(body.path)
    dup = (await c.execute(text("SELECT 1 FROM site_visits WHERE day = :d AND visitor = :v AND path = :p AND at > now() - interval '30 minutes' LIMIT 1"),
                           {'d': day, 'v': v, 'p': path})).first() is not None
    await c.execute(text('INSERT INTO site_visits (day, visitor, is_return, country, path, is_bot, is_dup) VALUES (:d, :v, :r, :c, :p, :b, :dup)'),
                    {'d': day, 'v': v, 'r': body.returning, 'c': country_of(request), 'p': path, 'b': is_bot(ua), 'dup': dup})
    await _housekeeping(c)
    return Response(status_code=204)


class Event(BaseModel):
    kind: str = Field(pattern='^(sim_nuclear|sim_climate|sim_carbon|sim_explosion|report_preview)$')


@router.post('/event', status_code=204)
async def event(body: Event, request: Request, c: DB) -> Response:
    await _limit(request, 'event', 60)
    if not is_bot(request.headers.get('user-agent', '')):
        await c.execute(text('INSERT INTO site_events (kind, country) VALUES (:k, :c)'), {'k': body.kind, 'c': country_of(request)})
    return Response(status_code=204)


# ── newsletter ─────────────────────────────────────────────────────────────────────────────────────────────────
class SignUp(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    consent_privacy: bool | None = None     # 개인정보 수집·이용 동의 (필수)
    consent_newsletter: bool | None = None  # legacy name of the same required consent
    consent_marketing: bool = False         # 광고성 정보 이메일 수신 동의 (필수, 2026-12-01.v2부터)
    source: str | None = Field(default=None, max_length=120)   # page the form was opened on
    country: str | None = Field(default=None, max_length=2)    # legacy form only; no longer asked
    name: str | None = Field(default=None, max_length=60)


def _link(path: str, token: str) -> str:
    st = get_settings()
    return f'{(st.newsletter_unsubscribe_url or st.public_base_url).rstrip("/")}{path}?token={quote(token)}'


def _source(v: str | None) -> str | None:
    if not v:
        return None
    v = v.strip()[:120]
    return v if re.fullmatch(r'/[A-Za-z0-9/_\-.]*(#[a-z0-9-]+)?|(header|footer|menu|modal|page):[A-Za-z0-9/_\-.]*', v) else None


GENERIC_OK = {'ok': True, 'message': '확인 메일을 보냈습니다. 메일의 링크를 눌러야 신청이 완료됩니다.'}


@router.post('/newsletter')
async def subscribe(body: SignUp, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nl', 8)
    email = body.email.strip()
    if not valid_email(email):
        raise HTTPException(422, '이메일 주소 형식이 올바르지 않습니다.')
    if not (body.consent_privacy or body.consent_newsletter):
        raise HTTPException(422, '개인정보 수집·이용 동의(필수)가 필요합니다.')
    if not body.consent_marketing:
        raise HTTPException(422, '광고성 정보 이메일 수신 동의(필수)가 필요합니다.')
    if not (await NL.sns_config(c))['newsletter']['enabled']:
        raise HTTPException(503, '뉴스레터 신청을 잠시 받지 않습니다.')
    name = re.sub(r'[\x00-\x1f<>]', '', body.name or '').strip() or None
    country = (body.country or '').upper()
    country = country if ISO2.match(country) else 'ZZ'
    src = _source(body.source)
    h = email_hash(email)
    cur = (await c.execute(text('SELECT id, status FROM newsletter_subscribers WHERE email_hash = :h FOR UPDATE'), {'h': h})).first()
    if cur and cur.status == 'active':
        # already subscribed: no second row, no second mail, and the same answer as a new sign-up so the form cannot be
        # used to find out whether someone's address is on the list
        return {**GENERIC_OK, 'mail_mode': mailer.mode()}
    token, th = new_token()
    params = {'h': h, 'e': encrypt_secret(email), 'n': encrypt_secret(name) if name else None, 'c': country, 'm': body.consent_marketing,
              't': th, 'v': NL.CONSENT_VERSION, 's': src}
    if cur:   # pending again, or re-subscribing after an unsubscribe: a brand-new consent (old consent is not reused)
        await c.execute(text("UPDATE newsletter_subscribers SET email_enc = :e, name_enc = :n, country = :c, status = 'pending', consent_newsletter_at = now(), "
                             "consent_marketing = :m, consent_marketing_at = CASE WHEN :m THEN now() ELSE NULL END, marketing_withdrawn_at = NULL, "
                             'unsubscribed_at = NULL, confirmed_at = NULL, token_hash = :t, consent_version = :v, source = :s, updated_at = now() WHERE email_hash = :h'), params)
    else:
        await c.execute(text('INSERT INTO newsletter_subscribers (email_hash, email_enc, name_enc, country, consent_newsletter_at, consent_marketing, consent_marketing_at, '
                             'token_hash, consent_version, source) VALUES (:h, :e, :n, :c, now(), :m, CASE WHEN :m THEN now() ELSE NULL END, :t, :v, :s)'), params)
    await NL.log_consent(c, h, 'signup', src)
    await NL.log_consent(c, h, 'privacy_consent', src)
    if body.consent_marketing:
        await NL.log_consent(c, h, 'marketing_consent', src)
    await mailer.send(c, to=email, kind='confirm', subject='[NUKE AEGIS] 뉴스레터 신청 확인',
                      body=f'NUKE AEGIS 뉴스레터 신청을 확인하려면 아래 링크를 열고 [신청 확인]을 누르세요 ({get_settings().newsletter_pending_days}일 안에).\n\n'
                           f'{_link("/newsletter/confirm", token)}\n\n본인이 신청하지 않았다면 이 메일을 무시하세요. 확인하지 않은 신청은 자동으로 삭제됩니다.\n'
                           f'개인정보 수집·이용 동의: 예 · 광고성 정보 이메일 수신 동의: 예 (동의 문구 버전 {NL.CONSENT_VERSION})\n'
                           f'광고성 정보 수신은 메일 아래 [광고성 정보 수신 철회] 링크로 언제든지 철회할 수 있습니다.')
    return {**GENERIC_OK, 'mail_mode': mailer.mode()}


class TokenBody(BaseModel):
    token: str = Field(min_length=20, max_length=100)


@router.post('/newsletter/confirm')
async def confirm_sub(body: TokenBody, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nlt', 20)
    r = (await c.execute(text("UPDATE newsletter_subscribers SET status = 'active', confirmed_at = COALESCE(confirmed_at, now()), updated_at = now() "
                              "WHERE token_hash = :t AND status IN ('pending', 'active') RETURNING id, email_hash"), {'t': sha256(body.token)})).first()
    if not r:
        raise HTTPException(404, '링크가 만료되었거나 올바르지 않습니다. 다시 신청하세요.')
    await NL.log_consent(c, r.email_hash, 'confirm')
    return {'ok': True, 'status': 'active', 'unsubscribe_url': _link('/newsletter/unsubscribe', body.token)}


async def _unsubscribe(c: AsyncConnection, token_hash: str) -> bool:
    # the address (and the old name) is wiped right away; the keyed hash + consent history remain as the record
    r = (await c.execute(text("UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = now(), consent_marketing = FALSE, "
                              'marketing_withdrawn_at = CASE WHEN consent_marketing THEN now() ELSE marketing_withdrawn_at END, '
                              "email_enc = NULL, name_enc = NULL, token_hash = :nt, updated_at = now() WHERE token_hash = :t AND status <> 'unsubscribed' "
                              'RETURNING email_hash'), {'t': token_hash, 'nt': new_token()[1]})).first()
    if r:
        await NL.log_consent(c, r.email_hash, 'unsubscribe', version=None)
    return bool(r)


@router.post('/newsletter/unsubscribe')
async def unsubscribe(body: TokenBody, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nlt', 20)
    if not await _unsubscribe(c, sha256(body.token)):
        raise HTTPException(404, '링크가 올바르지 않거나 이미 구독 해지되었습니다.')
    return {'ok': True, 'status': 'unsubscribed'}


@router.get('/newsletter/one-click')
async def one_click_get(token: str = '') -> Response:
    # link scanners and previews only GET: never unsubscribe here, just show the page with the confirm button
    return Response(status_code=303, headers={'Location': _link('/newsletter/unsubscribe', token), 'Cache-Control': 'no-store'})


@router.post('/newsletter/one-click')
async def one_click(request: Request, c: DB, token: str = '') -> Response:
    """RFC 8058 one-click unsubscribe (mail clients POST 'List-Unsubscribe=One-Click')."""
    await _limit(request, 'nlt', 20)
    form = (await request.body()).decode(errors='ignore')
    if 'List-Unsubscribe=One-Click' not in form or not 20 <= len(token) <= 100:
        raise HTTPException(400, 'bad request')
    await _unsubscribe(c, sha256(token))
    return Response(status_code=200, content='unsubscribed', media_type='text/plain')


@router.post('/newsletter/marketing-withdraw')
async def marketing_withdraw(body: TokenBody, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nlt', 20)
    r = (await c.execute(text('UPDATE newsletter_subscribers SET consent_marketing = FALSE, marketing_withdrawn_at = now(), updated_at = now() '
                              'WHERE token_hash = :t RETURNING email_hash, status'), {'t': sha256(body.token)})).first()
    if not r:
        raise HTTPException(404, '링크가 올바르지 않습니다.')
    await NL.log_consent(c, r.email_hash, 'marketing_withdraw', version=None)
    return {'ok': True, 'marketing': False, 'status': r.status}


class Unsub(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.post('/newsletter/unsubscribe-request')
async def unsubscribe_request(body: Unsub, request: Request, c: DB) -> dict[str, Any]:
    """Unsubscribe from the website without logging in: an e-mailed link proves the address belongs to the visitor."""
    await _limit(request, 'nl', 8)
    email = body.email.strip()
    if not valid_email(email):
        raise HTTPException(422, '이메일 주소 형식이 올바르지 않습니다.')
    r = (await c.execute(text("SELECT id FROM newsletter_subscribers WHERE email_hash = :h AND status IN ('pending', 'active')"),
                         {'h': email_hash(email)})).first()
    if r:
        token, th = new_token()
        await c.execute(text('UPDATE newsletter_subscribers SET token_hash = :t, updated_at = now() WHERE id = :id'), {'t': th, 'id': r.id})
        await mailer.send(c, to=email, kind='unsubscribe_confirm', subject='[NUKE AEGIS] 뉴스레터 구독 해지 확인',
                          body=f'NUKE AEGIS 뉴스레터 구독을 해지하려면 아래 링크를 열고 [구독 해지]를 누르세요.\n\n{_link("/newsletter/unsubscribe", token)}\n\n'
                               f'광고성 정보 수신 철회 (뉴스레터는 계속 받기): {_link("/newsletter/marketing", token)}\n\n요청하지 않았다면 이 메일을 무시하세요.')
    return {'ok': True, 'message': '구독 중인 주소라면 구독 해지 링크를 메일로 보냈습니다. 메일의 링크에서 해지를 마무리하세요.', 'mail_mode': mailer.mode()}


# ── SNS (official channels) ────────────────────────────────────────────────────────────────────────────────────
@router.get('/sns')
async def sns(c: DB) -> JSONResponse:
    cfg = await NL.sns_config(c)
    return JSONResponse(cfg, headers={'Cache-Control': 'public, max-age=300'})


class Click(BaseModel):
    channel: str = Field(pattern=r'^(newsletter|kakao|youtube|instagram|tiktok)$')
    place: str = Field(default='header', pattern=r'^(header|footer|menu|modal)$')


@router.post('/sns-click', status_code=204)
async def sns_click(body: Click, request: Request, c: DB) -> Response:
    if is_bot(request.headers.get('user-agent', '')):
        return Response(status_code=204)
    await _limit(request, 'snsc', 60)
    await c.execute(text('INSERT INTO sns_clicks (channel, place) VALUES (:c, :p)'), {'c': body.channel, 'p': body.place})
    return Response(status_code=204)


class DelReq(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.post('/newsletter/delete-request')
async def delete_request(body: DelReq, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nl', 8)
    email = body.email.strip()
    if not valid_email(email):
        raise HTTPException(422, '이메일 주소 형식이 올바르지 않습니다.')
    r = (await c.execute(text('SELECT id FROM newsletter_subscribers WHERE email_hash = :h'), {'h': email_hash(email)})).first()
    if r:
        token, th = new_token()
        await c.execute(text('UPDATE newsletter_subscribers SET token_hash = :t, updated_at = now() WHERE id = :id'), {'t': th, 'id': r.id})
        await mailer.send(c, to=email, kind='delete_confirm', subject='[NUKE AEGIS] 개인정보 삭제 요청 확인',
                          body=f'NUKE AEGIS 뉴스레터에 저장된 이름·이메일·동의 기록을 삭제하려면 아래 링크를 누르세요.\n\n{_link("/newsletter/delete", token)}\n\n'
                               '요청하지 않았다면 이 메일을 무시하세요.')
    return {'ok': True, 'message': '등록된 주소라면 삭제 확인 메일을 보냈습니다.', 'mail_mode': mailer.mode()}


@router.post('/newsletter/delete')
async def delete_sub(body: TokenBody, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'nlt', 20)
    r = (await c.execute(text('DELETE FROM newsletter_subscribers WHERE token_hash = :t RETURNING id, email_hash'), {'t': sha256(body.token)})).first()
    if not r:
        raise HTTPException(404, '링크가 만료되었거나 이미 삭제되었습니다.')
    # deletion request: the consent history of this hash goes too (only a 'delete' marker stays, without any address)
    await c.execute(text("DELETE FROM newsletter_consent_events WHERE email_hash = :h"), {'h': r.email_hash})
    await NL.log_consent(c, r.email_hash, 'delete', version=None)
    await c.execute(text("INSERT INTO audit_logs (actor, action, target) VALUES ('subscriber', 'newsletter_deleted', :id)"), {'id': str(r.id)})
    return {'ok': True, 'deleted': True}


# ── paid reports ───────────────────────────────────────────────────────────────────────────────────────────────
def _provider() -> str:
    return 'toss' if toss.enabled() else 'demo'


@router.get('/pay/config')
async def pay_config() -> dict[str, Any]:
    st = get_settings()
    return {'mode': toss.environment(), 'provider': _provider(), 'client_key': st.toss_client_key if toss.enabled() else None,
            'price': st.report_price_krw, 'currency': 'KRW', 'download_days': st.report_download_days, 'download_max': st.report_download_max,
            'sales_enabled': cost.report_sales_allowed()}


class NewOrder(BaseModel):
    content: ReportContent


@router.post('/pay/orders')
async def create_order(body: NewOrder, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'order', 20)
    if not cost.report_sales_allowed():
        raise HTTPException(403, {'code': 'DISABLED_ZERO_COST', 'message': cost.ZERO_COST_MSG})
    st = get_settings()
    h = content_hash(body.content)
    paid = (await c.execute(text("SELECT order_id FROM report_orders WHERE content_sha256 = :h AND status = 'DONE' AND created_at > now() - interval '7 days' LIMIT 1"),
                            {'h': h})).first()
    if paid:   # the same report was already bought (same browser / same analysis) → do not charge twice
        raise HTTPException(409, {'code': 'ALREADY_PAID', 'order_id': paid.order_id, 'message': '이 보고서는 이미 결제되었습니다. 결제한 기기에서 다시 내려받을 수 있습니다.'})
    order_id = 'NA' + datetime.now(timezone.utc).strftime('%y%m%d') + secrets.token_hex(8).upper()
    title = body.content.title[:100]
    await c.execute(text('INSERT INTO report_orders (order_id, kind, title, content_sha256, amount, provider) VALUES (:o, :k, :t, :h, :a, :p)'),
                    {'o': order_id, 'k': body.content.kind, 't': title, 'h': h, 'a': st.report_price_krw, 'p': _provider()})
    return {'order_id': order_id, 'amount': st.report_price_krw, 'currency': 'KRW', 'order_name': f'{KIND_KO[body.content.kind]} PDF',
            'content_sha256': h, 'provider': _provider(), 'mode': toss.environment()}


class Confirm(BaseModel):
    paymentKey: str = Field(min_length=1, max_length=200)
    orderId: str = Field(min_length=6, max_length=64)
    amount: int


async def _grant(c: AsyncConnection, order_id: str) -> dict[str, Any]:
    st = get_settings()
    token = secrets.token_urlsafe(32)
    exp = datetime.now(timezone.utc) + timedelta(days=st.report_download_days)
    await c.execute(text('UPDATE report_orders SET download_token_hash = :t, download_expires_at = :x, updated_at = now() WHERE order_id = :o'),
                    {'t': sha256(token), 'x': exp, 'o': order_id})
    return {'download_token': token, 'expires_at': exp.isoformat(), 'max_downloads': st.report_download_max}


def _public(o: Any) -> dict[str, Any]:
    return {'order_id': o.order_id, 'kind': o.kind, 'title': o.title, 'amount': o.amount, 'status': o.status, 'provider': o.provider,
            'method': o.method, 'approved_at': o.approved_at.isoformat() if o.approved_at else None, 'receipt_url': o.receipt_url,
            'downloads': o.downloads, 'canceled_at': o.canceled_at.isoformat() if o.canceled_at else None}


@router.post('/pay/confirm')
async def confirm_payment(body: Confirm, request: Request, c: DB) -> Any:
    await _limit(request, 'confirm', 20)
    o = (await c.execute(text('SELECT * FROM report_orders WHERE order_id = :o FOR UPDATE'), {'o': body.orderId})).first()
    if not o:
        raise HTTPException(404, '주문을 찾을 수 없습니다.')
    if body.amount != o.amount:   # the amount in the redirect URL can be edited by the buyer — never trust it
        await c.execute(text("UPDATE report_orders SET status = 'FAILED', fail_code = 'AMOUNT_MISMATCH', fail_message = :m, updated_at = now() WHERE order_id = :o AND status = 'READY'"),
                        {'o': o.order_id, 'm': f'requested {body.amount} != order {o.amount}'})
        return _fail(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 다릅니다. 결제가 승인되지 않았습니다.')
    if o.status == 'DONE':
        if o.payment_key == body.paymentKey:   # page reloaded after approval → same order, new download link, no new charge
            return {'order': _public(o), **await _grant(c, o.order_id), 'already_confirmed': True}
        raise HTTPException(409, {'code': 'DUPLICATED_ORDER', 'message': '이미 결제가 끝난 주문입니다.'})
    if o.status != 'READY':
        raise HTTPException(409, {'code': 'ORDER_NOT_READY', 'message': f'결제할 수 없는 주문 상태입니다: {o.status}'})

    if o.provider == 'demo':
        if not body.paymentKey.startswith('demo_') or toss.enabled():
            raise HTTPException(400, {'code': 'INVALID_PAYMENT_KEY', 'message': 'DEMO 결제 키가 아닙니다.'})
        res = {'status': 'DONE', 'totalAmount': o.amount, 'orderId': o.order_id, 'method': 'DEMO', 'approvedAt': datetime.now(timezone.utc).isoformat(), 'receipt': None}
    else:
        if body.paymentKey.startswith('demo_'):
            raise HTTPException(400, {'code': 'INVALID_PAYMENT_KEY', 'message': '운영 결제에서 DEMO 키는 쓸 수 없습니다.'})
        try:
            res = await toss.confirm(body.paymentKey, o.order_id, o.amount)
        except toss.TossError as e:
            if e.code == 'ALREADY_PROCESSED_PAYMENT':
                raise HTTPException(409, {'code': e.code, 'message': '이미 처리된 결제입니다. 결제 내역을 확인하세요.'})
            await c.execute(text("UPDATE report_orders SET status = 'FAILED', fail_code = :fc, fail_message = :fm, updated_at = now() WHERE order_id = :o"),
                            {'o': o.order_id, 'fc': e.code[:60], 'fm': e.message[:300]})
            return _fail(402, e.code, e.message)
        except Exception as e:  # network: the payment may or may not be approved — do NOT mark failed; buyer can retry confirm
            log.warning('toss confirm unreachable: %s', e)
            raise HTTPException(502, {'code': 'PG_UNREACHABLE', 'message': '결제사 서버에 연결하지 못했습니다. 잠시 후 이 페이지를 새로고침하세요(중복 결제되지 않습니다).'})
    # re-verify what the PG says, not what the browser said
    if res.get('status') != 'DONE' or int(res.get('totalAmount') or -1) != o.amount or res.get('orderId') != o.order_id:
        await c.execute(text("UPDATE report_orders SET status = 'FAILED', fail_code = 'VERIFY_FAILED', fail_message = :m, updated_at = now() WHERE order_id = :o"),
                        {'o': o.order_id, 'm': f"status={res.get('status')} total={res.get('totalAmount')}"})
        return _fail(402, 'VERIFY_FAILED', '결제사 승인 정보가 주문과 일치하지 않아 다운로드 권한을 발급하지 않았습니다.')
    try:
        approved = datetime.fromisoformat(str(res.get('approvedAt'))) if res.get('approvedAt') else datetime.now(timezone.utc)
    except ValueError:
        approved = datetime.now(timezone.utc)
    await c.execute(text("UPDATE report_orders SET status = 'DONE', payment_key = :k, method = :m, approved_at = :a, receipt_url = :r, updated_at = now() "
                         'WHERE order_id = :o'),
                    {'k': body.paymentKey, 'm': str(res.get('method') or '')[:40], 'a': approved, 'r': ((res.get('receipt') or {}) or {}).get('url'), 'o': o.order_id})
    o = (await c.execute(text('SELECT * FROM report_orders WHERE order_id = :o'), {'o': o.order_id})).first()
    return {'order': _public(o), **await _grant(c, o.order_id)}


class Fail(BaseModel):
    orderId: str = Field(min_length=6, max_length=64)
    code: str = Field('', max_length=80)
    message: str = Field('', max_length=300)


@router.post('/pay/fail')
async def fail_payment(body: Fail, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'confirm', 20)
    status = 'ABORTED' if body.code in ('PAY_PROCESS_CANCELED', 'USER_CANCEL') else 'FAILED'
    r = (await c.execute(text("UPDATE report_orders SET status = :s, fail_code = :c, fail_message = :m, updated_at = now() WHERE order_id = :o AND status = 'READY' RETURNING status"),
                         {'s': status, 'c': body.code[:60], 'm': body.message[:300], 'o': body.orderId})).first()
    return {'ok': True, 'status': r.status if r else None}


async def _order_with_token(c: AsyncConnection, order_id: str, token: str) -> Any:
    o = (await c.execute(text('SELECT * FROM report_orders WHERE order_id = :o'), {'o': order_id})).first()
    if not o or not o.download_token_hash or not secrets.compare_digest(o.download_token_hash, sha256(token)):
        raise HTTPException(403, '다운로드 권한이 없습니다.')
    return o


@router.get('/pay/orders/{order_id}')
async def order_status(order_id: str, token: str, request: Request, c: DB) -> dict[str, Any]:
    await _limit(request, 'confirm', 30)
    o = await _order_with_token(c, order_id, token)
    return {'order': _public(o), 'expires_at': o.download_expires_at.isoformat() if o.download_expires_at else None,
            'remaining': max(0, get_settings().report_download_max - o.downloads)}


class Download(BaseModel):
    token: str = Field(min_length=20, max_length=100)
    content: ReportContent


@router.post('/pay/orders/{order_id}/pdf')
async def download(order_id: str, body: Download, request: Request, c: DB) -> Response:
    await _limit(request, 'pdf', 10)
    st = get_settings()
    o = await _order_with_token(c, order_id, body.token)
    if o.status != 'DONE':
        raise HTTPException(402, f'결제가 완료되지 않았거나 취소된 주문입니다 ({o.status}).')
    if o.download_expires_at and o.download_expires_at < datetime.now(timezone.utc):
        raise HTTPException(410, '다운로드 기간이 지났습니다.')
    if o.downloads >= st.report_download_max:
        raise HTTPException(429, '다운로드 횟수를 모두 사용했습니다.')
    if content_hash(body.content) != o.content_sha256:
        raise HTTPException(409, '결제한 보고서 내용과 다릅니다. 결제 당시 화면에서 다시 내려받으세요.')
    label = {'demo': 'DEMO 결제(실제 결제 아님)', 'toss': '토스페이먼츠' + (' 테스트' if toss.environment() == 'test' else '')}[o.provider]
    pdf = render(body.content, order_id=o.order_id, amount=o.amount, approved_at=o.approved_at, provider_label=label)
    await c.execute(text('UPDATE report_orders SET downloads = downloads + 1, updated_at = now() WHERE order_id = :o'), {'o': o.order_id})
    name = f'NUKE-AEGIS-{o.kind}-{o.order_id}.pdf'
    return Response(pdf, media_type='application/pdf', headers={'Content-Disposition': f"attachment; filename=\"{name}\"; filename*=UTF-8''{quote(name)}",
                                                                'Cache-Control': 'no-store'})


__all__ = ['router', 'mask_email', 'decrypt_secret']
