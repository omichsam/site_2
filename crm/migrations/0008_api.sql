-- The portal's API for other systems: keys, and webhooks that tell other
-- systems when something happens (Settings → Integrations).

-- Keys for /api/v1. Only a SHA-256 hash of each key is stored; the key itself
-- is shown once, when it is created.
CREATE TABLE api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  -- The first characters of the key, to recognise it ("avk_1a2b3c4d…").
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  -- JSON array of scopes, e.g. ["submissions:read"].
  scopes TEXT NOT NULL DEFAULT '[]',
  -- Optional: only these IP addresses may use the key (JSON array). Empty: any.
  allowed_ips TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT,
  last_used_at TEXT,
  last_used_ip TEXT,
  uses INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  revoked_by TEXT
);

-- Addresses that receive a signed POST when something happens.
CREATE TABLE webhooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  -- JSON array of event names, e.g. ["submission.created"].
  events TEXT NOT NULL DEFAULT '[]',
  -- The signing secret, encrypted like the email passwords.
  secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_status INTEGER,
  last_error TEXT,
  last_at TEXT,
  failures INTEGER NOT NULL DEFAULT 0
);

-- The latest deliveries of each webhook (older ones are removed daily).
CREATE TABLE webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  status INTEGER,
  ok INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  ms INTEGER,
  payload TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX webhook_deliveries_hook ON webhook_deliveries(webhook_id, id DESC);
