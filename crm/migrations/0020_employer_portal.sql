-- The employer portal as a recruiting tool.
-- What a client company sees: 'shortlist' (only candidates the team shares, the default) or
-- 'full' (every applicant on their vacancies, with contact details). Set per company by the team.
ALTER TABLE companies ADD COLUMN portal_access TEXT NOT NULL DEFAULT 'shortlist';
-- People at a client: 'manager' (moves candidates, notes, interviews, posts jobs, invites
-- colleagues) or 'viewer' (looks only).
ALTER TABLE portal_accounts ADD COLUMN client_role TEXT NOT NULL DEFAULT 'manager';
-- The employer's own pipeline for a candidate: shortlisted, interview, offer, hired, declined.
-- Separate from the team's recruitment stage, so the employer never changes the team's process.
ALTER TABLE enquiries ADD COLUMN client_stage TEXT;
ALTER TABLE enquiries ADD COLUMN client_stage_at TEXT;
-- Notes and 1–5 ratings by people at the client, seen by their colleagues and by the team.
CREATE TABLE client_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  account_id INTEGER,
  author TEXT NOT NULL,
  note TEXT,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX client_notes_enquiry ON client_notes(enquiry_id, created_at DESC);
