"""Units and quantities for environmental radiation data.

Dose rate (Sv/h, at a point, from the radiation field) and activity concentration (Bq/m³ in air) or
deposition (Bq/m²) are DIFFERENT physical quantities. This module converts only within one unit family
(Sv↔Sv, Gy↔Gy, R↔R, Bq/m³ prefixes). It never converts between families: R→Sv or Gy→Sv needs
radiation-type and calibration assumptions, and Bq→Sv needs nuclide, geometry and exposure-pathway models.
"""
from __future__ import annotations

import re

_PREFIX = {'p': 1e-12, 'n': 1e-9, 'u': 1e-6, 'μ': 1e-6, 'µ': 1e-6, 'm': 1e-3, '': 1.0, 'k': 1e3, 'M': 1e6, 'G': 1e9}

# quantity → (family, canonical unit)
DOSE_RATE_FAMILIES = {'Sv/h': 'ambient_dose_equivalent_rate', 'Gy/h': 'air_kerma_rate', 'R/h': 'exposure_rate'}
MODEL_QUANTITY_UNITS = {
    'air_concentration': 'Bq/m3', 'time_integrated_concentration': 'Bq s/m3', 'deposition': 'Bq/m2',
    'ambient_dose_equivalent_rate': 'Sv/h', 'dose': 'Sv',
}


class UnitError(ValueError):
    pass


def _norm(u: str) -> str:
    s = u.strip().replace('·', ' ').replace('^', '').replace('³', '3').replace('²', '2').replace('**', '')
    s = re.sub(r'\s*/\s*', '/', s)
    s = re.sub(r'\s+', ' ', s)
    s = s.replace('m-3', '/m3').replace('m-2', '/m2').replace('hr', 'h').replace('/hour', '/h')
    s = re.sub(r'\s/', '/', s)
    return s


def parse(unit: str) -> tuple[float, str]:
    """'μSv/h' → (1e-6, 'Sv/h'); 'Bq m-3' → (1, 'Bq/m3'); 'kBq/m2' → (1e3, 'Bq/m2')."""
    s = _norm(unit)
    for base in ('Sv/h', 'Gy/h', 'R/h', 'Bq s/m3', 'Bq/m3', 'Bq/m2', 'Sv', 'Gy'):
        if s.endswith(base):
            pre = s[: -len(base)]
            if pre in _PREFIX:
                return _PREFIX[pre], base
    raise UnitError(f'unsupported unit: {unit!r}')


def to_nsv_h(value: float | None, unit: str) -> float | None:
    """Convert a dose-rate value to nSv/h — only when the unit is already in the sievert family."""
    if value is None:
        return None
    f, base = parse(unit)
    if base != 'Sv/h':
        return None
    return value * f / 1e-9


def family(unit: str) -> str:
    return parse(unit)[1]


def factor_to(unit_from: str, unit_to: str) -> float:
    f1, b1 = parse(unit_from)
    f2, b2 = parse(unit_to)
    if b1 != b2:
        raise UnitError(f'{unit_from} and {unit_to} are different quantities — no conversion')
    return f1 / f2


def check_model_unit(quantity: str, unit: str) -> None:
    if quantity in ('trajectory', 'other'):
        return
    want = MODEL_QUANTITY_UNITS[quantity]
    got = parse(unit)[1]
    if got != want:
        raise UnitError(f'unit {unit!r} does not match quantity {quantity!r} (expected a {want} unit)')
