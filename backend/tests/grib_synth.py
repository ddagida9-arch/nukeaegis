"""Build small synthetic GRIB2 files (0.25° global) with ecCodes, shaped like ECMWF open-data messages,
so the xarray/cfgrib processing path can be tested without network access. Values are analytic test
patterns (not weather data)."""
from __future__ import annotations

import numpy as np
import eccodes

NI, NJ = 1440, 721
LAT = np.linspace(90, -90, NJ)
LON = np.arange(NI) * 0.25
LA, LO = np.meshgrid(LAT, LON, indexing='ij')


def _msg(values: np.ndarray, short: str, *, level_type: str, level: int, step: int, date: int, time: int) -> bytes:
    h = eccodes.codes_grib_new_from_samples('regular_ll_sfc_grib2' if level_type != 'isobaricInhPa' else 'regular_ll_pl_grib2')
    try:
        for k, v in (('Ni', NI), ('Nj', NJ), ('latitudeOfFirstGridPointInDegrees', 90.0), ('longitudeOfFirstGridPointInDegrees', 0.0),
                     ('latitudeOfLastGridPointInDegrees', -90.0), ('longitudeOfLastGridPointInDegrees', 359.75),
                     ('iDirectionIncrementInDegrees', 0.25), ('jDirectionIncrementInDegrees', 0.25)):
            eccodes.codes_set(h, k, v)
        eccodes.codes_set(h, 'dataDate', date)
        eccodes.codes_set(h, 'dataTime', time)
        eccodes.codes_set(h, 'centre', 'ecmf')
        eccodes.codes_set(h, 'typeOfLevel', level_type)
        eccodes.codes_set(h, 'level', level)
        eccodes.codes_set(h, 'shortName', short)
        if short in ('tp', '10fg'):
            eccodes.codes_set(h, 'stepRange', f'0-{step}' if short == 'tp' else f'{max(0, step - 3)}-{step}')
        else:
            eccodes.codes_set(h, 'step', step)
        eccodes.codes_set(h, 'packingType', 'grid_simple')
        eccodes.codes_set(h, 'bitsPerValue', 16)
        eccodes.codes_set_values(h, values.astype(np.float64).ravel())
        return eccodes.codes_get_message(h)
    finally:
        eccodes.codes_release(h)


def fields(step: int):
    """Westerly jet in mid-latitudes, easterly trades; temperature and pressure patterns."""
    u10 = 10 * np.cos(np.radians(LA * 3)) * np.cos(np.radians(LA))
    v10 = 2 * np.sin(np.radians(LO * 2))
    return {
        '10u': u10, '10v': v10, '2t': 288.15 - 0.6 * np.abs(LA) + step * 0.01, 'msl': 101325 + 1500 * np.sin(np.radians(LO)) * np.cos(np.radians(LA)),
        'tp': np.clip(np.sin(np.radians(LO * 4)), 0, None) * 0.002 * max(step, 1), '10fg': np.abs(u10) * 1.5 + 2,
    }


def write(path_sfc: str, path_pl: str, step: int = 6, date: int = 20261029, time: int = 0) -> None:
    f = fields(step)
    with open(path_sfc, 'wb') as out:
        for short, arr in f.items():
            if step == 0 and short in ('tp', '10fg'):
                continue
            lt, lv = ('heightAboveGround', 10) if short in ('10u', '10v', '10fg') else ('heightAboveGround', 2) if short == '2t' else ('surface', 0) if short == 'tp' else ('meanSea', 0)
            out.write(_msg(arr, short, level_type=lt, level=lv, step=step, date=date, time=time))
    with open(path_pl, 'wb') as out:
        for lev in (850, 500, 250):
            k = {850: 1.5, 500: 2.5, 250: 4.0}[lev]
            out.write(_msg(f['10u'] * k, 'u', level_type='isobaricInhPa', level=lev, step=step, date=date, time=time))
            out.write(_msg(f['10v'] * k, 'v', level_type='isobaricInhPa', level=lev, step=step, date=date, time=time))
