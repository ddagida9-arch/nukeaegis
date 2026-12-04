-- Environmental radiation monitoring + reviewed atmospheric-dispersion model outputs.
-- Data types are kept apart on purpose:
--   rad_measurements  → OBSERVATIONS (dose rate at a station, a physical measurement)
--   dispersion_*      → MODEL RESULTS (computed elsewhere by an approved model; stored as files + metadata)
--   rad_alerts.origin → 'official' (issued by an authority) vs 'system' (this platform's automatic checks)
-- Every row carries is_sample so clearly-labelled sample data can never pass as real measurements.

CREATE TABLE rad_stations (
  id          BIGSERIAL PRIMARY KEY,
  network     TEXT NOT NULL,                 -- e.g. IERNET (KINS), SAMPLE, or an operator-defined network code
  station_id  TEXT NOT NULL,
  name        TEXT NOT NULL,
  operator    TEXT,
  geom        GEOGRAPHY(POINT, 4326) NOT NULL,
  height_m    DOUBLE PRECISION,
  detector    TEXT,                          -- e.g. ionisation chamber, NaI(Tl)
  interval_s  INT NOT NULL DEFAULT 900,      -- expected reporting interval (stale detection)
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'retired')),
  source      TEXT NOT NULL,
  license     TEXT NOT NULL,
  is_sample   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (network, station_id)
);
CREATE INDEX rad_stations_geom ON rad_stations USING gist (geom);

CREATE TABLE rad_measurements (
  id            BIGSERIAL PRIMARY KEY,
  station_pk    BIGINT NOT NULL REFERENCES rad_stations(id) ON DELETE CASCADE,
  observed_at   TIMESTAMPTZ NOT NULL,           -- end of the averaging period, as reported
  period_s      INT,                            -- averaging period (e.g. 900 for a 15-min mean)
  quantity      TEXT NOT NULL CHECK (quantity IN ('ambient_dose_equivalent_rate', 'air_kerma_rate', 'exposure_rate', 'gamma_dose_rate')),
  value         DOUBLE PRECISION,               -- in `unit`, exactly as reported (NULL = missing)
  unit          TEXT NOT NULL,                  -- nSv/h, μSv/h, nGy/h, μGy/h, μR/h
  value_nsv_h   DOUBLE PRECISION,               -- only for Sv-family units (no cross-quantity conversion)
  qc_status     TEXT NOT NULL CHECK (qc_status IN ('pass', 'suspect', 'fail', 'missing')),
  qc_flags      TEXT[] NOT NULL DEFAULT '{}',
  source        TEXT NOT NULL,
  license       TEXT NOT NULL,
  collected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample     BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (station_pk, observed_at, quantity)
);
CREATE INDEX rad_meas_time ON rad_measurements (station_pk, observed_at DESC);

CREATE TABLE dispersion_runs (
  id              BIGSERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  model_name      TEXT NOT NULL,
  model_version   TEXT NOT NULL,
  organization    TEXT NOT NULL,
  source_url      TEXT NOT NULL,
  license         TEXT NOT NULL,
  quantity        TEXT NOT NULL CHECK (quantity IN ('air_concentration', 'time_integrated_concentration', 'deposition',
                                                   'ambient_dose_equivalent_rate', 'dose', 'trajectory', 'other')),
  unit            TEXT NOT NULL,                -- as delivered, e.g. Bq/m3, Bq/m2, nSv/h
  species         TEXT[] NOT NULL DEFAULT '{}', -- e.g. Cs-137, I-131 (from the file / declared)
  levels_m        DOUBLE PRECISION[] NOT NULL DEFAULT '{}',   -- 0 = surface/deposition
  input_format    TEXT NOT NULL CHECK (input_format IN ('netcdf', 'grib', 'geojson', 'hysplit_cdump', 'hysplit_tdump')),
  file_path       TEXT NOT NULL,                -- original file (kept for audit)
  file_sha256     TEXT NOT NULL UNIQUE,
  run_at          TIMESTAMPTZ,                  -- when the model was executed / issued
  valid_from      TIMESTAMPTZ,
  valid_to        TIMESTAMPTZ,
  geom_bbox       geometry(Polygon, 4326),
  met_data        JSONB NOT NULL DEFAULT '{}',  -- meteorological input metadata (model, run, resolution, source)
  release_info    JSONB NOT NULL DEFAULT '{}',  -- declared source term summary as provided (not interpreted)
  assumptions     TEXT[] NOT NULL,
  limitations     TEXT[] NOT NULL,
  uncertainty     JSONB NOT NULL,               -- {description, method?, range?, confidence?, ensemble_members?}
  validation      TEXT,
  qc_report       JSONB NOT NULL DEFAULT '{}',  -- checks run at import (NaN, negatives, grid, times, units)
  review_status   TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
  review_note     TEXT,
  reviewed_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  uploaded_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample       BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE dispersion_frames (
  id          BIGSERIAL PRIMARY KEY,
  run_id      BIGINT NOT NULL REFERENCES dispersion_runs(id) ON DELETE CASCADE,
  idx         INT NOT NULL,                  -- order within the run
  valid_start TIMESTAMPTZ NOT NULL,          -- averaging / sampling window start (= end for instantaneous)
  valid_end   TIMESTAMPTZ NOT NULL,
  level_m     DOUBLE PRECISION NOT NULL,
  species     TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL DEFAULT 'grid' CHECK (kind IN ('grid', 'vector')),
  path        TEXT NOT NULL,                 -- grid: npz with lats, lons, values (+ optional spread); vector: GeoJSON
  vmin        DOUBLE PRECISION,
  vmax        DOUBLE PRECISION,
  nonzero     INT NOT NULL DEFAULT 0,
  has_spread  BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (run_id, idx, level_m, species)
);

CREATE TABLE dispersion_trajectories (
  id        BIGSERIAL PRIMARY KEY,
  run_id    BIGINT NOT NULL REFERENCES dispersion_runs(id) ON DELETE CASCADE,
  traj_no   INT NOT NULL,
  points    JSONB NOT NULL                   -- [{t, lat, lon, agl_m, age_h, pressure?}]
);

CREATE TABLE rad_alerts (
  id           BIGSERIAL PRIMARY KEY,
  origin       TEXT NOT NULL CHECK (origin IN ('official', 'system')),
  kind         TEXT NOT NULL,                -- official: cap / manual; system: anomaly, stale_station, source_delay, qc_fail, model_obs_mismatch
  severity     TEXT NOT NULL CHECK (severity IN ('info', 'minor', 'moderate', 'severe', 'extreme')),
  title        TEXT NOT NULL,
  body         TEXT NOT NULL DEFAULT '',
  instruction  TEXT,
  issuer       TEXT,                         -- official: issuing authority; system: 'NUKE AEGIS 자동 점검'
  source_url   TEXT,
  external_id  TEXT,
  station_pk   BIGINT REFERENCES rad_stations(id) ON DELETE SET NULL,
  run_id       BIGINT REFERENCES dispersion_runs(id) ON DELETE SET NULL,
  geom         geometry(Geometry, 4326),
  issued_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ,
  resolved_at  TIMESTAMPTZ,
  detail       JSONB NOT NULL DEFAULT '{}',
  is_sample    BOOLEAN NOT NULL DEFAULT FALSE,
  dedupe_key   TEXT UNIQUE
);
CREATE INDEX rad_alerts_open ON rad_alerts (origin, resolved_at, issued_at DESC);
