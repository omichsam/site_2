-- Applicant accounts and the client (employer) portal, and file storage without R2.

-- ---------- Files kept in the database when the R2 bucket isn't bound (src/blobs.ts) ----------
CREATE TABLE blobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  type TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE blob_parts (
  blob_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  data BLOB,
  PRIMARY KEY (blob_id, n)
);

-- ---------- Accounts for people outside the team ----------
-- applicant: anyone who signs in with their email; linked to their contact record.
-- client: people at a client company, invited by the team; they see only their company's vacancies.
CREATE TABLE portal_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('applicant', 'client')),
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT,
  contact_id INTEGER,
  company_id INTEGER,
  job_title TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  -- applicant: JSON { alerts: { on, fields: [], words } }
  prefs TEXT,
  alerts_sent_at TEXT,
  invited_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT,
  UNIQUE (kind, email)
);
CREATE INDEX portal_accounts_company ON portal_accounts(company_id);
CREATE INDEX portal_accounts_contact ON portal_accounts(contact_id);

-- One-time sign-in codes sent by email (only a hash is kept).
CREATE TABLE portal_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX portal_codes_email ON portal_codes(kind, email);

CREATE TABLE portal_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX portal_sessions_account ON portal_sessions(account_id);

-- The CV an applicant keeps in their account, used when they apply.
ALTER TABLE candidates ADD COLUMN profile_cv_key TEXT;
ALTER TABLE candidates ADD COLUMN profile_cv_name TEXT;
ALTER TABLE candidates ADD COLUMN profile_cv_type TEXT;
ALTER TABLE candidates ADD COLUMN profile_cv_size INTEGER;
ALTER TABLE candidates ADD COLUMN profile_cv_at TEXT;

-- ---------- Client employers ----------
-- The client company a vacancy is filled for (NULL: Avenyra's own, or not linked).
ALTER TABLE jobs ADD COLUMN client_company_id INTEGER;
CREATE INDEX jobs_client ON jobs(client_company_id);
-- An application the team has shared with the client, and whether its CV is shared too.
ALTER TABLE enquiries ADD COLUMN client_shared_at TEXT;
ALTER TABLE enquiries ADD COLUMN client_shared_by TEXT;
ALTER TABLE enquiries ADD COLUMN client_cv INTEGER NOT NULL DEFAULT 0;
-- What the client thinks of a shared candidate.
CREATE TABLE client_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL,
  account_id INTEGER,
  author TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('interview', 'maybe', 'decline')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX client_feedback_enquiry ON client_feedback(enquiry_id, created_at DESC);
