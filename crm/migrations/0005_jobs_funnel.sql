-- Job postings managed in the portal and shown on the website's Careers page.
-- status: draft (not public) → open (public, accepting applications) → closed.
CREATE TABLE jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  field TEXT,
  location TEXT,
  employment_type TEXT,
  summary TEXT,
  description TEXT,
  closing_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  published_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX jobs_status ON jobs(status, published_at DESC);

-- An application through the CV form can name the job it is for.
ALTER TABLE enquiries ADD COLUMN job_id INTEGER REFERENCES jobs(id);
CREATE INDEX enquiries_job ON enquiries(job_id);

-- Form funnel: daily counts of views, starts and sends per form and page.
-- Counts only; nothing about the visitor is stored.
CREATE TABLE form_events (
  day TEXT NOT NULL,
  form TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('view', 'start', 'submit')),
  page TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, form, type, page)
);
