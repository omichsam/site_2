-- More ways to sign in to the applicant account and the client portal (src/portals.ts):
-- a one-click link in the code email, an optional password for applicants, and
-- Google / LinkedIn (matched by verified email address; nothing extra is stored for them).

-- Applicants may set a password (PBKDF2, like staff passwords). Clients keep codes and links.
ALTER TABLE portal_accounts ADD COLUMN password_hash TEXT;
ALTER TABLE portal_accounts ADD COLUMN password_salt TEXT;
ALTER TABLE portal_accounts ADD COLUMN password_iterations INTEGER;
ALTER TABLE portal_accounts ADD COLUMN password_set_at TEXT;

-- One-click sign-in links sent with each code. Only a hash of the token is kept; each works once.
CREATE TABLE portal_links (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX portal_links_email ON portal_links(kind, email);
