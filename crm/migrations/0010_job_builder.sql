-- The vacancy builder: more job details, frozen application forms, templates and scorecards.

-- More about the job. criteria: JSON list of what applicants are assessed on (null: the defaults).
ALTER TABLE jobs ADD COLUMN reporting_line TEXT;
ALTER TABLE jobs ADD COLUMN experience TEXT;
ALTER TABLE jobs ADD COLUMN competencies TEXT;
ALTER TABLE jobs ADD COLUMN criteria TEXT;
-- With its own questions: also ask the company's standard questions (1) or not (0).
ALTER TABLE jobs ADD COLUMN form_std INTEGER NOT NULL DEFAULT 1;
-- The form version applicants see now (0: none frozen yet).
ALTER TABLE jobs ADD COLUMN form_version INTEGER NOT NULL DEFAULT 0;

-- A copy of the application form, taken when a vacancy is published and whenever its form
-- changes while it is live. Changing the company's standard form later leaves it as it is.
CREATE TABLE job_form_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  -- JSON: { fields, questions }
  form TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (job_id, version)
);

-- Which form version an application answered, and files sent with its questions.
ALTER TABLE enquiries ADD COLUMN form_version INTEGER;
-- JSON: [{ key, name, size, type, label }]
ALTER TABLE enquiries ADD COLUMN attachments TEXT;

-- Saved starting points: a whole vacancy, or an application form.
CREATE TABLE recruit_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('vacancy', 'form')),
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Scorecards: one per person per application. scores: JSON { criterion: 1-5 }.
CREATE TABLE evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  scores TEXT NOT NULL,
  recommendation TEXT CHECK (recommendation IN ('strong_yes', 'yes', 'maybe', 'no')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (enquiry_id, author)
);
CREATE INDEX evaluations_enquiry ON evaluations(enquiry_id);
