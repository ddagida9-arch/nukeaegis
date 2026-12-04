"""TOTP (RFC 6238, SHA-1, 6 digits, 30 s) for the admin 2-step login — compatible with Google Authenticator,
Microsoft Authenticator, 1Password etc. Codes from the previous / next window are accepted for clock drift, and a
code can be used only once (Redis)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from .. import bus


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip('=')


def code_at(secret: str, t: float | None = None, step: int = 30) -> str:
    key = base64.b32decode(secret + '=' * (-len(secret) % 8))
    counter = int((time.time() if t is None else t) // step)
    h = hmac.new(key, struct.pack('>Q', counter), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    return f'{(struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}'


def check(secret: str, code: str, t: float | None = None) -> bool:
    code = (code or '').strip().replace(' ', '')
    if len(code) != 6 or not code.isdigit():
        return False
    now = time.time() if t is None else t
    return any(hmac.compare_digest(code_at(secret, now + d * 30), code) for d in (-1, 0, 1))


async def check_once(uid: int, secret: str, code: str) -> bool:
    if not check(secret, code):
        return False
    return bool(await bus.r().set(f'kgdi:totp-used:{uid}:{code.strip()}', '1', nx=True, ex=120))


def uri(secret: str, account: str, issuer: str = 'NUKE AEGIS') -> str:
    return f'otpauth://totp/{quote(issuer)}:{quote(account)}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30'
