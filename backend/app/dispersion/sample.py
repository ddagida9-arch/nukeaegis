"""SAMPLE-MODE dispersion files: analytic, clearly labelled stand-ins that go through the SAME import path as real
model output (NetCDF reader, HYSPLIT tdump reader). The numbers are an illustrative moving Gaussian blob, not the
output of any dispersion model, and every run created from them is marked is_sample and titled "샘플".
"""
from __future__ import annotations

import io
import tempfile
from datetime import datetime, timedelta, timezone

import numpy as np

SAMPLE_ORIGIN = (36.0, 125.3)  # open sea west of the peninsula — a fictional release point
SAMPLE_PROV = {
    'model_name': 'SAMPLE-PLUME', 'model_version': 'sample-1', 'organization': 'NUKE AEGIS 샘플 데이터 생성기 (실제 모델 아님)',
    'source_url': 'https://example.org/nuke-aegis/sample-mode', 'license': '샘플 — 시연·시험 전용',
    'assumptions': ['해석적 가우시안 덩어리를 일정한 속도로 이동시킨 시연용 장 — 어떤 방출원·기상도 반영하지 않음', '배경 100 nSv/h를 더한 값'],
    'limitations': ['실제 상황 판단·대피 결정에 사용 금지', '샘플 관측값과의 비교는 기능 시연용'],
    'uncertainty': {'description': '시연용 불확실성 장: 값의 30 % (임의 설정)', 'method': 'sample', 'range': '±30 %'},
    'validation': '없음 (샘플)',
}


def plume_netcdf(now: datetime, hours: int = 12) -> bytes:
    import xarray as xr
    t0 = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=3)
    lats = np.round(np.arange(39.0, 32.99, -0.05), 3)
    lons = np.round(np.arange(124.0, 131.01, 0.05), 3)
    LA, LO = np.meshgrid(lats, lons, indexing='ij')
    times = [t0 + timedelta(hours=h) for h in range(hours)]
    vals = np.zeros((hours, lats.size, lons.size), dtype=np.float32)
    for k in range(hours):
        clat, clon = SAMPLE_ORIGIN[0] + 0.05 * k, SAMPLE_ORIGIN[1] + 0.32 * k
        sx, sy = 0.25 + 0.06 * k, 0.15 + 0.03 * k
        blob = np.exp(-(((LO - clon) / sx) ** 2 + ((LA - clat) / sy) ** 2) / 2) * 400 / (1 + 0.35 * k)
        vals[k] = (100 + blob).astype(np.float32)
    ds = xr.Dataset(
        {'dose_rate': (('time', 'lat', 'lon'), vals, {'units': 'nSv/h', 'long_name': 'SAMPLE ambient dose equivalent rate (not a model result)'}),
         'dose_rate_spread': (('time', 'lat', 'lon'), (vals - 100) * 0.3, {'units': 'nSv/h', 'long_name': 'SAMPLE spread'})},
        coords={'time': ('time', np.array([np.datetime64(t.replace(tzinfo=None)) for t in times], dtype='datetime64[ns]')),
                'lat': ('lat', lats, {'standard_name': 'latitude', 'units': 'degrees_north'}),
                'lon': ('lon', lons, {'standard_name': 'longitude', 'units': 'degrees_east'})},
        attrs={'title': 'NUKE AEGIS SAMPLE MODE — synthetic field, not model output', 'Conventions': 'CF-1.8'})
    with tempfile.NamedTemporaryFile(suffix='.nc') as tf:
        ds.to_netcdf(tf.name, engine='netcdf4')
        return open(tf.name, 'rb').read()


def trajectory_tdump(now: datetime, hours: int = 12) -> str:
    """HYSPLIT endpoint-file layout (User's Guide S263) with synthetic positions."""
    t0 = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=3)
    lines = [f'{1:6d}{1:6d}', f'{"SAMPLE":>8}{t0.year % 100:6d}{t0.month:6d}{t0.day:6d}{t0.hour:6d}{0:6d}',
             f'{3:6d} FORWARD  OMEGA   ']
    heights = (100.0, 500.0, 1000.0)
    for h in heights:
        lines.append(f'{t0.year % 100:6d}{t0.month:6d}{t0.day:6d}{t0.hour:6d}{SAMPLE_ORIGIN[0]:9.3f}{SAMPLE_ORIGIN[1]:9.3f}{h:9.1f}')
    lines.append(f'{1:6d} PRESSURE')
    for k, h in enumerate(heights, start=1):
        for step in range(hours + 1):
            t = t0 + timedelta(hours=step)
            lat = SAMPLE_ORIGIN[0] + (0.05 + 0.02 * k) * step
            lon = SAMPLE_ORIGIN[1] + (0.30 + 0.05 * k) * step
            lines.append(f'{k:6d}{1:6d}{t.year % 100:6d}{t.month:6d}{t.day:6d}{t.hour:6d}{0:6d}{step:6d}{float(step):8.1f}'
                         f'{lat:9.3f}{lon:9.3f}{h + 30 * step:9.1f}{1000 - h / 10:9.1f}')
    return '\n'.join(lines) + '\n'
