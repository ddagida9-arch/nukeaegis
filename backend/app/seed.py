"""Reference data + bootstrap admin (idempotent)."""
from __future__ import annotations

import json
import logging
import pathlib

from sqlalchemy import text

from .config import get_settings
from .db import engine
from .security import hash_password

SEED = pathlib.Path(__file__).resolve().parent.parent / 'seed'
log = logging.getLogger('kgdi.seed')


async def seed_reference() -> None:
    async with engine().begin() as c:
        await c.execute(text('SELECT pg_advisory_xact_lock(724002)'))
        n = (await c.execute(text('SELECT count(*) FROM countries'))).scalar_one()
        if n == 0:
            rows = json.loads((SEED / 'countries.json').read_text(encoding='utf-8'))
            await c.execute(text("""
                INSERT INTO countries (iso2, iso3, ccn3, name_en, name_ko, official_en, capital, region, subregion, area_km2, centroid, source, license)
                VALUES (:iso2, :iso3, :ccn3, :name_en, :name_ko, :official_en, :capital, :region, :subregion, :area_km2,
                  CASE WHEN CAST(:lat AS double precision) IS NULL THEN NULL
                       ELSE ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography END,
                  'world-countries (mledoze)', 'ODbL 1.0')
                ON CONFLICT (iso2) DO NOTHING"""), rows)
            log.info('seeded %d countries', len(rows))
        n = (await c.execute(text('SELECT count(*) FROM cities'))).scalar_one()
        if n == 0:
            rows = json.loads((SEED / 'cities.json').read_text(encoding='utf-8'))
            await c.execute(text("""
                INSERT INTO cities (geonames_id, name, name_ko, country_iso2, feature_code, is_capital, population, geom, source, license)
                VALUES (:geonames_id, :name, :name_ko, :country_iso2, :feature_code, :is_capital, :population,
                  ST_SetSRID(ST_MakePoint(CAST(:lon AS double precision), CAST(:lat AS double precision)), 4326)::geography, 'GeoNames', 'CC BY 4.0')
                ON CONFLICT (geonames_id) DO NOTHING"""), rows)
            log.info('seeded %d cities', len(rows))
    await bootstrap_admin()


async def seed_scenarios() -> None:
    """Education presets (visual settings + teaching focus only). Re-applied on start so content fixes ship with releases."""
    rows = json.loads((SEED / 'scenarios.json').read_text(encoding='utf-8'))
    async with engine().begin() as c:
        await c.execute(text('SELECT pg_advisory_xact_lock(724003)'))
        for r in rows:
            await c.execute(text("""
                INSERT INTO edu_scenarios (slug, title_ko, title_en, summary_ko, settings, is_preset, status)
                VALUES (:slug, :title_ko, :title_en, :summary_ko, CAST(:settings AS jsonb), TRUE, 'published')
                ON CONFLICT (slug) DO UPDATE SET title_ko = EXCLUDED.title_ko, title_en = EXCLUDED.title_en, summary_ko = EXCLUDED.summary_ko,
                    settings = EXCLUDED.settings, updated_at = now()
                WHERE edu_scenarios.is_preset"""), r | {'settings': json.dumps(r['settings'], ensure_ascii=False)})


async def bootstrap_admin() -> None:
    s = get_settings()
    if not s.admin_password:
        return
    async with engine().begin() as c:
        exists = (await c.execute(text('SELECT 1 FROM users WHERE email = :e'), {'e': s.admin_email})).first()
        if exists:
            return
        await c.execute(text("INSERT INTO users (email, password_hash, display_name, role_id) "
                             "SELECT :e, :h, '관리자', id FROM roles WHERE name = 'admin'"),
                        {'e': s.admin_email, 'h': hash_password(s.admin_password)})
        await c.execute(text("INSERT INTO audit_logs (actor, action, target) VALUES ('system', 'bootstrap_admin', :e)"), {'e': s.admin_email})
        log.info('bootstrap admin %s created', s.admin_email)
