-- 010 SAFE72 (통합 메뉴 06 생존배낭 SAFE72): operator content (CMS), change history, images, user inquiries.
-- Existing tables are not changed. Content goes through draft → review → published; only published entries whose
-- publish time has passed are served to the public. Every change is kept in safe72_content_history (who, when, what)
-- and written to audit_logs.

CREATE TABLE safe72_content (
  id           BIGSERIAL PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('product', 'item', 'article', 'course', 'doc', 'question', 'rule', 'notice', 'faq', 'book', 'program', 'price', 'setting')),
  key          TEXT NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  data         JSONB NOT NULL,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'archived')),
  publish_at   TIMESTAMPTZ,                 -- scheduled publishing (NULL = immediately when published)
  created_by   TEXT,
  updated_by   TEXT,
  approved_by  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, key)
);
CREATE INDEX safe72_content_pub ON safe72_content (kind, status, publish_at);

CREATE TABLE safe72_content_history (
  id          BIGSERIAL PRIMARY KEY,
  content_id  BIGINT,
  kind        TEXT NOT NULL,
  key         TEXT NOT NULL,
  action      TEXT NOT NULL,               -- create | update | submit | approve | reject | archive | delete
  status      TEXT,
  data        JSONB,
  actor       TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX safe72_history_key ON safe72_content_history (kind, key, at DESC);

-- uploaded images (PNG / JPEG / WebP, checked by magic bytes, ≤ 2 MB). Served at /api/safe72/media/{id}.
CREATE TABLE safe72_media (
  id          TEXT PRIMARY KEY,            -- sha256 prefix (content-addressed)
  mime        TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  bytes       BYTEA NOT NULL,
  size        INTEGER NOT NULL,
  alt         TEXT,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- product / training / consulting inquiries. Contact details are stored encrypted (Fernet, SECRET_KEY) and deleted
-- with the inquiry; nothing is collected without the visitor's consent tick.
CREATE TABLE safe72_inquiries (
  id           BIGSERIAL PRIMARY KEY,
  topic        TEXT NOT NULL CHECK (topic IN ('product', 'corporate', 'education', 'consulting', 'shelter-design', 'other')),
  product      TEXT,
  name_enc     TEXT NOT NULL,
  contact_enc  TEXT NOT NULL,
  message      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'answered', 'closed')),
  consent_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
