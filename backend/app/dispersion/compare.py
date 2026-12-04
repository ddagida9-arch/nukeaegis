"""Model vs observation comparison — only between the SAME physical quantity.

A dispersion run that delivers ambient dose-equivalent rate (Sv/h family) can be compared with station dose-rate
measurements. Air concentration (Bq/m³), deposition (Bq/m²) or dose (Sv) cannot: converting them needs nuclide-,
geometry- and pathway-specific models, which this platform does not run. Sample runs are only compared with
sample stations, real runs only with real stations.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..db import engine, rows
from ..radiation import qc, units
from ..radiation.store import system_alert
from .store import load_grid, sample_point

COMPARABLE = ('ambient_dose_equivalent_rate',)


class NotComparable(ValueError):
    pass


async def compare(c: AsyncConnection, run_id: int, at: datetime | None = None, level_m: float | None = None, window_min: int = 45) -> dict[str, Any]:
    run = rows(await c.execute(text('SELECT id, quantity, unit, is_sample, valid_from, valid_to, title FROM dispersion_runs WHERE id = :i'), {'i': run_id}))
    if not run:
        raise KeyError(run_id)
    r = run[0]
    if r['quantity'] not in COMPARABLE:
        raise NotComparable(f"이 모델 결과는 '{r['quantity']}'({r['unit']})입니다. 관측소 공간선량률(Sv/h)과는 다른 물리량이므로 직접 비교할 수 없습니다.")
    f_to_nsv = units.factor_to(r['unit'], 'nSv/h')
    frames = rows(await c.execute(text('SELECT idx, valid_start, valid_end, level_m, path FROM dispersion_frames WHERE run_id = :i AND kind = \'grid\' ORDER BY valid_start, level_m'),
                                  {'i': run_id}))
    if not frames:
        raise NotComparable('격자 결과가 없습니다.')
    lv = level_m if level_m is not None else min(f['level_m'] for f in frames)
    cand = [f for f in frames if f['level_m'] == lv]
    t = at or min(datetime.now(timezone.utc), r['valid_to'] or datetime.now(timezone.utc))
    fr = min(cand, key=lambda f: 0 if f['valid_start'] <= t <= f['valid_end'] else min(abs((f['valid_start'] - t).total_seconds()), abs((f['valid_end'] - t).total_seconds())))
    lo, hi = fr['valid_start'] - timedelta(minutes=window_min), fr['valid_end'] + timedelta(minutes=window_min)
    mid = fr['valid_start'] + (fr['valid_end'] - fr['valid_start']) / 2
    obs = rows(await c.execute(text("""
        SELECT DISTINCT ON (s.id) s.id AS station_pk, s.network, s.station_id, s.name, ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lon,
               m.observed_at, m.value_nsv_h, m.qc_status
        FROM rad_stations s JOIN rad_measurements m ON m.station_pk = s.id
        WHERE s.is_sample = :smp AND m.quantity = 'ambient_dose_equivalent_rate' AND m.value_nsv_h IS NOT NULL
          AND m.qc_status IN ('pass', 'suspect') AND m.observed_at BETWEEN :lo AND :hi
        ORDER BY s.id, abs(extract(epoch FROM m.observed_at - CAST(:mid AS timestamptz)))"""),
        {'smp': r['is_sample'], 'lo': lo, 'hi': hi, 'mid': mid}))
    g = load_grid(fr['path'])
    pairs = []
    for o in obs:
        mv = sample_point(g, o['lat'], o['lon'])
        if mv is None:
            continue
        m_nsv = mv * f_to_nsv
        pairs.append({**o, 'model_nsv_h': round(m_nsv, 3), 'obs_nsv_h': o['value_nsv_h'],
                      'ratio': round(m_nsv / o['value_nsv_h'], 3) if o['value_nsv_h'] > 0 else None,
                      'diff_nsv_h': round(m_nsv - o['value_nsv_h'], 3)})
    met = qc.compare_metrics([p['obs_nsv_h'] for p in pairs], [p['model_nsv_h'] for p in pairs])
    return {'run_id': run_id, 'is_sample': r['is_sample'], 'quantity': r['quantity'], 'unit_compared': 'nSv/h',
            'frame': {'idx': fr['idx'], 'valid_start': fr['valid_start'], 'valid_end': fr['valid_end'], 'level_m': lv},
            'window': {'from': lo, 'to': hi}, 'pairs': pairs, 'metrics': met,
            'notes': ['관측값은 해당 시각 전후의 품질검사 통과·주의 값만 사용합니다.',
                      '모델 값은 관측소 위치에서 격자를 쌍선형 보간한 값입니다. 관측소 주변 지형·차폐·검출기 특성은 반영되지 않습니다.',
                      'FB(분수 편향)·NMSE(정규화 평균제곱오차)·FAC2(2배 이내 비율)는 대기확산 모델 평가에 흔히 쓰는 통계입니다 (Chang & Hanna, 2004).']}


async def mismatch_scan(min_n: int = 5, fac2_floor: float = 0.5) -> dict[str, int]:
    """For approved dose-rate runs valid now: raise a SYSTEM alert when fewer than half the stations agree within ×2."""
    now = datetime.now(timezone.utc)
    opened = 0
    async with engine().begin() as c:
        runs = rows(await c.execute(text("""SELECT id, title, is_sample FROM dispersion_runs WHERE review_status = 'approved'
            AND quantity = 'ambient_dose_equivalent_rate' AND valid_from <= :n AND valid_to >= :n"""), {'n': now}))
        for r in runs:
            try:
                res = await compare(c, r['id'], now)
            except NotComparable:
                continue
            m = res['metrics']
            if m.get('n', 0) >= min_n and m.get('FAC2') is not None and m['FAC2'] < fac2_floor:
                slot = now.replace(minute=0, second=0, microsecond=0).isoformat()
                opened += await system_alert(
                    c, 'model_obs_mismatch', 'minor', f"모델-관측 차이 큼: {r['title']}",
                    f"관측소 {m['n']}곳 중 모델 값이 관측의 0.5~2배 안에 드는 비율이 {m['FAC2']:.0%}입니다 (FB={m['FB'] if m['FB'] is None else round(m['FB'], 2)}). "
                    '모델 입력(방출량·기상)이나 관측 품질을 점검하세요. 자동 점검 결과이며 공식 판단이 아닙니다.',
                    dedupe=f"mismatch:{r['id']}:{slot}", run_id=r['id'], is_sample=r['is_sample'], detail={k: v for k, v in m.items() if not (isinstance(v, float) and math.isnan(v))})
    return {'mismatch_alerts': opened}
