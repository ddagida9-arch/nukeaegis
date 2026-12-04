-- Global 3D weather: KMA official observations / nowcast / forecasts / warnings, ECMWF open-data model fields.
-- Observation, analysis and forecast values are kept in separate tables and every row carries its times.

CREATE TABLE weather_stations (
  network      TEXT NOT NULL,             -- AWS | SFC (KMA stn_inf.php inf=)
  stn_id       TEXT NOT NULL,
  name_ko      TEXT,
  name_en      TEXT,
  geom         GEOGRAPHY(POINT, 4326) NOT NULL,
  height_m     DOUBLE PRECISION,
  address      TEXT,
  source_id    INT NOT NULL REFERENCES data_sources(id),
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  license      TEXT NOT NULL,
  PRIMARY KEY (network, stn_id)
);
CREATE INDEX weather_stations_geom_idx ON weather_stations USING GIST (geom);

-- station observations (KMA AWS hourly "정시자료"): measured values
CREATE TABLE station_observations (
  source_id     INT NOT NULL REFERENCES data_sources(id),
  network       TEXT NOT NULL,
  stn_id        TEXT NOT NULL,
  observed_at   TIMESTAMPTZ NOT NULL,      -- observation time (KMA gives KST; stored as UTC instant)
  collected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ta_c          DOUBLE PRECISION,          -- 정시기온
  hm_pct        DOUBLE PRECISION,          -- 정시습도
  wd_deg        DOUBLE PRECISION,          -- 정시 10분 평균 풍향
  ws_ms         DOUBLE PRECISION,          -- 정시 10분 평균 풍속
  wd_max_deg    DOUBLE PRECISION,          -- 과거 60분 10분평균 최대풍속의 풍향
  ws_max_ms     DOUBLE PRECISION,          -- 과거 60분 10분평균 최대풍속
  ws1_max_ms    DOUBLE PRECISION,          -- 과거 60분 1분평균 최대풍속 (순간풍속 아님)
  rn_hr1_mm     DOUBLE PRECISION,          -- 1시간 강수량
  rn_day_mm     DOUBLE PRECISION,          -- 해당시간까지 일강수량
  pa_hpa        DOUBLE PRECISION,          -- 현지기압
  ps_hpa        DOUBLE PRECISION,          -- 해면기압
  raw           JSONB NOT NULL DEFAULT '{}'::jsonb,
  license       TEXT NOT NULL,
  PRIMARY KEY (source_id, stn_id, observed_at)
);
CREATE INDEX station_observations_time_idx ON station_observations (observed_at DESC);

-- KMA 5 km grid products: ultra_ncst (초단기실황: 격자 분석값), ultra_fcst (초단기예보), vilage_fcst (단기예보)
CREATE TABLE kma_grid_values (
  product      TEXT NOT NULL CHECK (product IN ('ultra_ncst', 'ultra_fcst', 'vilage_fcst')),
  nx           INT NOT NULL,
  ny           INT NOT NULL,
  base_at      TIMESTAMPTZ NOT NULL,      -- 발표(기준)시각
  valid_at     TIMESTAMPTZ NOT NULL,      -- 실황 시각 or 예보 대상 시각
  category     TEXT NOT NULL,
  value_num    DOUBLE PRECISION,
  value_text   TEXT NOT NULL,             -- as delivered (e.g. '강수없음', '1mm 미만')
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_id    INT NOT NULL REFERENCES data_sources(id),
  PRIMARY KEY (product, nx, ny, base_at, valid_at, category)
);
CREATE INDEX kma_grid_values_lookup ON kma_grid_values (nx, ny, product, base_at DESC);

-- ECMWF open data runs and processed fields (arrays live on disk, metadata here)
CREATE TABLE model_runs (
  model        TEXT NOT NULL,              -- ecmwf-ifs-0p25
  run_at       TIMESTAMPTZ NOT NULL,       -- forecast base time (analysis time of the run)
  status       TEXT NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  steps        INT[] NOT NULL DEFAULT '{}',
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ,
  error        TEXT,
  source_id    INT NOT NULL REFERENCES data_sources(id),
  license      TEXT NOT NULL,
  PRIMARY KEY (model, run_at)
);

CREATE TABLE model_fields (
  model        TEXT NOT NULL,
  run_at       TIMESTAMPTZ NOT NULL,
  step_h       INT NOT NULL,
  valid_at     TIMESTAMPTZ NOT NULL,
  path         TEXT NOT NULL,              -- npz file with the processed 1° arrays
  variables    TEXT[] NOT NULL,
  grid         JSONB NOT NULL,             -- {lat0, dlat, nlat, lon0, dlon, nlon}
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (model, run_at, step_h),
  FOREIGN KEY (model, run_at) REFERENCES model_runs(model, run_at) ON DELETE CASCADE
);

-- official warnings snapshot (KMA 특보현황)
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS raw JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS snapshot_at TIMESTAMPTZ;
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS effective_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS alerts_snapshot_idx ON alerts (source_id, snapshot_at DESC);
