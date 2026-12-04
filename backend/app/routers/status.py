"""Connection status for the integrated operations screen and the admin page.

  GET /api/status                    module → data sources with a classified connection state (public read)
  GET /api/admin/status/history      per-source run history and success rate (admin)

States (never guessed — derived from data_sources and the stored data):
  connected      last run ok and within 3 × interval
  stale          last success older than 3 × interval
  error          last run failed
  not_configured API key required but not set
  pending        official API not verified / not implemented (미구현)
  manual         filled by operator upload, not collected automatically
  disabled       turned off by an administrator
  no_data        enabled but nothing collected yet
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import bus
from ..config import get_settings
from ..db import conn, rows
from ..pipeline.runner import api_key_for
from ..security import User, require

router = APIRouter(prefix='/api', tags=['status'])
Viewer = Annotated[User, Depends(require('viewer'))]
Admin = Annotated[User, Depends(require('admin'))]
DB = Annotated[AsyncConnection, Depends(conn)]

STATE_KO = {'connected': '연결됨', 'stale': '갱신 지연', 'error': '오류', 'not_configured': 'API 키 미설정', 'pending': '미구현 (공식 명세 미확인)',
            'manual': '수동 등록', 'disabled': '비활성', 'no_data': '수집 전 (자료 없음)'}
MODULES: list[tuple[str, str]] = [('situation', '재난 상황'), ('weather', '기상·바람'), ('scenario', '재난 시나리오'), ('radiation', '방사선·대기확산'),
                                  ('evacuation', '대피 경로'), ('shelters', '대피시설')]


def module_of(key: str, category: str) -> str:
    if category == 'shelter':
        return 'shelters'
    if category == 'radiation' or key.startswith(('rad_', 'korad')):
        return 'radiation'
    if category == 'weather' or key.startswith(('kma_', 'open_meteo', 'ecmwf')):
        return 'weather'
    return 'situation'


def classify(s: Any, now: datetime, has_key: bool) -> str:
    cfg = s.config or {}
    if cfg.get('kind') == 'pending' or cfg.get('pending'):
        return 'pending'
    if not s.enabled:
        if cfg.get('manual'):
            return 'manual' if s.last_success_at else 'no_data'
        return 'disabled'
    if s.requires_key and not has_key:
        return 'not_configured'
    if s.last_status == 'error':
        return 'error'
    if not s.last_success_at:
        return 'no_data'
    if now - s.last_success_at > timedelta(seconds=3 * max(60, s.interval_s)):
        return 'stale'
    return 'connected'


def roll_up(states: list[str]) -> str:
    """Module summary: connected if any live source works; otherwise the most informative failure."""
    for st in ('connected', 'stale', 'error', 'manual', 'not_configured', 'no_data', 'pending', 'disabled'):
        if st in states:
            return st
    return 'no_data'


async def worker_alive() -> dict[str, Any]:
    try:
        hb = await bus.r().get('worker:heartbeat')
    except Exception as e:  # noqa: BLE001
        return {'alive': False, 'error': str(e)[:120]}
    if not hb:
        return {'alive': False, 'last_heartbeat': None}
    t = datetime.fromisoformat(hb.decode() if isinstance(hb, bytes) else hb)
    return {'alive': datetime.now(timezone.utc) - t < timedelta(seconds=120), 'last_heartbeat': t}


@router.get('/status')
async def status(_: Viewer, c: DB) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    srcs = (await c.execute(text('SELECT * FROM data_sources ORDER BY category, key'))).all()
    items = []
    for s in srcs:
        if s.key == 'shelter_admin':
            continue
        has_key = bool(api_key_for(s)) or (s.key.startswith('kma_') and bool(get_settings().data_go_kr_key))
        st = classify(s, now, has_key)
        items.append({'key': s.key, 'name': s.name, 'provider': s.provider, 'module': module_of(s.key, s.category), 'state': st, 'state_ko': STATE_KO[st],
                      'license': s.license, 'last_run_at': s.last_run_at, 'last_success_at': s.last_success_at, 'last_error': s.last_error,
                      'last_count': s.last_count, 'latency_ms': s.last_latency_ms, 'interval_s': s.interval_s, 'requires_key': s.requires_key,
                      'key_configured': has_key if s.requires_key else None})
    # data that is not a scheduled source: reviewed model outputs, dispersion runs, road network, closures
    extra = (await c.execute(text("""SELECT
        (SELECT count(*) FROM model_outputs WHERE review_status = 'approved') AS model_ok,
        (SELECT max(reviewed_at) FROM model_outputs WHERE review_status = 'approved') AS model_at,
        (SELECT count(*) FROM dispersion_runs WHERE review_status = 'approved' AND NOT is_sample) AS disp_ok,
        (SELECT max(created_at) FROM dispersion_runs WHERE review_status = 'approved' AND NOT is_sample) AS disp_at,
        (SELECT count(*) FROM road_imports WHERE active AND NOT is_sample) AS roads,
        (SELECT max(imported_at) FROM road_imports WHERE active AND NOT is_sample) AS roads_at,
        (SELECT count(*) FROM road_imports WHERE active AND is_sample) AS roads_sample,
        (SELECT count(*) FROM evac_closures WHERE valid_to IS NULL OR valid_to > now()) AS closures,
        (SELECT max(updated_at) FROM evac_closures) AS closures_at""")) ).first()

    def local(key: str, name: str, n: int, at: Any, module: str, note: str, sample: int = 0) -> dict[str, Any]:
        st = 'manual' if n else 'no_data'
        return {'key': key, 'name': name, 'provider': '운영자 등록', 'module': module, 'state': st, 'state_ko': STATE_KO[st] + (f' · 샘플 {sample}건' if sample else ''),
                'license': None, 'last_run_at': at, 'last_success_at': at, 'last_error': None, 'last_count': n, 'latency_ms': None,
                'interval_s': None, 'requires_key': False, 'key_configured': None, 'note': note}
    items += [
        local('model_outputs', '검토·승인된 모델 결과 레이어', extra.model_ok, extra.model_at, 'scenario', '승인된 모델 결과만 지도에 표시됩니다. 시각화 효과는 계산 결과가 아닙니다.'),
        local('dispersion_runs', '승인된 대기확산 모델 결과', extra.disp_ok, extra.disp_at, 'radiation', '모델 결과(예측)이며 관측값이 아닙니다.'),
        local('road_network', 'OSM 도로망 (pgRouting)', extra.roads, extra.roads_at, 'evacuation', '도로망이 없으면 경로를 안내하지 않습니다.', extra.roads_sample),
        local('road_closures', '도로 통제 정보 (운영자 등록)', extra.closures, extra.closures_at, 'evacuation', '공식 통제정보가 없는 구간을 안전으로 간주하지 않습니다.'),
    ]
    modules = []
    for key, name in MODULES:
        mine = [i for i in items if i['module'] == key]
        st = roll_up([i['state'] for i in mine])
        succ = [i['last_success_at'] for i in mine if i['last_success_at']]
        modules.append({'key': key, 'name': name, 'state': st, 'state_ko': STATE_KO[st], 'sources': len(mine),
                        'connected': sum(1 for i in mine if i['state'] == 'connected'), 'last_success_at': max(succ) if succ else None})
    infra = {'api': True, 'db': True, 'worker': await worker_alive()}
    try:
        infra['redis'] = bool(await bus.r().ping())
    except Exception:  # noqa: BLE001
        infra['redis'] = False
    return {'generated_at': now, 'mode': 'full', 'infra': infra, 'modules': modules, 'sources': items, 'states_ko': STATE_KO}


@router.get('/admin/status/history')
async def history(_: Admin, c: DB, key: str | None = Query(None, max_length=60), hours: int = Query(72, ge=1, le=24 * 90)) -> dict[str, Any]:
    p = {'h': hours, 'k': key}
    summary = rows(await c.execute(text("""SELECT source_key, count(*) AS runs,
          count(*) FILTER (WHERE status = 'ok') AS ok, count(*) FILTER (WHERE status = 'error') AS errors,
          round(avg(latency_ms) FILTER (WHERE status = 'ok')) AS avg_latency_ms, max(at) AS last_at
        FROM source_runs WHERE at > now() - make_interval(hours => :h) AND (CAST(:k AS text) IS NULL OR source_key = :k)
        GROUP BY source_key ORDER BY source_key"""), p))
    for s in summary:
        s['success_rate'] = round(s['ok'] / s['runs'], 3) if s['runs'] else None
    recent = rows(await c.execute(text("""SELECT source_key, at, status, count, latency_ms, error FROM source_runs
        WHERE at > now() - make_interval(hours => :h) AND (CAST(:k AS text) IS NULL OR source_key = :k) ORDER BY at DESC LIMIT 300"""), p))
    return {'hours': hours, 'summary': summary, 'recent': recent}
