-- 009 site operation: visitor statistics, newsletter, paid reports (3,000원), admin 2-step login.
-- Existing tables are not changed except `users` gaining optional TOTP columns.
-- Privacy: no raw IP address is written by these tables. Visitors are counted with a keyed hash that rotates every
-- day (the daily key lives only in Redis for 48 h), so yesterday's hashes cannot be linked to today's.

-- ── visitor statistics ─────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE site_visits (
  id           BIGSERIAL PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  day          DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::date,
  visitor      TEXT NOT NULL,              -- HMAC(daily key, ip + user-agent), 16 hex chars, unlinkable across days
  is_return    BOOLEAN NOT NULL DEFAULT FALSE,  -- browser said it had visited on an earlier day (first-party flag, no id)
  country      CHAR(2) NOT NULL DEFAULT 'ZZ',   -- from the hosting proxy's country header; ZZ = unknown
  path         TEXT NOT NULL,
  is_bot       BOOLEAN NOT NULL DEFAULT FALSE,
  is_dup       BOOLEAN NOT NULL DEFAULT FALSE   -- same visitor + path again within 30 min (reload) → not a new page view
);
CREATE INDEX site_visits_day ON site_visits (day);
CREATE INDEX site_visits_visitor ON site_visits (day, visitor);

-- simulation runs (count only: kind + country; never the inputs or results)
CREATE TABLE site_events (
  id       BIGSERIAL PRIMARY KEY,
  at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  day      DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::date,
  kind     TEXT NOT NULL CHECK (kind IN ('sim_nuclear', 'sim_climate', 'sim_carbon', 'sim_explosion', 'report_preview')),
  country  CHAR(2) NOT NULL DEFAULT 'ZZ'
);
CREATE INDEX site_events_day ON site_events (day);

-- ── newsletter ─────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE newsletter_subscribers (
  id                   BIGSERIAL PRIMARY KEY,
  email_hash           TEXT NOT NULL UNIQUE,      -- HMAC(SECRET_KEY, lower(email)) → duplicate check without plaintext
  email_enc            TEXT NOT NULL,             -- Fernet(SECRET_KEY) encrypted address
  name_enc             TEXT NOT NULL,
  country              CHAR(2) NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'unsubscribed')),
  consent_newsletter_at TIMESTAMPTZ NOT NULL,     -- required consent (time of the sign-up form)
  consent_marketing    BOOLEAN NOT NULL DEFAULT FALSE,   -- optional, separate consent for paid-service / advertising mail
  consent_marketing_at TIMESTAMPTZ,
  confirmed_at         TIMESTAMPTZ,               -- double opt-in: clicked the link in the confirmation mail
  unsubscribed_at      TIMESTAMPTZ,
  token_hash           TEXT NOT NULL,             -- SHA-256 of the personal link token (confirm / unsubscribe / delete)
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE newsletter_campaigns (
  id          BIGSERIAL PRIMARY KEY,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  is_ad       BOOLEAN NOT NULL DEFAULT FALSE,     -- advertising → only marketing-consent subscribers, subject starts with (광고)
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at     TIMESTAMPTZ,
  recipients  INT NOT NULL DEFAULT 0,
  delivered   INT NOT NULL DEFAULT 0,
  failed      INT NOT NULL DEFAULT 0,
  mode        TEXT NOT NULL DEFAULT 'outbox'      -- smtp | outbox (test mode: kept in mail_outbox, nothing leaves the server)
);

-- every mail the server produced; in test mode this is the only place it goes. Bodies are deleted after 30 days.
CREATE TABLE mail_outbox (
  id           BIGSERIAL PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind         TEXT NOT NULL,                     -- confirm | delete_confirm | campaign | receipt
  to_masked    TEXT NOT NULL,
  subject      TEXT NOT NULL,
  body         TEXT,
  campaign_id  BIGINT REFERENCES newsletter_campaigns(id) ON DELETE SET NULL,
  mode         TEXT NOT NULL,                     -- smtp | outbox
  ok           BOOLEAN NOT NULL,
  error        TEXT
);
CREATE INDEX mail_outbox_at ON mail_outbox (at);

-- ── paid reports ───────────────────────────────────────────────────────────────────────────────────────────────
-- The order keeps the minimum needed to verify the payment and grant the download: report kind, a SHA-256 of the
-- report content the browser showed in the preview (the content itself is NOT stored), amount and PG references.
CREATE TABLE report_orders (
  id              BIGSERIAL PRIMARY KEY,
  order_id        TEXT NOT NULL UNIQUE CHECK (order_id ~ '^[A-Za-z0-9_=-]{6,64}$'),
  kind            TEXT NOT NULL CHECK (kind IN ('nuclear', 'climate', 'carbon')),
  title           TEXT NOT NULL,
  content_sha256  TEXT NOT NULL,
  amount          INT NOT NULL CHECK (amount > 0),
  currency        TEXT NOT NULL DEFAULT 'KRW',
  provider        TEXT NOT NULL CHECK (provider IN ('toss', 'demo')),
  status          TEXT NOT NULL DEFAULT 'READY' CHECK (status IN ('READY', 'DONE', 'FAILED', 'ABORTED', 'CANCELED', 'PARTIAL_CANCELED')),
  payment_key     TEXT UNIQUE,
  method          TEXT,
  approved_at     TIMESTAMPTZ,
  receipt_url     TEXT,
  fail_code       TEXT,
  fail_message    TEXT,
  download_token_hash TEXT,
  download_expires_at TIMESTAMPTZ,
  downloads       INT NOT NULL DEFAULT 0,
  canceled_at     TIMESTAMPTZ,
  cancel_reason   TEXT,
  cancel_amount   INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  retain_until    DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Seoul')::date + INTERVAL '5 years')::date  -- 전자상거래법: 대금결제 기록 5년
);
CREATE INDEX report_orders_created ON report_orders (created_at);

-- ── admin 2-step login (TOTP, RFC 6238) ────────────────────────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret_enc TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;
