"""Platform-internal 5-level analysis grade (1 정상 · 2 관심 · 3 주의 · 4 경계 · 5 심각).

This is NOT the government's official crisis-alert level. Every grade carries a human-readable basis
that names the source value it came from, so operators can check it.
"""
from __future__ import annotations

LEVELS = {1: ('정상', 'Normal'), 2: ('관심', 'Watch'), 3: ('주의', 'Caution'), 4: ('경계', 'Alert'), 5: ('심각', 'Severe')}
DISCLAIMER_KO = '플랫폼 내부 분석등급이며 정부 공식 위기경보 단계가 아닙니다.'
DISCLAIMER_EN = 'Platform-internal analysis grade, not an official government alert level.'

PAGER = {'green': 2, 'yellow': 3, 'orange': 4, 'red': 5}
GDACS = {'green': 2, 'orange': 4, 'red': 5}


def earthquake(mag: float | None, pager: str | None, tsunami: bool | None, source: str = 'USGS') -> tuple[int, str]:
    m = mag if mag is not None else 0.0
    lvl = 1 if m < 4.5 else 2 if m < 5.5 else 3 if m < 6.5 else 4 if m < 7.5 else 5
    why = [f'{source} M{m:.1f}']
    if pager and pager.lower() in PAGER:
        p = PAGER[pager.lower()]
        why.append(f'PAGER {pager.lower()}')
        lvl = max(lvl, p)
    if tsunami:
        why.append('tsunami flag')
        lvl = max(lvl, 4)
    return lvl, ' · '.join(why) + ' → 등급 ' + str(lvl)


def gdacs(alert: str | None, episode_alert: str | None, hazard: str) -> tuple[int, str]:
    a = (episode_alert or alert or 'green').lower()
    lvl = GDACS.get(a, 2)
    return lvl, f'GDACS {hazard} {a} alert → 등급 {lvl}'


def wildfire(frp: float | None, confidence: str | None) -> tuple[int, str]:
    f = frp or 0.0
    lvl = 3 if f >= 500 else 2 if f >= 100 else 1
    return lvl, f'FIRMS FRP {f:.0f} MW, confidence {confidence or "?"} → 등급 {lvl}'
