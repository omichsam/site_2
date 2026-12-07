-- Website statistics counted by the portal, and the activity log as an audit trail.
--
-- Analytics and the audit trail are kept apart on purpose: the site_* tables hold only daily
-- totals (nothing about a visitor), the activity table keeps every single event.

-- ---------- website statistics (daily totals, Nairobi time) ----------
CREATE TABLE site_days (
  day TEXT PRIMARY KEY,
  visitors INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE site_pages (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  -- How many of the day's visitors started their visit on this page.
  entries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path)
);
-- Where visits came from: search | social | referral | direct | campaign, and the site's host.
CREATE TABLE site_sources (
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  referrer TEXT NOT NULL DEFAULT '',
  visits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, source, referrer)
);
-- Today's (and yesterday's) visitors as one-way codes, only to count each visitor once a day.
-- The code changes every day, so a visitor can't be followed from one day to the next. Pruned daily.
CREATE TABLE site_visitors (
  day TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (day, hash)
);

-- ---------- the audit trail ----------
-- submissions | communication | recruitment | contacts | website | users | security | settings | integrations
ALTER TABLE activity ADD COLUMN category TEXT;
-- success | failure
ALTER TABLE activity ADD COLUMN outcome TEXT NOT NULL DEFAULT 'success';
-- portal | api | system | website
ALTER TABLE activity ADD COLUMN source TEXT NOT NULL DEFAULT 'portal';
-- The record's own reference when it has one (AVG-1002, CV-1007, VAC-2026-004).
ALTER TABLE activity ADD COLUMN ref TEXT;
-- JSON [{ field, from, to }]: what changed.
ALTER TABLE activity ADD COLUMN changes TEXT;
ALTER TABLE activity ADD COLUMN actor_role TEXT;
-- Only for security events (sign-ins).
ALTER TABLE activity ADD COLUMN ip TEXT;

UPDATE activity SET category = CASE
  WHEN action IN ('signed in', 'signed out', 'changed password', 'sign-in failed', 'locked out', 'reset password') THEN 'security'
  WHEN entity_type = 'submission' AND action IN ('replied', 'emailed', 'sent', 'noted', 'note') THEN 'communication'
  WHEN entity_type = 'submission' THEN 'submissions'
  WHEN entity_type IN ('contact', 'company') THEN 'contacts'
  WHEN entity_type IN ('job', 'offer', 'interview', 'candidate') THEN 'recruitment'
  WHEN entity_type IN ('content', 'media', 'website') THEN 'website'
  WHEN entity_type = 'user' THEN 'users'
  WHEN entity_type = 'settings' AND (entity_id LIKE 'api-key:%' OR entity_id LIKE 'webhook:%') THEN 'integrations'
  WHEN entity_type = 'role' THEN 'users'
  ELSE 'settings' END
WHERE category IS NULL;
UPDATE activity SET source = 'system' WHERE actor = 'System';
UPDATE activity SET ref = entity_id WHERE entity_type = 'submission' AND entity_id GLOB '[A-Z]*-[0-9]*';

CREATE INDEX activity_category ON activity(category, created_at DESC);
CREATE INDEX activity_actor ON activity(actor, created_at DESC);
CREATE INDEX activity_ref ON activity(ref);

-- Append-only: entries can't be changed, and can't be deleted until they are a year old
-- (after that, only by the retention clean-up set in Settings → Data and privacy).
CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity
BEGIN
  SELECT RAISE(ABORT, 'Activity log entries cannot be changed.');
END;
CREATE TRIGGER activity_no_early_delete BEFORE DELETE ON activity
WHEN OLD.created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-365 days')
BEGIN
  SELECT RAISE(ABORT, 'Activity log entries are kept for at least a year.');
END;

-- ---------- new permissions ----------
-- Team performance: managers who already see everyone's work and the analytics.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'analytics.team')
  WHERE permissions LIKE '%"analytics.view"%' AND permissions LIKE '%"inbox.all"%' AND permissions NOT LIKE '%analytics.team%';
-- Reports and exports: everyone who sees the analytics.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'reports.export')
  WHERE permissions LIKE '%"analytics.view"%' AND permissions NOT LIKE '%reports.export%';
-- Security events and audit exports: people who manage users.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'audit.security')
  WHERE permissions LIKE '%"users.manage"%' AND permissions NOT LIKE '%audit.security%';
