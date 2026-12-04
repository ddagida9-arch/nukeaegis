-- Nuclear-disaster EDUCATION scenarios (civil-defence training) and externally produced, reviewed model outputs.
-- Scenario rows only drive the visual presentation and teaching content. They carry no damage numbers.
-- Damage/hazard areas come exclusively from model_outputs that have full provenance and were approved by an admin.

CREATE TABLE edu_scenarios (
  id          BIGSERIAL PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  title_ko    TEXT NOT NULL,
  title_en    TEXT NOT NULL DEFAULT '',
  summary_ko  TEXT NOT NULL DEFAULT '',
  -- {location:{lat,lon,name,virtual_city}, burst:'air'|'surface', visual_class:'S'|'M'|'L',
  --  detonation_at, lighting:'day'|'night'|'auto', camera:'map'|'orbit'|'ground', wind_to_deg, focus:[...]}
  settings    JSONB NOT NULL,
  is_preset   BOOLEAN NOT NULL DEFAULT FALSE,
  status      TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  created_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE model_outputs (
  id            BIGSERIAL PRIMARY KEY,
  scenario_id   BIGINT REFERENCES edu_scenarios(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  layer_kind    TEXT NOT NULL CHECK (layer_kind IN ('thermal', 'blast', 'initial_radiation', 'fallout', 'building_protection', 'shelter_exposure', 'other')),
  format        TEXT NOT NULL CHECK (format IN ('geojson', '3dtiles')),
  geojson       JSONB,                       -- normalised RFC 7946 FeatureCollection (format = geojson)
  tileset_url   TEXT,                        -- https URL of tileset.json (format = 3dtiles)
  tileset_meta  JSONB,                       -- asset / root bounding volume copied from tileset.json at registration
  geom_bbox     geometry(Polygon, 4326),
  feature_count INT NOT NULL DEFAULT 0,
  -- {model_name, model_version, organization, source_url, run_at, assumptions[], uncertainty, limitations[],
  --  license, validation, input_summary, contact}
  provenance    JSONB NOT NULL,
  sha256        TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
  review_note   TEXT,
  reviewed_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   TIMESTAMPTZ,
  uploaded_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((format = 'geojson' AND geojson IS NOT NULL) OR (format = '3dtiles' AND tileset_url IS NOT NULL))
);
CREATE INDEX model_outputs_scenario ON model_outputs (scenario_id, review_status);
CREATE INDEX model_outputs_bbox ON model_outputs USING gist (geom_bbox);
CREATE UNIQUE INDEX model_outputs_dedupe ON model_outputs (sha256, COALESCE(scenario_id, 0));
