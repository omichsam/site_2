-- Vacancies an employer is still writing in the hiring portal. Kept apart from jobs, so our team
-- only sees a vacancy once the employer sends it for review.
CREATE TABLE client_job_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  account_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  title TEXT,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX client_job_drafts_company ON client_job_drafts(company_id, updated_at DESC);
