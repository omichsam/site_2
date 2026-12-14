-- Two-step sign-in for the team: a code from an authenticator app after the password.

-- The authenticator key, encrypted with SETTINGS_KEY. totp_pending holds a new key until its first code is confirmed.
ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_pending TEXT;
-- When two-step sign-in was turned on (NULL: off).
ALTER TABLE users ADD COLUMN totp_at TEXT;
-- The last 30-second step a code was accepted for, so the same code can't be used twice.
ALTER TABLE users ADD COLUMN totp_last INTEGER;
-- JSON list of SHA-256 hashes of the unused recovery codes.
ALTER TABLE users ADD COLUMN recovery_codes TEXT;

-- Between the password and the code: a short-lived ticket, never a session.
CREATE TABLE login_tickets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0
);
