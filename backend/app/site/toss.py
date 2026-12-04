"""Toss Payments server calls (docs.tosspayments.com/reference):
  POST {base}/v1/payments/confirm            body {paymentKey, orderId, amount}
  POST {base}/v1/payments/{paymentKey}/cancel body {cancelReason[, cancelAmount]}
Authorization: Basic base64(SECRET_KEY + ':'). Idempotency-Key header so a retried request is processed once.
The secret key never leaves the server."""
from __future__ import annotations

import base64
from typing import Any

import httpx

from ..config import get_settings


class TossError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(f'{code}: {message}')
        self.status, self.code, self.message = status, code, message


def enabled() -> bool:
    st = get_settings()
    return bool(st.toss_client_key and st.toss_secret_key)


def environment() -> str:
    """demo (no keys) | test (test_ keys, Toss sandbox — no money moves) | live."""
    if not enabled():
        return 'demo'
    return 'test' if (get_settings().toss_secret_key or '').startswith('test_') else 'live'


def _auth() -> str:
    return 'Basic ' + base64.b64encode(((get_settings().toss_secret_key or '') + ':').encode()).decode()


async def _post(path: str, body: dict[str, Any], idem: str) -> dict[str, Any]:
    st = get_settings()
    async with httpx.AsyncClient(timeout=st.http_timeout_s) as cl:
        r = await cl.post(st.toss_api_base.rstrip('/') + path, json=body,
                          headers={'Authorization': _auth(), 'Content-Type': 'application/json', 'Idempotency-Key': idem[:300]})
    try:
        data = r.json()
    except ValueError:
        data = {}
    if r.status_code >= 400:
        raise TossError(r.status_code, str(data.get('code') or 'HTTP_' + str(r.status_code)), str(data.get('message') or r.text[:200]))
    return data


async def confirm(payment_key: str, order_id: str, amount: int) -> dict[str, Any]:
    return await _post('/v1/payments/confirm', {'paymentKey': payment_key, 'orderId': order_id, 'amount': amount}, f'confirm-{order_id}')


async def cancel(payment_key: str, reason: str, amount: int | None = None, idem: str = '') -> dict[str, Any]:
    body: dict[str, Any] = {'cancelReason': reason[:200]}
    if amount is not None:
        body['cancelAmount'] = amount
    return await _post(f'/v1/payments/{payment_key}/cancel', body, idem or f'cancel-{payment_key}')
