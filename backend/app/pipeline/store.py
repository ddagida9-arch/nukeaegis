"""Persistence: upserts (dedupe on source+external_id), cross-source duplicate linking, retention."""
from __future__ import annotations

import json
from datetime import date
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .types import GeoEvent, ShelterRow, WeatherRow

UPSERT_EVENT = text("""
INSERT INTO geo_events (source_id, external_id, domain, category, title, description, country_iso2, place, geom,
  location_accuracy_km, occurred_at, published_at, source_updated_at, collected_at, severity_value, severity_unit, severity_text,
  risk_level, risk_basis, value_type, verification, url, license, raw)
VALUES (:source_id, :external_id, :domain, :category, :title, :description, :country_iso2, :place,
  CASE WHEN CAST(:lat AS double precision) IS NULL OR CAST(:lon AS double precision) IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography END,
  :location_accuracy_km, :occurred_at, :published_at, :source_updated_at, now(), :severity_value, :severity_unit, :severity_text,
  :risk_level, :risk_basis, :value_type, :verification, :url, :license, CAST(:raw AS jsonb))
ON CONFLICT (source_id, external_id) DO UPDATE SET
  title = EXCLUDED.title, description = EXCLUDED.description, country_iso2 = EXCLUDED.country_iso2, place = EXCLUDED.place,
  geom = EXCLUDED.geom, location_accuracy_km = EXCLUDED.location_accuracy_km, occurred_at = EXCLUDED.occurred_at,
  published_at = EXCLUDED.published_at, source_updated_at = EXCLUDED.source_updated_at, collected_at = now(),
  severity_value = EXCLUDED.severity_value, severity_unit = EXCLUDED.severity_unit, severity_text = EXCLUDED.severity_text,
  risk_level = EXCLUDED.risk_level, risk_basis = EXCLUDED.risk_basis, verification = EXCLUDED.verification,
  url = EXCLUDED.url, raw = EXCLUDED.raw
WHERE geo_events.source_updated_at IS DISTINCT FROM EXCLUDED.source_updated_at
   OR geo_events.risk_level IS DISTINCT FROM EXCLUDED.risk_level
   OR geo_events.verification IS DISTINCT FROM EXCLUDED.verification
RETURNING id, (xmax = 0) AS inserted
""")

UPSERT_DISASTER = text("""
INSERT INTO disaster_events (geo_event_id, hazard, alert_level, magnitude, depth_km, tsunami, is_current, episode_id, affected_countries)
VALUES (:id, :hazard, :alert_level, :magnitude, :depth_km, :tsunami, :is_current, :episode_id, :affected_countries)
ON CONFLICT (geo_event_id) DO UPDATE SET hazard = EXCLUDED.hazard, alert_level = EXCLUDED.alert_level, magnitude = EXCLUDED.magnitude,
  depth_km = EXCLUDED.depth_km, tsunami = EXCLUDED.tsunami, is_current = EXCLUDED.is_current, episode_id = EXCLUDED.episode_id,
  affected_countries = EXCLUDED.affected_countries
""")


async def save_events(c: AsyncConnection, source_id: int, license: str, events: list[GeoEvent]) -> dict[str, list[int]]:
    out: dict[str, list[int]] = {'inserted': [], 'updated': []}
    for e in events:
        d = e.model_dump()
        params: dict[str, Any] = {k: d[k] for k in (
            'external_id', 'domain', 'category', 'title', 'description', 'country_iso2', 'place', 'lat', 'lon', 'location_accuracy_km',
            'occurred_at', 'published_at', 'source_updated_at', 'severity_value', 'severity_unit', 'severity_text', 'risk_level',
            'risk_basis', 'value_type', 'verification', 'url')}
        params.update(source_id=source_id, license=license, raw=json.dumps(d['raw'], ensure_ascii=False, default=str))
        row = (await c.execute(UPSERT_EVENT, params)).first()
        if row is None:  # unchanged
            continue
        (out['inserted'] if row.inserted else out['updated']).append(row.id)
        if e.hazard:
            await c.execute(UPSERT_DISASTER, {
                'id': row.id, 'hazard': e.hazard, 'alert_level': e.alert_level, 'magnitude': e.magnitude, 'depth_km': e.depth_km,
                'tsunami': e.tsunami, 'is_current': e.is_current, 'episode_id': e.episode_id, 'affected_countries': e.affected_countries,
            })
    return out


async def link_duplicates(c: AsyncConnection) -> int:
    """Same earthquake reported by GDACS and USGS → GDACS record points at the USGS one (USGS is the primary seismic source)."""
    res = await c.execute(text("""
        UPDATE geo_events g SET duplicate_of = u.id
        FROM geo_events u, data_sources gs, data_sources us, disaster_events gd, disaster_events ud
        WHERE g.source_id = gs.id AND gs.key = 'gdacs' AND u.source_id = us.id AND us.key = 'usgs_eq'
          AND g.category = 'earthquake' AND u.category = 'earthquake' AND g.duplicate_of IS NULL
          AND gd.geo_event_id = g.id AND ud.geo_event_id = u.id
          AND abs(extract(epoch FROM g.occurred_at - u.occurred_at)) <= 1800
          AND ST_DWithin(g.geom, u.geom, 100000)
          AND abs(coalesce(gd.magnitude, 0) - coalesce(ud.magnitude, 0)) <= 0.6
    """))
    return res.rowcount or 0


