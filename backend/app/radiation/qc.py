"""Automatic quality checks for dose-rate measurements and dispersion grids.

These are PLATFORM checks, not official assessments. Thresholds are configurable and documented; a flagged
value is kept (never edited or deleted) with qc_status = suspect | fail and the list of flags.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Sequence

import numpy as np


@dataclass
class QcConfig:
    max_plausible_nsv_h: float = 1e7       # 10 mSv/h: above this a reading is treated as an instrument/transfer error to verify
    spike_robust_z: float = 6.0            # robust z-score vs recent history
    spike_min_delta_nsv_h: float = 30.0    # and at least this far above the median (avoids flagging tiny absolute changes)
    mad_floor_nsv_h: float = 2.0
    flatline_count: int = 12               # identical consecutive non-zero values
    future_tolerance_s: int = 600
    history_min: int = 12


@dataclass
class QcResult:
    status: str
    flags: list[str] = field(default_factory=list)
    robust_z: float | None = None
    baseline: float | None = None


def check(value_nsv_h: float | None, observed_at: datetime, history_nsv_h: Sequence[float], cfg: QcConfig = QcConfig(),
          now: datetime | None = None) -> QcResult:
    """history = previous values (oldest→newest) of the same station in nSv/h."""
    now = now or datetime.now(timezone.utc)
    if value_nsv_h is None or (isinstance(value_nsv_h, float) and math.isnan(value_nsv_h)):
        return QcResult('missing', ['missing'])
    flags: list[str] = []
    fail = False
    if value_nsv_h < 0:
        flags.append('negative')
        fail = True
    if value_nsv_h > cfg.max_plausible_nsv_h:
        flags.append('implausible_high')
        fail = True
    if observed_at > now + timedelta(seconds=cfg.future_tolerance_s):
        flags.append('future_timestamp')
        fail = True
    z = base = None
    hist = [h for h in history_nsv_h if h is not None and h >= 0]
    if len(hist) >= cfg.history_min:
        base = median(hist)
        mad = median([abs(h - base) for h in hist]) * 1.4826
        z = (value_nsv_h - base) / max(mad, cfg.mad_floor_nsv_h)
        if z > cfg.spike_robust_z and value_nsv_h - base > cfg.spike_min_delta_nsv_h:
            flags.append('spike')
        if len(hist) >= cfg.flatline_count - 1 and value_nsv_h != 0 and all(h == value_nsv_h for h in hist[-(cfg.flatline_count - 1):]):
            flags.append('flatline')
    status = 'fail' if fail else ('suspect' if flags else 'pass')
    return QcResult(status, flags, None if z is None else round(z, 2), base)


def grid_report(values: np.ndarray) -> dict:
    """Import-time checks of a model grid: NaN/inf, negatives, all-zero."""
    a = np.asarray(values, dtype=np.float64)
    finite = np.isfinite(a)
    rep = {'cells': int(a.size), 'nan_or_inf': int((~finite).sum()), 'negative': int((a[finite] < 0).sum()),
           'nonzero': int((a[finite] > 0).sum()), 'max': float(a[finite].max()) if finite.any() else None}
    rep['ok'] = rep['nan_or_inf'] == 0 and rep['negative'] == 0
    return rep


def compare_metrics(obs: Sequence[float], mod: Sequence[float]) -> dict:
    """Standard paired model-evaluation statistics (Chang & Hanna 2004): FB, NMSE, FAC2, plus bias and n.
    Only meaningful when model and observation are the SAME quantity and unit family."""
    o = np.asarray(obs, dtype=float)
    m = np.asarray(mod, dtype=float)
    ok = np.isfinite(o) & np.isfinite(m)
    o, m = o[ok], m[ok]
    n = int(o.size)
    if n == 0:
        return {'n': 0}
    mo, mm = o.mean(), m.mean()
    fb = float(2 * (mo - mm) / (mo + mm)) if (mo + mm) else None
    nmse = float(((o - m) ** 2).mean() / (mo * mm)) if mo * mm > 0 else None
    ratio = np.divide(m, o, out=np.full_like(m, np.nan), where=o > 0)
    fac2 = float(np.mean((ratio >= 0.5) & (ratio <= 2.0))) if n else None
    return {'n': n, 'mean_obs': float(mo), 'mean_model': float(mm), 'bias': float(mm - mo), 'FB': fb, 'NMSE': nmse, 'FAC2': fac2}
