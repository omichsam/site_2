-- Calendar sync: a private feed address per person (team member or employer account).
CREATE TABLE IF NOT EXISTS calendar_feeds (
  token TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL, -- 'user' (the team) or 'portal' (an employer's account)
  owner_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS calendar_feeds_owner ON calendar_feeds(owner_kind, owner_id);
-- Feeds read a person's interviews by date.
CREATE INDEX IF NOT EXISTS tasks_kind_due ON tasks(kind, due_on);
