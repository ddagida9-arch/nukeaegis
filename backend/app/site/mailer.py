"""Mail delivery: SMTP when SMTP_HOST is set, otherwise TEST MODE — the mail is written to mail_outbox (visible to
admins) and nothing leaves the server. Every mail is logged in mail_outbox either way (masked recipient)."""
from __future__ import annotations

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

import anyio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from .privacy import mask_email


def mode() -> str:
    return 'smtp' if get_settings().smtp_host else 'outbox'


def _send_smtp(to: str, subject: str, body: str, unsubscribe: str | None) -> None:
    st = get_settings()
    m = EmailMessage()
    m['From'] = formataddr((st.newsletter_from_name or 'NUKE AEGIS', st.newsletter_from_email)) if st.newsletter_from_email else st.mail_from
    m['To'] = to
    m['Subject'] = subject
    m['Message-ID'] = make_msgid()
    if unsubscribe:
        m['List-Unsubscribe'] = f'<{unsubscribe}>'
        m['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
    m.set_content(body)
    with smtplib.SMTP(st.smtp_host, st.smtp_port, timeout=20) as s:
        if st.smtp_starttls:
            s.starttls(context=ssl.create_default_context())
        if st.smtp_user:
            s.login(st.smtp_user, st.smtp_password or '')
        s.send_message(m)


async def send(c: AsyncConnection, *, to: str, subject: str, body: str, kind: str, campaign_id: int | None = None,
               unsubscribe: str | None = None) -> bool:
    md = mode()
    ok, err = True, None
    if md == 'smtp':
        try:
            await anyio.to_thread.run_sync(_send_smtp, to, subject, body, unsubscribe)
        except Exception as e:  # delivery failure is recorded, never raised to the visitor
            ok, err = False, f'{type(e).__name__}: {e}'[:300]
    await c.execute(text('INSERT INTO mail_outbox (kind, to_masked, subject, body, campaign_id, mode, ok, error) '
                         'VALUES (:k, :t, :s, :b, :cid, :m, :ok, :e)'),
                    {'k': kind, 't': mask_email(to), 's': subject, 'b': body if md == 'outbox' else None, 'cid': campaign_id,
                     'm': md, 'ok': ok, 'e': err})
    return ok
