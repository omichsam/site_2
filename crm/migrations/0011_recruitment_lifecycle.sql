-- The whole recruitment lifecycle: vacancy approval (with an "Approved" state before publishing),
-- richer vacancies, candidate profiles, screening and shortlisting, interview rounds with
-- per-interviewer scorecards, reference checks, document checks, offers and onboarding.
PRAGMA defer_foreign_keys = on;

-- ---------- vacancies ----------
-- Rebuilt to add the "approved" status (approved, not yet on the website).
-- job_form_versions is copied aside first: dropping jobs would otherwise delete it (ON DELETE CASCADE).
CREATE TABLE job_form_versions_keep AS SELECT * FROM job_form_versions;

CREATE TABLE jobs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  ref TEXT,
  title TEXT NOT NULL,
  field TEXT,
  department TEXT,
  location TEXT,
  work_mode TEXT,
  employment_type TEXT,
  salary TEXT,
  currency TEXT,
  salary_min INTEGER,
  salary_max INTEGER,
  salary_period TEXT,
  show_salary INTEGER NOT NULL DEFAULT 0,
  openings INTEGER,
  summary TEXT,
  description TEXT,
  responsibilities TEXT,
  qualifications TEXT,
  education TEXT,
  certifications TEXT,
  skills TEXT,
  benefits TEXT,
  reporting_line TEXT,
  experience TEXT,
  competencies TEXT,
  -- JSON: interview scorecard criteria (labels)
  criteria TEXT,
  -- JSON: screening criteria [{ label, kind: must|rating }]
  screening TEXT,
  -- JSON: documents applicants must provide, e.g. ["National ID", "Academic certificates"]
  required_docs TEXT,
  form_std INTEGER NOT NULL DEFAULT 1,
  form_version INTEGER NOT NULL DEFAULT 0,
  questions TEXT,
  form_fields TEXT,
  hiring_manager TEXT,
  recruiter TEXT,
  opening_date TEXT,
  closing_date TEXT,
  interview_from TEXT,
  interview_to TEXT,
  requested_by TEXT,
  request_reason TEXT,
  budget TEXT,
  approver TEXT,
  approval_note TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'open', 'paused', 'closed')),
  -- When closed: filled | partly | not_filled | cancelled
  outcome TEXT,
  close_note TEXT,
  closed_at TEXT,
  published_at TEXT,
  submitted_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO jobs_new (id, slug, title, field, department, location, work_mode, employment_type, salary, openings, summary, description, responsibilities,
    qualifications, skills, benefits, reporting_line, experience, competencies, criteria, form_std, form_version, questions, form_fields, closing_date, status,
    published_at, approved_by, approved_at, created_by, requested_by, created_at, updated_at, closed_at)
  SELECT id, slug, title, field, department, location, work_mode, employment_type, salary, openings, summary, description, responsibilities,
    qualifications, skills, benefits, reporting_line, experience, competencies, criteria, form_std, form_version, questions, form_fields, closing_date, status,
    published_at, approved_by, approved_at, created_by, created_by, created_at, updated_at, CASE WHEN status = 'closed' THEN updated_at END FROM jobs;
DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;
CREATE INDEX jobs_status ON jobs(status, published_at DESC);
-- Reference numbers for existing vacancies: VAC-<year>-<id>.
UPDATE jobs SET ref = 'VAC-' || substr(created_at, 1, 4) || '-' || printf('%03d', id) WHERE ref IS NULL;
CREATE UNIQUE INDEX jobs_ref ON jobs(ref);

INSERT INTO job_form_versions (id, job_id, version, form, created_by, created_at)
  SELECT id, job_id, version, form, created_by, created_at FROM job_form_versions_keep WHERE id NOT IN (SELECT id FROM job_form_versions);
DROP TABLE job_form_versions_keep;

