-- NUKE AEGIS Defense & Disaster Intelligence Platform — initial schema (PostgreSQL 16 + PostGIS 3)
-- Every record carries: source, collection time, original observation time, verification status,
-- coordinate accuracy and licence information.

CREATE EXTENSION IF NOT EXISTS postgis;

-- ---------- access control ----------
CREATE TABLE roles (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE CHECK (name IN ('admin', 'operator', 'viewer')),
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL DEFAULT '',
  role_id       INT NOT NULL REFERENCES roles(id),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- ---------- data sources (admin managed) ----------
CREATE TABLE data_sources (
  id              SERIAL PRIMARY KEY,
  key             TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  provider        TEXT NOT NULL,
  category        TEXT NOT NULL,           -- disaster | weather | shelter | radiation | security | reference
  url             TEXT NOT NULL,
  license         TEXT NOT NULL,
  terms_url       TEXT NOT NULL DEFAULT '',
  enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  interval_s      INT NOT NULL CHECK (interval_s >= 60),
  requires_key    BOOLEAN NOT NULL DEFAULT FALSE,
  api_key_enc     TEXT,                    -- Fernet-encrypted, never returned by the API
  config          JSONB NOT NULL DEFAULT '{}'::jsonb,
  reliability     NUMERIC(3,2) NOT NULL DEFAULT 0.90 CHECK (reliability BETWEEN 0 AND 1),
  retention_days  INT NOT NULL DEFAULT 365 CHECK (retention_days >= 1),
  last_run_at     TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_status     TEXT,                    -- ok | error | skipped
  last_error      TEXT,
  last_count      INT,
  last_latency_ms INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- reference geography ----------
CREATE TABLE countries (
  iso2        CHAR(2) PRIMARY KEY,
  iso3        CHAR(3) NOT NULL,
  ccn3        TEXT,
  name_en     TEXT NOT NULL,
  name_ko     TEXT,
  official_en TEXT,
  capital     TEXT,
  region      TEXT,
  subregion   TEXT,
  area_km2    DOUBLE PRECISION,
  centroid    GEOGRAPHY(POINT, 4326),
  source      TEXT NOT NULL,
  license     TEXT NOT NULL
);
CREATE INDEX countries_name_en_idx ON countries (lower(name_en));

CREATE TABLE cities (
  id           BIGSERIAL PRIMARY KEY,
  geonames_id  BIGINT UNIQUE,
  name         TEXT NOT NULL,
  name_ko      TEXT,
  country_iso2 CHAR(2),
  feature_code TEXT,
  is_capital   BOOLEAN NOT NULL DEFAULT FALSE,
  population   BIGINT,
  geom         GEOGRAPHY(POINT, 4326) NOT NULL,
  source       TEXT NOT NULL,
  license      TEXT NOT NULL
);
CREATE INDEX cities_name_idx ON cities (lower(name));
CREATE INDEX cities_geom_idx ON cities USING GIST (geom);

-- ---------- events ----------
CREATE TABLE geo_events (
  id                   BIGSERIAL PRIMARY KEY,
  source_id            INT NOT NULL REFERENCES data_sources(id),
  external_id          TEXT NOT NULL,
  domain               TEXT NOT NULL CHECK (domain IN ('disaster', 'security', 'radiation', 'weather', 'other')),
  category             TEXT NOT NULL,      -- earthquake | tropical_cyclone | flood | volcano | drought | wildfire | tsunami | ...
  title                TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  country_iso2         CHAR(2),
  place                TEXT,
  geom                 GEOGRAPHY(POINT, 4326),
  location_accuracy_km DOUBLE PRECISION,
  occurred_at          TIMESTAMPTZ NOT NULL,   -- original event / observation time
  published_at         TIMESTAMPTZ,            -- when the source published it
  source_updated_at    TIMESTAMPTZ,
  collected_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  severity_value       DOUBLE PRECISION,
  severity_unit        TEXT,
  severity_text        TEXT,
  risk_level           SMALLINT NOT NULL CHECK (risk_level BETWEEN 1 AND 5),
  risk_basis           TEXT NOT NULL,
  value_type           TEXT NOT NULL DEFAULT 'measured' CHECK (value_type IN ('measured', 'estimated', 'simulated')),
  verification         TEXT NOT NULL DEFAULT 'verified' CHECK (verification IN ('verified', 'unverified', 'in_review')),
  duplicate_of         BIGINT REFERENCES geo_events(id) ON DELETE SET NULL,
  url                  TEXT,
  license              TEXT NOT NULL,
  raw                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (source_id, external_id)
);
CREATE INDEX geo_events_geom_idx ON geo_events USING GIST (geom);
CREATE INDEX geo_events_time_idx ON geo_events (occurred_at DESC);
CREATE INDEX geo_events_cat_idx ON geo_events (domain, category);
CREATE INDEX geo_events_risk_idx ON geo_events (risk_level);

CREATE TABLE disaster_events (
  geo_event_id       BIGINT PRIMARY KEY REFERENCES geo_events(id) ON DELETE CASCADE,
  hazard             TEXT NOT NULL,
  alert_level        TEXT,              -- GDACS Green/Orange/Red, USGS PAGER green/yellow/orange/red
  magnitude          DOUBLE PRECISION,
  depth_km           DOUBLE PRECISION,
  tsunami            BOOLEAN,
  is_current         BOOLEAN,
  episode_id         TEXT,
  affected_countries TEXT[]
);

-- security events: official announcements and verified OSINT only (phase 2 sources)
CREATE TABLE security_events (
  geo_event_id   BIGINT PRIMARY KEY REFERENCES geo_events(id) ON DELETE CASCADE,
  event_type     TEXT NOT NULL,      -- official_statement | exercise_announcement | test_announcement | sanction | report
  announced_by   TEXT,
  announced_at   TIMESTAMPTZ,
  claims         TEXT,
  corroborations INT NOT NULL DEFAULT 0,
  related_urls   TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE radiation_observations (
  id            BIGSERIAL PRIMARY KEY,
  source_id     INT NOT NULL REFERENCES data_sources(id),
  station_id    TEXT NOT NULL,
  station_name  TEXT NOT NULL,
  operator      TEXT,
  geom          GEOGRAPHY(POINT, 4326),
  observed_at   TIMESTAMPTZ NOT NULL,
  collected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  dose_rate     DOUBLE PRECISION,             -- NULL when missing
  unit          TEXT NOT NULL DEFAULT 'μSv/h' CHECK (unit IN ('μSv/h', 'nSv/h')),
  status        TEXT NOT NULL CHECK (status IN ('normal', 'abnormal', 'missing')),
  verification  TEXT NOT NULL DEFAULT 'verified',
  license       TEXT NOT NULL,
  UNIQUE (source_id, station_id, observed_at)
);
CREATE INDEX radiation_geom_idx ON radiation_observations USING GIST (geom);

CREATE TABLE weather_observations (
  id               BIGSERIAL PRIMARY KEY,
  source_id        INT NOT NULL REFERENCES data_sources(id),
  lat              DOUBLE PRECISION NOT NULL,
  lon              DOUBLE PRECISION NOT NULL,
  geom             GEOGRAPHY(POINT, 4326) NOT NULL,
  valid_at         TIMESTAMPTZ NOT NULL,       -- time the value applies to
  kind             TEXT NOT NULL CHECK (kind IN ('observation', 'model_current', 'forecast')),
  model            TEXT,
  issued_at        TIMESTAMPTZ,                -- forecast issue / generation time when known
  collected_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  temperature_c    DOUBLE PRECISION,
  humidity_pct     DOUBLE PRECISION,
  precipitation_mm DOUBLE PRECISION,
  pressure_hpa     DOUBLE PRECISION,
  cloud_pct        DOUBLE PRECISION,
  wind_speed_ms    DOUBLE PRECISION,
  wind_dir_deg     DOUBLE PRECISION,
  pm10             DOUBLE PRECISION,
  pm2_5            DOUBLE PRECISION,
  us_aqi           DOUBLE PRECISION,
  license          TEXT NOT NULL,
  UNIQUE (source_id, lat, lon, valid_at, kind)
);
CREATE INDEX weather_geom_idx ON weather_observations USING GIST (geom);
CREATE INDEX weather_valid_idx ON weather_observations (valid_at DESC);

CREATE TABLE shelters (
  id                   BIGSERIAL PRIMARY KEY,
  source_id            INT NOT NULL REFERENCES data_sources(id),
  external_id          TEXT NOT NULL,
  name                 TEXT NOT NULL,
  facility_type        TEXT,                -- 민방위대피시설구분 as published
  address_road         TEXT,
  address_jibun        TEXT,
  geom                 GEOGRAPHY(POINT, 4326),
  capacity             INT,
  area_m2              DOUBLE PRECISION,
  is_underground       BOOLEAN,             -- NULL = unknown
  open_status          TEXT,
  normal_use           TEXT,
  manager_org          TEXT,
  manager_tel          TEXT,
  accessibility        TEXT,
  -- A: general civil-defence shelter, B: verified fallout protection, C: verified combined protection.
  -- Never inferred from the name or from being underground: B/C need an evidence reference.
  protection_class     CHAR(1) NOT NULL DEFAULT 'A' CHECK (protection_class IN ('A', 'B', 'C')),
  protection_verified  BOOLEAN NOT NULL DEFAULT FALSE,
  protection_evidence  TEXT,
  data_date            DATE,
  collected_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  license              TEXT NOT NULL,
  UNIQUE (source_id, external_id),
  CHECK (protection_class = 'A' OR (protection_verified AND protection_evidence IS NOT NULL))
);
CREATE INDEX shelters_geom_idx ON shelters USING GIST (geom);

CREATE TABLE alerts (
  id           BIGSERIAL PRIMARY KEY,
  source_id    INT NOT NULL REFERENCES data_sources(id),
  external_id  TEXT NOT NULL,
  alert_type   TEXT NOT NULL,
  level        TEXT,
  official     BOOLEAN NOT NULL,              -- true only for government / intergovernmental alerts
  title        TEXT NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  area         TEXT,
  geom         GEOGRAPHY(POINT, 4326),
  issued_at    TIMESTAMPTZ NOT NULL,
  expires_at   TIMESTAMPTZ,
  url          TEXT,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  license      TEXT NOT NULL,
  UNIQUE (source_id, external_id)
);

CREATE TABLE ai_analyses (
  id              BIGSERIAL PRIMARY KEY,
  kind            TEXT NOT NULL,              -- situation_report
  model           TEXT NOT NULL,
  input_event_ids BIGINT[] NOT NULL DEFAULT '{}',
  output          JSONB NOT NULL,
  risk_level      SMALLINT CHECK (risk_level BETWEEN 1 AND 5),
  sources         JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by      BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  tokens_in       INT,
  tokens_out      INT,
  error           TEXT
);

CREATE TABLE watch_areas (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  center     GEOGRAPHY(POINT, 4326) NOT NULL,
  radius_km  DOUBLE PRECISION NOT NULL CHECK (radius_km > 0 AND radius_km <= 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id         BIGSERIAL PRIMARY KEY,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  actor      TEXT,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip         TEXT,
  user_agent TEXT
);
CREATE INDEX audit_logs_at_idx ON audit_logs (at DESC);

INSERT INTO roles (name, description) VALUES
  ('admin', '전체 관리: API 키, 데이터 소스, 사용자, 감사로그'),
  ('operator', '상황실 운영: 대피시설 갱신, AI 보고서 생성, 관심지역'),
  ('viewer', '조회 전용');
