-- 008 public safety features: official disaster-message push alerts, instructor-led training results,
-- scheduled report generation. Existing tables are not changed.
-- Disaster text messages (행정안전부 긴급재난문자) are stored in the existing `alerts` table
-- (official = TRUE, alert_type = 'disaster_sms'); this app never creates alerts of its own.

-- Web Push (VAPID) key pair, generated once by the server; the private key is stored encrypted (SECRET_KEY).
CREATE TABLE push_keys (
  id               SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_key       TEXT NOT NULL,           -- base64url uncompressed P-256 point (applicationServerKey)
  private_key_enc  TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A browser push subscription and the regions its owner chose. No account, no location: only region names.
CREATE TABLE push_subscriptions (
  id            BIGSERIAL PRIMARY KEY,
  endpoint      TEXT NOT NULL UNIQUE CHECK (endpoint ~ '^https://'),
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  regions       TEXT[] NOT NULL CHECK (cardinality(regions) BETWEEN 1 AND 20),
  lang          TEXT NOT NULL DEFAULT 'ko',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_sent_at  TIMESTAMPTZ,
  failures      INT NOT NULL DEFAULT 0
);

-- one row per (alert, subscription) so an alert is never pushed twice to the same browser
CREATE TABLE push_log (
  alert_id         BIGINT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  subscription_id  BIGINT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  sent_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL,           -- sent / gone / error
  detail           TEXT,
  PRIMARY KEY (alert_id, subscription_id)
);
CREATE INDEX alerts_disaster_sms ON alerts (alert_type, issued_at DESC) WHERE alert_type = 'disaster_sms';

-- Summary of a finished instructor-led training session (no personal data: participant names stay in Redis and expire).
CREATE TABLE training_results (
  id            BIGSERIAL PRIMARY KEY,
  session_code  TEXT NOT NULL,
  course        TEXT NOT NULL,
  title         TEXT NOT NULL,
  org           TEXT NOT NULL DEFAULT '',
  started_at    TIMESTAMPTZ,
  ended_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  participants  INT NOT NULL CHECK (participants >= 0),
  completed     INT NOT NULL CHECK (completed >= 0),
  avg_score     NUMERIC(5, 1),            -- percent of quiz questions answered correctly
  step_stats    JSONB NOT NULL DEFAULT '[]',   -- [{step, title, answered, correct_rate}]
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX training_results_ended ON training_results (ended_at DESC);

-- Scheduled reports: the worker generates them and keeps the files for download in the admin screen.
CREATE TABLE report_schedules (
  id           BIGSERIAL PRIMARY KEY,
  title        TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('scenario', 'training')),
  scenario_id  BIGINT REFERENCES edu_scenarios(id) ON DELETE CASCADE,
  formats      TEXT[] NOT NULL DEFAULT '{pdf}' CHECK (formats <@ ARRAY['pdf', 'docx']::TEXT[] AND cardinality(formats) >= 1),
  every        TEXT NOT NULL CHECK (every IN ('daily', 'weekly', 'monthly')),
  hour_kst     SMALLINT NOT NULL DEFAULT 8 CHECK (hour_kst BETWEEN 0 AND 23),
  weekday      SMALLINT CHECK (weekday BETWEEN 0 AND 6),   -- weekly: 0 = Monday
  options      JSONB NOT NULL DEFAULT '{}',
  enabled      BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at  TIMESTAMPTZ NOT NULL,
  last_run_at  TIMESTAMPTZ,
  created_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kind <> 'scenario' OR scenario_id IS NOT NULL)
);

CREATE TABLE generated_reports (
  id           BIGSERIAL PRIMARY KEY,
  schedule_id  BIGINT REFERENCES report_schedules(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL,
  title        TEXT NOT NULL,
  report_no    TEXT,
  format       TEXT NOT NULL CHECK (format IN ('pdf', 'docx')),
  filename     TEXT,
  path         TEXT,
  size_bytes   BIGINT,
  sha256       TEXT,
  status       TEXT NOT NULL CHECK (status IN ('ok', 'error')),
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX generated_reports_created ON generated_reports (created_at DESC);
