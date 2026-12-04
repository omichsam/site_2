-- Portal settings changed on the Settings page (email sender, alert
-- recipients, confirmation wording, signature, reply templates).
-- One row per key; the value is JSON. Missing keys use the defaults in code.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);
