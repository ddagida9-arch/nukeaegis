"""Password hashing (PBKDF2-SHA256), JWT sessions, RBAC dependencies, API-key encryption."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import time
from typing import Annotated, Any

import jwt
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .config import get_settings
from .db import conn

ROLE_RANK = {'viewer': 1, 'operator': 2, 'admin': 3}
_ITER = 310_000


def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac('sha256', pw.encode(), salt, _ITER)
    return f'pbkdf2_sha256${_ITER}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}'


def verify_password(pw: str, stored: str) -> bool:
    try:
        algo, it, salt, dk = stored.split('$')
        if algo != 'pbkdf2_sha256':
            return False
        calc = hashlib.pbkdf2_hmac('sha256', pw.encode(), base64.b64decode(salt), int(it))
        return hmac.compare_digest(calc, base64.b64decode(dk))
    except ValueError:
        return False


def make_token(user_id: int, email: str, role: str, mfa: bool = False) -> str:
    s = get_settings()
    now = int(time.time())
    claims: dict[str, Any] = {'sub': str(user_id), 'email': email, 'role': role, 'iat': now, 'exp': now + s.jwt_ttl_minutes * 60}
    if mfa:
        claims['mfa'] = True   # signed in with password + authenticator code
    return jwt.encode(claims, s.secret_key, algorithm='HS256')


def _fernet() -> Fernet:
    key = hashlib.sha256(('kgdi-api-keys:' + get_settings().secret_key).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(v: str) -> str:
    return _fernet().encrypt(v.encode()).decode()


def decrypt_secret(v: str | None) -> str | None:
    if not v:
        return None
    try:
        return _fernet().decrypt(v.encode()).decode()
    except Exception:  # key rotated / corrupted
        return None


def mask(v: str | None) -> str | None:
    if not v:
        return None
    return v[:3] + '…' + v[-2:] if len(v) > 8 else '••••'


class User(dict):
    @property
    def id(self) -> int | None:
        return self.get('id')

    @property
    def role(self) -> str:
        return self.get('role', 'anonymous')


async def current_user(request: Request, c: Annotated[AsyncConnection, Depends(conn)]) -> User:
    auth = request.headers.get('authorization', '')
    if not auth.lower().startswith('bearer '):
        return User(role='anonymous')
    try:
        claims: dict[str, Any] = jwt.decode(auth[7:], get_settings().secret_key, algorithms=['HS256'])
    except jwt.PyJWTError:
        raise HTTPException(401, 'invalid or expired token')
    r = (await c.execute(text('SELECT u.id, u.email, u.is_active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = :id'), {'id': int(claims['sub'])})).first()
    if not r or not r.is_active:
        raise HTTPException(401, 'user disabled')
    return User(id=r.id, email=r.email, role=r.role)


def require(min_role: str):
    async def dep(user: Annotated[User, Depends(current_user)]) -> User:
        if min_role == 'viewer' and user.role == 'anonymous' and get_settings().public_read:
            return user
        if ROLE_RANK.get(user.role, 0) < ROLE_RANK[min_role]:
            raise HTTPException(401 if user.role == 'anonymous' else 403, f'{min_role} role required')
        return user

    return dep
