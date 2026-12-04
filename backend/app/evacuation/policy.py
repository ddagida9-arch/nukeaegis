"""Protective-action policy: decide whether moving outside may be recommended at all.

Official instructions always come first. For nuclear / radiological / chemical incidents the default is to
SHELTER IN PLACE ("Get inside, stay inside, stay tuned" — FEMA 2022 p.43, Ready.gov); no route is produced unless
the user confirms an official evacuation order. An open official radiation alert at the location (rad_alerts,
origin = official) has the same effect.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

Incident = Literal['nuclear', 'radiological', 'chemical', 'flood', 'tsunami', 'earthquake', 'fire', 'landslide', 'general']
Instruction = Literal['shelter_in_place', 'evacuate', 'unknown']
SHELTER_FIRST = ('nuclear', 'radiological', 'chemical')
SEED = Path(__file__).resolve().parents[2] / 'seed'


@lru_cache
def _ref() -> dict[str, Any]:
    return json.loads((SEED / 'scenario_reference.json').read_text(encoding='utf-8'))


def indoor_guidance() -> dict[str, Any]:
    ref = _ref()
    acts = [a for a in ref['actions'] if a['phase'] in ('after_blast', 'fallout', 'shelter', 'decon')]
    return {'title_ko': '안전한 실내 대피', 'actions': acts,
            'sources': {k: v for k, v in ref['sources'].items() if any(k in a['refs'] for a in acts)}}


async def official_alerts_at(c: AsyncConnection, lat: float, lon: float) -> list[dict[str, Any]]:
    rs = await c.execute(text("""
        SELECT id, title, issuer, instruction, source_url, issued_at, expires_at, severity FROM rad_alerts
        WHERE origin = 'official' AND resolved_at IS NULL AND (expires_at IS NULL OR expires_at > now())
          AND (geom IS NULL OR ST_Intersects(geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)))
        ORDER BY issued_at DESC LIMIT 10"""), {'lat': lat, 'lon': lon})
    return [dict(r._mapping) for r in rs]


async def decide(c: AsyncConnection, lat: float, lon: float, incident: Incident, instruction: Instruction) -> dict[str, Any]:
    alerts = await official_alerts_at(c, lat, lon)
    reasons: list[str] = []
    if instruction == 'shelter_in_place':
        reasons.append('공식 지시가 실내 대피입니다.')
    if incident in SHELTER_FIRST and instruction != 'evacuate':
        reasons.append('핵·방사선·화학 사고에서는 공식 대피 지시가 없으면 가장 가까운 튼튼한 건물 안에 머무는 것이 기본 행동요령입니다 '
                       '(들어가기·머물기·청취하기). 바깥 이동은 노출을 늘릴 수 있습니다.')
    if alerts and instruction != 'evacuate':
        reasons.append(f'이 위치에 공식 방사선 경보 {len(alerts)}건이 발효 중입니다. 발령기관의 지시를 따르십시오.')
    if reasons:
        return {'mode': 'shelter_in_place', 'routes_allowed': False, 'reasons': reasons, 'official_alerts': alerts, 'guidance': indoor_guidance(),
                'note_ko': '지금은 이동 경로를 안내하지 않습니다. 공식 대피 지시(재난문자·방송)를 받은 경우에만 "공식 대피 지시를 받았습니다"를 선택하세요.'}
    warn = []
    if incident in SHELTER_FIRST:
        warn.append('공식 대피 지시에 따른 이동입니다. 지시된 방향·경로·대피소가 있으면 이 추천보다 우선합니다.')
    return {'mode': 'evacuate', 'routes_allowed': True, 'reasons': [], 'warnings': warn, 'official_alerts': alerts}
