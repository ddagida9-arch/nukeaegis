-- National civil-defence / nuclear shelter digital twin.
--
-- Principles enforced here and in app/shelters/*:
--  * Public (official) data and administrator-entered data are stored separately. Public rows in `shelters` are
--    overwritten only by the ETL; administrator input lives in shelter_changes / shelter_entrances / shelter_documents /
--    shelter_photos / shelter_models and is layered on top only after review (approved by someone else).
--  * Anything not present in public data and not approved from admin input is reported as '미확인' (unknown, NULL here).
--  * mgmt_grade is an INTERNAL data-management grade, NOT an official national certification:
--      A = 방호성능 검증 자료 확보 (approved full protection-verification document)
--      B = 일부 방호성능 자료 확보 (approved partial document, or a legacy evidence reference)
--      C = 일반 민방위 대피시설 (listed in an official civil-defence shelter dataset / approved designation document)
--      U = 방호성능 미확인 (none of the above)
--    It is derived only from approved documents and the source's designation — never from name, type or being underground.
--    (The older `protection_class` column from 001 keeps its own, different meaning and is left untouched.)

ALTER TABLE shelters
  ADD COLUMN IF NOT EXISTS mgmt_grade        CHAR(1) NOT NULL DEFAULT 'U' CHECK (mgmt_grade IN ('A', 'B', 'C', 'U')),
  ADD COLUMN IF NOT EXISTS mgmt_grade_basis  TEXT,
  ADD COLUMN IF NOT EXISTS mgmt_grade_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS origin            TEXT NOT NULL DEFAULT 'public' CHECK (origin IN ('public', 'admin')),
  -- published: visible to citizens · pending/rejected: admin-registered awaiting review · removed: gone from the latest full public snapshot
  ADD COLUMN IF NOT EXISTS publish_status    TEXT NOT NULL DEFAULT 'published' CHECK (publish_status IN ('published', 'pending', 'rejected', 'removed')),
  ADD COLUMN IF NOT EXISTS sido              TEXT,
  ADD COLUMN IF NOT EXISTS sigungu           TEXT,
  ADD COLUMN IF NOT EXISTS type_group        TEXT,         -- icon group derived from published type/use (display only)
  ADD COLUMN IF NOT EXISTS coord_source      TEXT,         -- e.g. 'WGS84 (원자료)', 'EPSG:5174 → WGS84 변환'
  ADD COLUMN IF NOT EXISTS content_hash      TEXT,
  ADD COLUMN IF NOT EXISTS first_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- approved administrator values {field: {value, change_id, evidence, observed_on, approved_at}}; public columns stay as published
  ADD COLUMN IF NOT EXISTS admin_attrs       JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS created_by        BIGINT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS reviewed_by       BIGINT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS shelters_region_idx ON shelters (sido, sigungu);
CREATE INDEX IF NOT EXISTS shelters_grade_idx ON shelters (mgmt_grade);
CREATE INDEX IF NOT EXISTS shelters_name_idx ON shelters USING gin (to_tsvector('simple', name || ' ' || coalesce(address_road, '') || ' ' || coalesce(address_jibun, '')));

-- operational status (from 005) gets explicit timestamps / provenance per value
ALTER TABLE shelter_status
  ADD COLUMN IF NOT EXISTS occupancy_at      TIMESTAMPTZ,  -- when the real-time occupancy value was measured/reported
  ADD COLUMN IF NOT EXISTS occupancy_source  TEXT,         -- 'manual_report' | 'counter_api' | NULL (not provided)
  ADD COLUMN IF NOT EXISTS available_at      TIMESTAMPTZ;  -- when capacity_override (현재 이용 가능 인원) was set

-- Admin-proposed attribute values. Applied on read only when status = 'approved'.
CREATE TABLE IF NOT EXISTS shelter_changes (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  field        TEXT NOT NULL,
  value        JSONB,                       -- NULL = reset to 미확인
  evidence     TEXT NOT NULL,               -- 현장조사 일자, 공문 번호 등
  observed_on  DATE,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
  submitted_by BIGINT REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ,
  review_note  TEXT
);
CREATE INDEX IF NOT EXISTS shelter_changes_idx ON shelter_changes (shelter_id, field, status);

CREATE TABLE IF NOT EXISTS shelter_entrances (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  geom         GEOGRAPHY(POINT, 4326) NOT NULL,
  step_free    BOOLEAN,                     -- NULL = 미확인
  note         TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by BIGINT REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ
);

-- Protection / designation / survey documents. Files are never public; the public API shows only approved counts
-- and (for sensitivity = 'public') title, issuer and date.
CREATE TABLE IF NOT EXISTS shelter_documents (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('protection_full', 'protection_partial', 'designation', 'survey', 'other')),
  title        TEXT NOT NULL,
  issuer       TEXT NOT NULL,
  doc_no       TEXT,
  issued_on    DATE,
  sensitivity  TEXT NOT NULL DEFAULT 'restricted' CHECK (sensitivity IN ('public', 'restricted')),
  file_name    TEXT NOT NULL,
  file_path    TEXT NOT NULL,
  mime         TEXT NOT NULL,
  size_bytes   BIGINT NOT NULL,
  sha256       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by BIGINT REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ,
  review_note  TEXT
);

-- Photos are re-encoded on upload (EXIF incl. GPS removed). Shown publicly only when approved AND is_public.
CREATE TABLE IF NOT EXISTS shelter_photos (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  caption      TEXT NOT NULL DEFAULT '',
  taken_on     DATE,
  is_public    BOOLEAN NOT NULL DEFAULT TRUE,
  file_path    TEXT NOT NULL,
  width        INT NOT NULL,
  height       INT NOT NULL,
  sha256       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by BIGINT REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ
);

-- Verified BIM / 3D models. Only exterior or publicly-disclosable interior detail may be registered; internal protection
-- drawings are refused at the API.
CREATE TABLE IF NOT EXISTS shelter_models (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  format       TEXT NOT NULL CHECK (format IN ('3dtiles', 'glb')),
  url          TEXT NOT NULL,
  detail_level TEXT NOT NULL CHECK (detail_level IN ('exterior', 'public_interior')),
  provenance   JSONB NOT NULL,              -- producer, version, verified_by, verified_on, license
  height_offset_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by BIGINT REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS shelter_capacity_log (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('available', 'occupancy', 'operating')),
  value        TEXT,
  source       TEXT,
  recorded_by  BIGINT REFERENCES users(id),
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shelter_capacity_log_idx ON shelter_capacity_log (shelter_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS shelter_sync_runs (
  id            BIGSERIAL PRIMARY KEY,
  source_key    TEXT NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ,
  status        TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'partial', 'error')),
  triggered_by  TEXT,
  stats         JSONB NOT NULL DEFAULT '{}',
  notes         JSONB NOT NULL DEFAULT '[]',
  error         TEXT
);

CREATE TABLE IF NOT EXISTS shelter_quality_issues (
  id           BIGSERIAL PRIMARY KEY,
  shelter_id   BIGINT NOT NULL REFERENCES shelters(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  severity     TEXT NOT NULL CHECK (severity IN ('error', 'warning', 'info')),
  detail       TEXT NOT NULL,
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shelter_id, code)
);

-- existing deployments: the two shelter sources from 001 are official civil-defence shelter lists
UPDATE data_sources SET config = config || '{"designation": "civil_defence", "etl": true, "kind": "file"}'::jsonb WHERE key = 'shelter_csv';
UPDATE data_sources SET config = config || '{"designation": "civil_defence", "etl": true, "kind": "api"}'::jsonb WHERE key = 'shelter_api';