UPSERT_WEATHER = text("""
INSERT INTO weather_observations (source_id, lat, lon, geom, valid_at, kind, model, issued_at, collected_at, temperature_c, humidity_pct,
  precipitation_mm, pressure_hpa, cloud_pct, wind_speed_ms, wind_dir_deg, pm10, pm2_5, us_aqi, license)
VALUES (:source_id, :lat, :lon, ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography, :valid_at, :kind, :model, :issued_at, now(),
  :temperature_c, :humidity_pct, :precipitation_mm, :pressure_hpa, :cloud_pct, :wind_speed_ms, :wind_dir_deg, :pm10, :pm2_5, :us_aqi, :license)
ON CONFLICT (source_id, lat, lon, valid_at, kind) DO UPDATE SET model = EXCLUDED.model, issued_at = EXCLUDED.issued_at, collected_at = now(),
  temperature_c = EXCLUDED.temperature_c, humidity_pct = EXCLUDED.humidity_pct, precipitation_mm = EXCLUDED.precipitation_mm,
  pressure_hpa = EXCLUDED.pressure_hpa, cloud_pct = EXCLUDED.cloud_pct, wind_speed_ms = EXCLUDED.wind_speed_ms,
  wind_dir_deg = EXCLUDED.wind_dir_deg, pm10 = coalesce(EXCLUDED.pm10, weather_observations.pm10),
  pm2_5 = coalesce(EXCLUDED.pm2_5, weather_observations.pm2_5), us_aqi = coalesce(EXCLUDED.us_aqi, weather_observations.us_aqi)
""")


async def save_weather(c: AsyncConnection, source_id: int, license: str, rows: list[WeatherRow]) -> int:
    if not rows:
        return 0
    await c.execute(UPSERT_WEATHER, [{**r.model_dump(), 'source_id': source_id, 'license': license} for r in rows])
    return len(rows)


UPSERT_SHELTER = text("""
INSERT INTO shelters (source_id, external_id, name, facility_type, address_road, address_jibun, geom, capacity, area_m2, is_underground,
  open_status, normal_use, manager_org, manager_tel, accessibility, data_date, collected_at, license)
VALUES (:source_id, :external_id, :name, :facility_type, :address_road, :address_jibun,
  CASE WHEN CAST(:lat AS double precision) IS NULL OR CAST(:lon AS double precision) IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography END,
  :capacity, :area_m2, :is_underground, :open_status, :normal_use, :manager_org, :manager_tel, :accessibility,
  CAST(:data_date AS date), now(), :license)
ON CONFLICT (source_id, external_id) DO UPDATE SET name = EXCLUDED.name, facility_type = EXCLUDED.facility_type,
  address_road = EXCLUDED.address_road, address_jibun = EXCLUDED.address_jibun, geom = EXCLUDED.geom, capacity = EXCLUDED.capacity,
  area_m2 = EXCLUDED.area_m2, is_underground = EXCLUDED.is_underground, open_status = EXCLUDED.open_status,
  normal_use = EXCLUDED.normal_use, manager_org = EXCLUDED.manager_org, manager_tel = EXCLUDED.manager_tel,
  accessibility = coalesce(EXCLUDED.accessibility, shelters.accessibility), data_date = EXCLUDED.data_date, collected_at = now()
""")
# note: protection_class / protection_verified / protection_evidence are never touched by imports — only by an operator with evidence.


async def save_shelters(c: AsyncConnection, source_id: int, license: str, rows: list[ShelterRow]) -> int:
    if not rows:
        return 0
    def prm(r: ShelterRow) -> dict[str, Any]:
        d = r.model_dump()
        try:
            d['data_date'] = date.fromisoformat(d['data_date']) if d['data_date'] else None
        except ValueError:
            d['data_date'] = None
        return {**d, 'source_id': source_id, 'license': license}

    await c.execute(UPSERT_SHELTER, [prm(r) for r in rows])
    return len(rows)


async def apply_retention(c: AsyncConnection) -> dict[str, int]:
    out = {}
    for table, col in (('geo_events', 'occurred_at'), ('weather_observations', 'valid_at'), ('radiation_observations', 'observed_at'),
                       ('station_observations', 'observed_at'), ('kma_grid_values', 'valid_at')):
        r = await c.execute(text(
            f'DELETE FROM {table} t USING data_sources s WHERE t.source_id = s.id AND t.{col} < now() - make_interval(days => s.retention_days)'))
        out[table] = r.rowcount or 0
    r = await c.execute(text("DELETE FROM audit_logs WHERE at < now() - interval '3 years'"))
    out['audit_logs'] = r.rowcount or 0
    r = await c.execute(text("DELETE FROM source_runs WHERE at < now() - interval '90 days'"))
    out['source_runs'] = r.rowcount or 0
    return out
