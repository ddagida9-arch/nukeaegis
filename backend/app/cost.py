"""ZERO COST MODE — one place that decides whether anything that can cost money may run (NUKE AEGIS 2.0).

Environment (see ../.env.example):
  ZERO_COST_MODE=true          master switch. While true every paid feature below is off, whatever its own flag says.
  ENABLE_PAID_API=false        paid upstream APIs (Open-Meteo commercial key, Claude API, ...)
  ENABLE_EXTERNAL_AI=false     AI situation reports (Claude API). Needs ENABLE_PAID_API too.
  ENABLE_SERVER_REPORT=false   paid report sales (Toss Payments + server-made PDF for buyers). The /monitor scenario
                               reports made by staff on this server are not affected (no external cost).
  ENABLE_USAGE_MONITORING=true resource figures on the admin screen (read from this machine only).

To turn a paid feature on, an operator must set ZERO_COST_MODE=false AND the feature flag(s) AND the provider key,
then restart. The admin screen shows the expected billing warning. Budget alerts of a cloud provider do not stop
billing by themselves — nothing here relies on them.
"""
from __future__ import annotations

import os
import shutil
from typing import Any

from .config import get_settings

ZERO_COST_MSG = 'ZERO COST MODE: 유료 기능이 꺼져 있습니다 (관리자가 ZERO_COST_MODE=false와 기능 플래그를 함께 설정해야 켜집니다).'


def paid_api_allowed() -> bool:
    s = get_settings()
    return (not s.zero_cost_mode) and s.enable_paid_api


def external_ai_allowed() -> bool:
    s = get_settings()
    return paid_api_allowed() and s.enable_external_ai and bool(s.anthropic_api_key)


def report_sales_allowed() -> bool:
    s = get_settings()
    return (not s.zero_cost_mode) and s.enable_server_report


def gate_key(attr: str, value: str | None) -> str | None:
    """Provider keys that switch an upstream to a *paid* plan are ignored while paid APIs are off.
    Free keys (KMA, 공공데이터포털, safetydata, NASA FIRMS) are not affected."""
    if attr in PAID_KEYS and not paid_api_allowed():
        return None
    return value


PAID_KEYS = {'open_meteo_api_key', 'anthropic_api_key'}


def _mem() -> dict[str, Any]:
    try:
        info: dict[str, int] = {}
        with open('/proc/meminfo', encoding='ascii') as f:
            for line in f:
                k, v = line.split(':', 1)
                info[k] = int(v.strip().split()[0]) * 1024
        return {'total_bytes': info.get('MemTotal'), 'available_bytes': info.get('MemAvailable')}
    except Exception:
        return {'total_bytes': None, 'available_bytes': None}


def resources(paths: list[str]) -> dict[str, Any]:
    """Figures this process can actually read. Anything it cannot read is None (the admin screen shows 조회 불가)."""
    try:
        load = os.getloadavg()
    except (OSError, AttributeError):
        load = None
    disks = []
    for p in paths:
        try:
            u = shutil.disk_usage(p)
            disks.append({'path': p, 'total_bytes': u.total, 'used_bytes': u.used, 'free_bytes': u.free})
        except OSError:
            disks.append({'path': p, 'total_bytes': None, 'used_bytes': None, 'free_bytes': None})
    return {'cpu_count': os.cpu_count(), 'load_avg': list(load) if load else None, 'memory': _mem(), 'disks': disks}


def status() -> dict[str, Any]:
    s = get_settings()
    return {
        'zero_cost_mode': s.zero_cost_mode,
        'flags': {'enable_paid_api': s.enable_paid_api, 'enable_external_ai': s.enable_external_ai,
                  'enable_server_report': s.enable_server_report, 'enable_usage_monitoring': s.enable_usage_monitoring},
        'effective': {'paid_api': paid_api_allowed(), 'external_ai': external_ai_allowed(), 'report_sales': report_sales_allowed()},
        'paid_keys_present': {k: bool(getattr(s, k, None)) for k in sorted(PAID_KEYS)},
        # warnings an operator must read before turning something on (shown on the admin screen)
        'warnings': [w for w, on in [
            ('Claude API는 사용한 토큰만큼 과금됩니다. 무료 한도가 없습니다.', bool(s.anthropic_api_key) and not s.zero_cost_mode),
            ('Open-Meteo 상업용 키는 월 요금제입니다.', bool(s.open_meteo_api_key) and not s.zero_cost_mode),
            ('토스페이먼츠 실결제(live 키)는 가맹점 수수료가 발생합니다.', (s.toss_secret_key or '').startswith('live_') and not s.zero_cost_mode),
        ] if on],
        # this server cannot see Cloudflare or Oracle billing: never invent figures
        'cloud_usage': {'cloudflare': None, 'oracle_billing': None,
                        'note': 'Cloudflare·Oracle 사용량과 요금은 각 콘솔에서만 확인됩니다 (조회 불가). 예산 알림은 과금을 자동으로 막지 않습니다.'},
        'monthly_cost_estimate_krw': 0 if not (paid_api_allowed() or report_sales_allowed()) else None,
    }
