-- Website content edited in the portal (Website section). One row per part of
-- the site: settings, company, copy.home, services, articles, pages…
-- draft: the version being edited (NULL when nothing is waiting).
-- published: what the website is built from (NULL means the site's built-in text).
CREATE TABLE content_docs (
  key TEXT PRIMARY KEY,
  draft TEXT,
  draft_updated_at TEXT,
  draft_updated_by TEXT,
  published TEXT,
  published_at TEXT,
  published_by TEXT
);

-- Every save, publish and reset, so any earlier version can be brought back.
CREATE TABLE content_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('save', 'publish', 'reset', 'restore', 'discard')),
  data TEXT,
  author TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX content_revisions_key ON content_revisions(key, id DESC);

-- Images uploaded for the website. Stored in R2 when it is bound, otherwise in
-- the database (images are resized in the browser first, so they stay small).
CREATE TABLE media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  storage TEXT NOT NULL CHECK (storage IN ('r2', 'db')),
  data BLOB,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Requests to rebuild the website after publishing.
CREATE TABLE deploys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requested_by TEXT,
  status TEXT NOT NULL CHECK (status IN ('started', 'failed', 'manual')),
  message TEXT,
  parts TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Who did what, and when, across the portal.
CREATE TABLE activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX activity_created ON activity(created_at DESC);
CREATE INDEX activity_entity ON activity(entity_type, entity_id, created_at DESC);

-- Organisations, linked to the people who wrote from them.
CREATE TABLE companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  website TEXT,
  industry TEXT,
  phone TEXT,
  location TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
ALTER TABLE contacts ADD COLUMN company_id INTEGER REFERENCES companies(id);
ALTER TABLE contacts ADD COLUMN job_title TEXT;
ALTER TABLE contacts ADD COLUMN notes TEXT;
ALTER TABLE contacts ADD COLUMN tags TEXT;
CREATE INDEX contacts_company ON contacts(company_id);

-- A company for every organisation named on a form so far.
INSERT OR IGNORE INTO companies (name)
  SELECT DISTINCT trim(organisation) FROM contacts WHERE organisation IS NOT NULL AND trim(organisation) != '';
UPDATE contacts SET company_id = (SELECT id FROM companies WHERE companies.name = trim(contacts.organisation) COLLATE NOCASE)
  WHERE organisation IS NOT NULL AND trim(organisation) != '';