-- ---------- applications ----------
-- Where the application came from: Company website, Referral, LinkedIn, …
ALTER TABLE enquiries ADD COLUMN source TEXT;
-- Screening: the officer assigned, each criterion's result, the decision and why.
ALTER TABLE enquiries ADD COLUMN screener TEXT;
ALTER TABLE enquiries ADD COLUMN screening TEXT;
ALTER TABLE enquiries ADD COLUMN screen_score REAL;
ALTER TABLE enquiries ADD COLUMN screen_musts TEXT;
ALTER TABLE enquiries ADD COLUMN screen_decision TEXT;
ALTER TABLE enquiries ADD COLUMN screen_reason TEXT;
ALTER TABLE enquiries ADD COLUMN screened_by TEXT;
ALTER TABLE enquiries ADD COLUMN screened_at TEXT;
-- Document verification: JSON [{ name, status: missing|received|verified|rejected, note, by, at }]
ALTER TABLE enquiries ADD COLUMN documents TEXT;
-- When the "not successful" email went out.
ALTER TABLE enquiries ADD COLUMN regret_sent_at TEXT;
UPDATE enquiries SET source = 'Company website' WHERE form = 'cv' AND source IS NULL;

-- ---------- candidates (a person; their applications are enquiries) ----------
CREATE TABLE candidates (
  contact_id INTEGER PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
  location TEXT,
  education TEXT,
  experience TEXT,
  skills TEXT,
  certifications TEXT,
  linkedin TEXT,
  portfolio TEXT,
  summary TEXT,
  -- Kept in the talent pool for future vacancies.
  pool INTEGER NOT NULL DEFAULT 0,
  pool_note TEXT,
  pool_added_by TEXT,
  pool_added_at TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX candidates_pool ON candidates(pool);

-- ---------- interviews: tasks of kind interview / assessment gain recruitment details ----------
-- round: screening | technical | panel | final | assessment (Settings → Recruitment)
ALTER TABLE tasks ADD COLUMN round TEXT;
-- format: physical | virtual | phone
ALTER TABLE tasks ADD COLUMN format TEXT;
ALTER TABLE tasks ADD COLUMN meeting_link TEXT;
-- JSON: names of the interview panel (the assignee leads it)
ALTER TABLE tasks ADD COLUMN panel TEXT;
ALTER TABLE tasks ADD COLUMN questions TEXT;
-- attended | no_show | cancelled
ALTER TABLE tasks ADD COLUMN attendance TEXT;
CREATE INDEX tasks_due ON tasks(kind, due_on);

-- Each interviewer's scorecard for one interview, submitted independently.
CREATE TABLE interview_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  scores TEXT NOT NULL,
  recommendation TEXT CHECK (recommendation IN ('strong_yes', 'yes', 'maybe', 'no')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (task_id, author)
);

-- ---------- reference checks ----------
CREATE TABLE reference_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  organisation TEXT,
  relationship TEXT,
  phone TEXT,
  email TEXT,
  -- pending | contacted | received | unable
  status TEXT NOT NULL DEFAULT 'pending',
  -- positive | neutral | concerns
  outcome TEXT,
  notes TEXT,
  checked_by TEXT,
  checked_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX reference_checks_enquiry ON reference_checks(enquiry_id);

-- ---------- selection, offers and onboarding ----------
CREATE TABLE offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  job_id INTEGER REFERENCES jobs(id),
  -- selection | approval | prepared | sent | accepted | declined | withdrawn
  status TEXT NOT NULL DEFAULT 'selection',
  position TEXT,
  salary INTEGER,
  currency TEXT,
  salary_period TEXT,
  start_date TEXT,
  expiry_date TEXT,
  recommendation TEXT,
  recommended_by TEXT,
  approver TEXT,
  approved_by TEXT,
  approved_at TEXT,
  approval_note TEXT,
  letter TEXT,
  sent_at TEXT,
  responded_at TEXT,
  response_note TEXT,
  -- JSON [{ item, done, by, at, note }]
  onboarding TEXT,
  completed_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX offers_enquiry ON offers(enquiry_id);
CREATE INDEX offers_status ON offers(status);

-- Offers show salaries: a separate permission, given to roles that can approve vacancies.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'recruit.offers') WHERE permissions LIKE '%jobs.publish%' AND permissions NOT LIKE '%recruit.offers%';

PRAGMA defer_foreign_keys = off;
