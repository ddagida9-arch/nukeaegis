"""Claude API situation report — structured JSON via a forced tool call, every claim tied to event ids."""
from __future__ import annotations

import json
from typing import Any

import httpx

from ..config import get_settings
from ..cost import ZERO_COST_MSG, external_ai_allowed

API = 'https://api.anthropic.com/v1/messages'

SYSTEM = """당신은 국가 재난안전 상황실의 분석 보조자입니다. 아래 규칙을 반드시 지키십시오.
1. 제공된 이벤트 목록과 통계만 근거로 사용합니다. 목록에 없는 사실을 추가하지 않습니다.
2. 모든 핵심 문장에는 근거가 되는 event_ids를 붙입니다. 근거가 없으면 그 문장을 쓰지 않습니다.
3. 공격 시점·목표·군사작전의 예측, 표적 선정, 군사자산 추적은 하지 않습니다.
4. 실측값·추정값·시뮬레이션값, 검증됨·검증 중을 구분해 표현합니다.
5. 등급(1 정상, 2 관심, 3 주의, 4 경계, 5 심각)은 플랫폼 내부 분석등급이며 정부 공식 경보가 아님을 전제로 씁니다.
6. 국민 보호와 재난 대응 관점에서 간결하게 씁니다. 한국어 요약과 영어 요약을 모두 작성합니다."""

TOOL = {
    'name': 'situation_report',
    'description': '상황실 AI 상황보고서를 구조화된 형식으로 제출합니다.',
    'input_schema': {
        'type': 'object',
        'properties': {
            'overall_level': {'type': 'integer', 'minimum': 1, 'maximum': 5},
            'overall_basis': {'type': 'string'},
            'summary_ko': {'type': 'string'},
            'summary_en': {'type': 'string'},
            'key_points': {'type': 'array', 'items': {'type': 'object', 'properties': {
                'text_ko': {'type': 'string'}, 'text_en': {'type': 'string'},
                'level': {'type': 'integer', 'minimum': 1, 'maximum': 5},
                'event_ids': {'type': 'array', 'items': {'type': 'integer'}, 'minItems': 1}},
                'required': ['text_ko', 'level', 'event_ids']}},
            'korea_focus_ko': {'type': 'string', 'description': '대한민국 국민 보호 관점 요약 (관련 이벤트가 없으면 그렇다고 명시)'},
            'anomalies': {'type': 'array', 'items': {'type': 'object', 'properties': {
                'text_ko': {'type': 'string'}, 'event_ids': {'type': 'array', 'items': {'type': 'integer'}}}, 'required': ['text_ko']}},
            'caveats': {'type': 'array', 'items': {'type': 'string'}},
        },
        'required': ['overall_level', 'overall_basis', 'summary_ko', 'summary_en', 'key_points', 'korea_focus_ko', 'caveats'],
    },
}


class AIUnavailable(Exception):
    pass


async def situation_report(events: list[dict[str, Any]], stats: dict[str, Any]) -> tuple[dict[str, Any], dict[str, int], str]:
    s = get_settings()
    if not external_ai_allowed():
        # ZERO COST MODE: no paid AI call. The UI says "AI 분석 없음" and never labels rule-based output as AI.
        raise AIUnavailable(ZERO_COST_MSG if s.anthropic_api_key else 'ANTHROPIC_API_KEY is not configured')
    payload = {
        'model': s.anthropic_model,
        'max_tokens': 2500,
        'system': SYSTEM,
        'tools': [TOOL],
        'tool_choice': {'type': 'tool', 'name': 'situation_report'},
        'messages': [{'role': 'user', 'content': json.dumps({'events': events, 'statistics': stats}, ensure_ascii=False, default=str)}],
    }
    async with httpx.AsyncClient(timeout=90) as cl:
        r = await cl.post(API, json=payload, headers={'x-api-key': s.anthropic_api_key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'})
    if r.status_code >= 400:
        raise AIUnavailable(f'Claude API HTTP {r.status_code}: {r.text[:300]}')
    body = r.json()
    block = next((b for b in body.get('content', []) if b.get('type') == 'tool_use'), None)
    if not block:
        raise AIUnavailable('no structured output returned')
    usage = body.get('usage') or {}
    return validate(block['input'], {e['id'] for e in events}), {'in': usage.get('input_tokens', 0), 'out': usage.get('output_tokens', 0)}, body.get('model', s.anthropic_model)


def validate(out: dict[str, Any], known_ids: set[int]) -> dict[str, Any]:
    """Drop citations to unknown events and any key point left without evidence."""
    def clean(ids: Any) -> list[int]:
        return [i for i in (ids or []) if isinstance(i, int) and i in known_ids]

    kps = []
    for k in out.get('key_points') or []:
        ids = clean(k.get('event_ids'))
        if ids:
            kps.append({**k, 'event_ids': ids, 'level': max(1, min(5, int(k.get('level', 1))))})
    out['key_points'] = kps
    out['anomalies'] = [{**a, 'event_ids': clean(a.get('event_ids'))} for a in out.get('anomalies') or []]
    out['overall_level'] = max(1, min(5, int(out.get('overall_level', 1))))
    out.setdefault('caveats', [])
    out['caveats'].append('AI 분석은 정부의 공식 재난경보·발표를 대체하지 않으며, 등급은 플랫폼 내부 분석등급입니다.')
    return out
