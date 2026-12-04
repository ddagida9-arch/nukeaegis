-- Evacuation routing: OSM road network (pgRouting-ready), official road closures, verified hazard areas,
-- shelter operating status. No user location is stored anywhere in this schema.

DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS pgrouting;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pgrouting extension not available — the Python Dijkstra/A* engine will be used';
END $$;

CREATE TABLE road_imports (
  id            BIGSERIAL PRIMARY KEY,
  source        TEXT NOT NULL,                 -- e.g. "Geofabrik south-korea-latest.osm.pbf 2026-10-28"
  filename      TEXT NOT NULL,
  file_sha256   TEXT NOT NULL,
  license       TEXT NOT NULL DEFAULT 'ODbL 1.0 (© OpenStreetMap contributors)',
  data_timestamp TIMESTAMPTZ,                  -- newest OSM object timestamp in the file (data currency)
  imported_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  edges         INT NOT NULL DEFAULT 0,
  geom_bbox     geometry(Polygon, 4326),
  is_sample     BOOLEAN NOT NULL DEFAULT FALSE,
  active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE road_edges (
  id            BIGSERIAL PRIMARY KEY,
  import_id     BIGINT NOT NULL REFERENCES road_imports(id) ON DELETE CASCADE,
  osm_way_id    BIGINT NOT NULL,
  source        BIGINT NOT NULL,               -- OSM node id of the first vertex (pgRouting vertex id)
  target        BIGINT NOT NULL,
  geom          geometry(LineString, 4326) NOT NULL,
  length_m      DOUBLE PRECISION NOT NULL,
  highway       TEXT NOT NULL,
  name          TEXT,
  foot          BOOLEAN NOT NULL,
  car           BOOLEAN NOT NULL,
  oneway_car    SMALLINT NOT NULL DEFAULT 0 CHECK (oneway_car IN (-1, 0, 1)),  -- 1: only source→target, -1: only target→source
  maxspeed_kmh  DOUBLE PRECISION,              -- from OSM when given
  bridge        BOOLEAN NOT NULL DEFAULT FALSE,
  tunnel        BOOLEAN NOT NULL DEFAULT FALSE,
  steps         BOOLEAN NOT NULL DEFAULT FALSE,
  surface       TEXT,
  wheelchair    TEXT,                          -- OSM wheelchair=* when tagged
  x1 DOUBLE PRECISION NOT NULL, y1 DOUBLE PRECISION NOT NULL, x2 DOUBLE PRECISION NOT NULL, y2 DOUBLE PRECISION NOT NULL
);
CREATE INDEX road_edges_geom ON road_edges USING gist (geom);
CREATE INDEX road_edges_source ON road_edges (source);
CREATE INDEX road_edges_target ON road_edges (target);

-- Official / operator-entered road closures and restrictions.
CREATE TABLE evac_closures (
  id           BIGSERIAL PRIMARY KEY,
  geom         geometry(Geometry, 4326) NOT NULL,   -- line or polygon; edges intersecting it are affected
  applies_to   TEXT NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all', 'car', 'foot')),
  kind         TEXT NOT NULL DEFAULT 'closed' CHECK (kind IN ('closed', 'restricted')),
  reason       TEXT NOT NULL,
  issuer       TEXT NOT NULL,
  source_url   TEXT,
  official     BOOLEAN NOT NULL,                    -- issued by an authority (police, local government, road operator)
  valid_from   TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_to     TIMESTAMPTZ,
  created_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample    BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX evac_closures_geom ON evac_closures USING gist (geom);

-- Verified hazard areas (flood, fire, collapse, chemical, radiological …).
CREATE TABLE evac_hazards (
  id           BIGSERIAL PRIMARY KEY,
  geom         geometry(Geometry, 4326) NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('flood', 'fire', 'collapse', 'landslide', 'chemical', 'radiological', 'other')),
  severity     TEXT NOT NULL CHECK (severity IN ('avoid', 'caution')),  -- avoid: never routed through; caution: cost ×3 and flagged
  title        TEXT NOT NULL,
  issuer       TEXT NOT NULL,
  source_url   TEXT,
  verified     BOOLEAN NOT NULL,                    -- confirmed by an authority / verified source; unverified reports are shown, flagged
  valid_from   TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_to     TIMESTAMPTZ,
  created_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_sample    BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX evac_hazards_geom ON evac_hazards USING gist (geom);

-- Latest operating status / occupancy reported for a shelter (by the operator or a manager).
CREATE TABLE shelter_status (
  shelter_id   BIGINT PRIMARY KEY REFERENCES shelters(id) ON DELETE CASCADE,
  operating    TEXT NOT NULL CHECK (operating IN ('open', 'closed', 'full', 'unknown')),
  occupancy    INT CHECK (occupancy >= 0),
  capacity_override INT CHECK (capacity_override > 0),
  accessible   BOOLEAN,                             -- step-free access confirmed
  reported_by  TEXT NOT NULL,
  source_url   TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
