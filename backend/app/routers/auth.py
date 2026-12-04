from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..audit import audit, client_ip
from ..db import conn
from ..security import User, current_user, decrypt_secret, encrypt_secret, make_token, verify_password
from ..site import totp

router = APIRouter(prefix='/api/auth', tags=['auth'])


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)
    otp: str | None = Field(None, max_length=10)   # 6-digit authenticator code, required once 2-step login is on


@router.post('/login')
async def login(body: Login, request: Request, c: Annotated[AsyncConnection, Depends(conn)]) -> dict[str, Any]:
    ip = client_ip(request) or 'unknown'
    ok, _ = await bus.allow('login:' + ip, 10)  # brute-force guard: 10 attempts / minute / IP
    if not ok:
        raise HTTPException(429, 'too many login attempts')
    r = (await c.execute(text('SELECT u.id, u.email, u.password_hash, u.is_active, u.totp_enabled, u.totp_secret_enc, r.name AS role '
                              'FROM users u JOIN roles r ON r.id = u.role_id WHERE lower(u.email) = lower(:e)'),
                         {'e': body.email})).first()
    if not r or not r.is_active or not verify_password(body.password, r.password_hash):
        await audit(c, 'login_failed', actor=body.email, request=request)
        raise HTTPException(401, 'invalid credentials')
    mfa = False
    if r.totp_enabled:
        if not body.otp:
            raise HTTPException(401, 'otp required')   # client then asks for the authenticator code
        secret = decrypt_secret(r.totp_secret_enc)
        if not secret or not await totp.check_once(r.id, secret, body.otp):
            await audit(c, 'login_failed_otp', actor=body.email, request=request)
            raise HTTPException(401, 'invalid otp')
        mfa = True
    await c.execute(text('UPDATE users SET last_login_at = now() WHERE id = :id'), {'id': r.id})
    await audit(c, 'login', user=User(id=r.id, email=r.email, role=r.role), detail={'mfa': mfa}, request=request)
    return {'token': make_token(r.id, r.email, r.role, mfa=mfa), 'user': {'id': r.id, 'email': r.email, 'role': r.role, 'mfa': mfa}}


@router.get('/me')
async def me(user: Annotated[User, Depends(current_user)], c: Annotated[AsyncConnection, Depends(conn)]) -> dict[str, Any]:
    out = dict(user)
    if user.id:
        out['totp_enabled'] = bool((await c.execute(text('SELECT totp_enabled FROM users WHERE id = :id'), {'id': user.id})).scalar())
    return out


def _signed_in(user: User) -> User:
    if not user.id:
        raise HTTPException(401, 'sign in first')
    return user


@router.post('/totp/setup')
async def totp_setup(user: Annotated[User, Depends(current_user)], c: Annotated[AsyncConnection, Depends(conn)]) -> dict[str, Any]:
    """Create a new secret (not active until confirmed with a code). Show it as a QR code / text in the authenticator."""
    _signed_in(user)
    cur = (await c.execute(text('SELECT totp_enabled FROM users WHERE id = :id'), {'id': user.id})).scalar()
    if cur:
        raise HTTPException(409, '2단계 인증이 이미 켜져 있습니다. 바꾸려면 먼저 끄세요.')
    secret = totp.new_secret()
    await c.execute(text('UPDATE users SET totp_secret_enc = :s WHERE id = :id'), {'s': encrypt_secret(secret), 'id': user.id})
    return {'secret': secret, 'otpauth_uri': totp.uri(secret, user.get('email') or str(user.id))}


class Otp(BaseModel):
    otp: str = Field(min_length=6, max_length=10)


@router.post('/totp/enable')
async def totp_enable(body: Otp, request: Request, user: Annotated[User, Depends(current_user)], c: Annotated[AsyncConnection, Depends(conn)]) -> dict[str, Any]:
    _signed_in(user)
    enc = (await c.execute(text('SELECT totp_secret_enc FROM users WHERE id = :id'), {'id': user.id})).scalar()
    secret = decrypt_secret(enc)
    if not secret or not await totp.check_once(user.id, secret, body.otp):
        raise HTTPException(400, '코드가 맞지 않습니다. 휴대폰 시간이 맞는지 확인하세요.')
    await c.execute(text('UPDATE users SET totp_enabled = TRUE WHERE id = :id'), {'id': user.id})
    await audit(c, 'totp_enabled', user=user, request=request)
    return {'ok': True, 'token': make_token(user.id, user.get('email'), user.role, mfa=True)}


@router.post('/totp/disable')
async def totp_disable(body: Otp, request: Request, user: Annotated[User, Depends(current_user)], c: Annotated[AsyncConnection, Depends(conn)]) -> dict[str, Any]:
    _signed_in(user)
    enc = (await c.execute(text('SELECT totp_secret_enc FROM users WHERE id = :id AND totp_enabled'), {'id': user.id})).scalar()
    secret = decrypt_secret(enc)
    if not secret or not await totp.check_once(user.id, secret, body.otp):
        raise HTTPException(400, '코드가 맞지 않습니다.')
    await c.execute(text('UPDATE users SET totp_enabled = FALSE, totp_secret_enc = NULL WHERE id = :id'), {'id': user.id})
    await audit(c, 'totp_disabled', user=user, request=request)
    return {'ok': True}
