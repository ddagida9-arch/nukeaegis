-- Integrated operations: per-run connection history for every data source (API connection monitoring).
-- Filled by a trigger whenever a collector records a run on data_sources (runner, weather/radiation jobs, shelter ETL),
-- so no collector can forget to log.
CREATE TABLE IF NOT EXISTS source_runs (
  id          BIGSERIAL PRIMARY KEY,
  source_key  TEXT NOT NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  status      TEXT,
  count       INT,
  latency_ms  INT,
  error       TEXT
);
CREATE INDEX IF NOT EXISTS source_runs_key_at ON source_runs (source_key, at DESC);

CREATE OR REPLACE FUNCTION log_source_run() RETURNS trigger AS $$
BEGIN
  IF NEW.last_run_at IS DISTINCT FROM OLD.last_run_at AND NEW.last_run_at IS NOT NULL THEN
    INSERT INTO source_runs (source_key, at, status, count, latency_ms, error)
    VALUES (NEW.key, NEW.last_run_at, NEW.last_status, NEW.last_count, NEW.last_latency_ms, NEW.last_error);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS data_sources_log_run ON data_sources;
CREATE TRIGGER data_sources_log_run AFTER UPDATE ON data_sources FOR EACH ROW EXECUTE FUNCTION log_source_run();
