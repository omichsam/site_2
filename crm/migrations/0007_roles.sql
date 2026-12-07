-- Roles with chosen permissions, more about each user, and session details.
-- The users table is rebuilt to drop the old CHECK (role IN ('admin', 'staff')),
-- so custom roles can be used.
PRAGMA defer_foreign_keys = on;

CREATE TABLE roles (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description TEXT NOT NULL DEFAULT '',
  -- JSON array of permission keys (see src/permissions.ts). Ignored for admin.
  permissions TEXT NOT NULL DEFAULT '[]',
  builtin INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 50,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO roles (key, name, description, permissions, builtin, sort) VALUES
  ('admin', 'Admin', 'Everything, including users, roles and settings.', '[]', 1, 0),
  ('manager', 'Manager', 'Runs the team: every submission, reports and the website. No users or settings.',
    '["inbox.contact","inbox.cv","inbox.all","inbox.edit","inbox.reply","inbox.note","inbox.bulk","inbox.cv_download","inbox.export","contacts.view","contacts.edit","contacts.delete","jobs.view","jobs.manage","analytics.view","activity.view","website.edit","website.publish","media.manage"]', 1, 10),
  ('staff', 'Staff', 'Handles forms and replies, edits website drafts.',
    '["inbox.contact","inbox.cv","inbox.all","inbox.edit","inbox.reply","inbox.note","inbox.bulk","inbox.cv_download","inbox.export","contacts.view","contacts.edit","jobs.view","jobs.manage","analytics.view","activity.view","website.edit","media.manage"]', 1, 20),
  ('recruiter', 'Recruiter', 'CVs, applications and jobs only.',
    '["inbox.cv","inbox.all","inbox.edit","inbox.reply","inbox.note","inbox.cv_download","contacts.view","jobs.view","jobs.manage"]', 1, 30),
  ('editor', 'Website editor', 'Website content and images only.',
    '["website.edit","website.publish","media.manage"]', 1, 40),
  ('viewer', 'Viewer', 'Can look, can’t change anything.',
    '["inbox.contact","inbox.cv","inbox.all","contacts.view","jobs.view","analytics.view"]', 1, 45);

CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  password_hash TEXT,
  password_salt TEXT,
  password_iterations INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  password_changed_at TEXT,
  last_login_at TEXT,
  job_title TEXT,
  phone TEXT,
  notes TEXT,
  -- JSON { "permission": true | false }: exceptions to the role for this person.
  permissions TEXT,
  -- JSON: this person's own preferences (start page, emails, density).
  prefs TEXT,
  -- Last day the account works (for temporary staff). NULL: no end date.
  expires_on TEXT
);
INSERT INTO users_new (id, email, name, role, password_hash, password_salt, password_iterations, active, created_at, password_changed_at, last_login_at)
  SELECT id, email, name, role, password_hash, password_salt, password_iterations, active, created_at, password_changed_at, last_login_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
ALTER TABLE sessions ADD COLUMN ip TEXT;

PRAGMA defer_foreign_keys = off;
