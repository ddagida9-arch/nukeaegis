"""Normalised records produced by adapters (validated with pydantic before storage)."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

Domain = Literal['disaster', 'security', 'radiation', 'weather', 'other']
Verification = Literal['verified', 'unverified', 'in_review']


class GeoEvent(BaseModel):
    external_id: str = Field(min_length=1, max_length=200)
    domain: Domain
    category: str
    title: str = Field(min_length=1, max_length=500)
    description: str = ''
    country_iso2: str | None = None
    place: str | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    location_accuracy_km: float | None = None
    occurred_at: datetime
    published_at: datetime | None = None
    source_updated_at: datetime | None = None
    severity_value: float | None = None
    severity_unit: str | None = None
    severity_text: str | None = None
    risk_level: int = Field(ge=1, le=5)
    risk_basis: str
    value_type: Literal['measured', 'estimated', 'simulated'] = 'measured'
    verification: Verification = 'verified'
    url: str | None = None
    raw: dict[str, Any] = Field(default_factory=dict)
    # disaster detail
    hazard: str | None = None
    alert_level: str | None = None
    magnitude: float | None = None
    depth_km: float | None = None
    tsunami: bool | None = None
    is_current: bool | None = None
    episode_id: str | None = None
    affected_countries: list[str] = Field(default_factory=list)

    @field_validator('occurred_at', 'published_at', 'source_updated_at')
    @classmethod
    def tz_aware(cls, v: datetime | None) -> datetime | None:
        if v is not None and v.tzinfo is None:
            raise ValueError('timestamps must be timezone-aware (UTC)')
        return v

    @field_validator('country_iso2')
    @classmethod
    def iso2(cls, v: str | None) -> str | None:
        return v.upper() if v and len(v) == 2 else None


class WeatherRow(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    valid_at: datetime
    kind: Literal['observation', 'model_current', 'forecast']
    model: str | None = None
    issued_at: datetime | None = None
    temperature_c: float | None = None
    humidity_pct: float | None = None
    precipitation_mm: float | None = None
    pressure_hpa: float | None = None
    cloud_pct: float | None = None
    wind_speed_ms: float | None = Field(None, ge=0)
    wind_dir_deg: float | None = Field(None, ge=0, le=360)
    pm10: float | None = None
    pm2_5: float | None = None
    us_aqi: float | None = None


class ShelterRow(BaseModel):
    external_id: str
    name: str = Field(min_length=1)
    facility_type: str | None = None
    address_road: str | None = None
    address_jibun: str | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    capacity: int | None = Field(None, ge=0)
    area_m2: float | None = Field(None, ge=0)
    is_underground: bool | None = None
    open_status: str | None = None
    normal_use: str | None = None
    manager_org: str | None = None
    manager_tel: str | None = None
    accessibility: str | None = None
    data_date: str | None = None


class AdapterResult(BaseModel):
    events: list[GeoEvent] = Field(default_factory=list)
    weather: list[WeatherRow] = Field(default_factory=list)
    shelters: list[ShelterRow] = Field(default_factory=list)
    rejected: int = 0
    notes: list[str] = Field(default_factory=list)
