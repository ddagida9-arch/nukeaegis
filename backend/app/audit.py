"""Audit log writer — every write/admin action and every login attempt."""
from __future__ import annotations

import json
from typing import Any

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .security import User


def client_ip(request: Request | None) -> str | None:
    if request is None:
        return None
    fwd = request.headers.get('x-forwarded-for')
    if fwd:
        return fwd.split(',')[0].strip()
    return request.client.host if request.client else None


async def audit(c: AsyncConnection, action: str, *, user: User | None = None, actor: str | None = None, target: str | None = None,
                detail: dict[str, Any] | None = None, request: Request | None = None) -> None:
    await c.execute(
        text('INSERT INTO audit_logs (user_id, actor, action, target, detail, ip, user_agent) '
             'VALUES (:uid, :actor, :action, :target, CAST(:detail AS jsonb), :ip, :ua)'),
        {
            'uid': user.id if user else None,
            'actor': actor or (user.get('email') if user else None),
            'action': action,
            'target': target,
            'detail': json.dumps(detail or {}, ensure_ascii=False, default=str),
            'ip': client_ip(request),
            'ua': request.headers.get('user-agent', '')[:300] if request else None,
        },
    )
