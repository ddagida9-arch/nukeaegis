-- 011 newsletter & SNS communication (명령서: 뉴스레터 및 SNS 통합 커뮤니케이션).
-- • Sign-up keeps only the e-mail address (+ consent flags, time, source page). Name / country are no longer asked;
--   old rows keep theirs until unsubscribe/delete.
-- • After unsubscribe the address is wiped (email_enc / name_enc → NULL); only the keyed hash and the consent
--   history stay, so a withdrawal can be proven without keeping the address.
-- • Consent history: every consent / withdrawal with the wording version, hashed address only.
-- • Campaigns: 12 content categories as structured items, draft → approved (admin) → scheduled → sent.
-- • SNS: official channel URLs set by the admin (no URL → icon shown as "준비 중"); click counts without IP.

ALTER TABLE newsletter_subscribers ALTER COLUMN email_enc DROP NOT NULL;
ALTER TABLE newsletter_subscribers ALTER COLUMN name_enc DROP NOT NULL;
ALTER TABLE newsletter_subscribers ADD COLUMN consent_version TEXT;
ALTER TABLE newsletter_subscribers ADD COLUMN source TEXT;
ALTER TABLE newsletter_subscribers ADD COLUMN marketing_withdrawn_at TIMESTAMPTZ;

CREATE TABLE newsletter_consent_events (
  id              BIGSERIAL PRIMARY KEY,
  at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  day             DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::date,
  email_hash      TEXT NOT NULL,
  event           TEXT NOT NULL CHECK (event IN ('signup', 'privacy_consent', 'marketing_consent', 'confirm', 'unsubscribe',
                                                 'marketing_withdraw', 'delete')),
  consent_version TEXT,
  source          TEXT
);
CREATE INDEX newsletter_consent_events_day ON newsletter_consent_events (day, event);
CREATE INDEX newsletter_consent_events_hash ON newsletter_consent_events (email_hash);

ALTER TABLE newsletter_campaigns ADD COLUMN status TEXT NOT NULL DEFAULT 'sent'
  CHECK (status IN ('draft', 'approved', 'sending', 'sent', 'canceled'));
ALTER TABLE newsletter_campaigns ADD COLUMN items JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE newsletter_campaigns ADD COLUMN intro TEXT NOT NULL DEFAULT '';
ALTER TABLE newsletter_campaigns ADD COLUMN scheduled_at TIMESTAMPTZ;
ALTER TABLE newsletter_campaigns ADD COLUMN approved_by TEXT;
ALTER TABLE newsletter_campaigns ADD COLUMN approved_at TIMESTAMPTZ;
ALTER TABLE newsletter_campaigns ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX newsletter_campaigns_due ON newsletter_campaigns (status, scheduled_at);

CREATE TABLE site_settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  TEXT
);

CREATE TABLE sns_clicks (
  id       BIGSERIAL PRIMARY KEY,
  at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  day      DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::date,
  channel  TEXT NOT NULL CHECK (channel IN ('newsletter', 'kakao', 'youtube', 'instagram', 'tiktok')),
  place    TEXT NOT NULL DEFAULT 'header' CHECK (place IN ('header', 'footer', 'menu', 'modal'))
);
CREATE INDEX sns_clicks_day ON sns_clicks (day, channel);
