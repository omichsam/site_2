-- Recruitment, tasks, notifications.
-- Jobs gain full descriptions, screening questions, an application form and two
-- new states: pending (waiting for approval) and paused (hidden, not accepting).
-- "open" still means published, so the website and API keep working.
PRAGMA defer_foreign_keys = on;

CREATE TABLE jobs_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  field TEXT,
  department TEXT,
  location TEXT,
  work_mode TEXT,
  employment_type TEXT,
  salary TEXT,
  openings INTEGER,
  summary TEXT,
  description TEXT,
  responsibilities TEXT,
  qualifications TEXT,
  skills TEXT,
  benefits TEXT,
  -- JSON: [{ id, label, type: text|long|yesno|choice|number, options[], required, preferred }]
  questions TEXT,
  -- JSON: { phone, location, linkedin, salary, notice, coverLetter: required|optional|hidden; cv: required|optional }
  form_fields TEXT,
  closing_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'open', 'paused', 'closed')),
  published_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO jobs_new (id, slug, title, field, location, employment_type, summary, description, closing_date, status, published_at, created_by, created_at, updated_at)
  SELECT id, slug, title, field, location, employment_type, summary, description, closing_date, status, published_at, created_by, created_at, updated_at FROM jobs;
DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;
CREATE INDEX jobs_status ON jobs(status, published_at DESC);

-- Applications: a recruitment stage (Settings → Recruitment) on top of the status,
-- and a 1–5 rating. The status keeps following the stage, so reports stay correct.
ALTER TABLE enquiries ADD COLUMN stage TEXT;
ALTER TABLE enquiries ADD COLUMN rating INTEGER;
CREATE INDEX enquiries_stage ON enquiries(form, stage);

-- Tasks: to-dos, calls, interviews and assessments, linked to any record.
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'call', 'meeting', 'interview', 'assessment')),
  due_on TEXT,
  due_time TEXT,
  location TEXT,
  notes TEXT,
  assignee TEXT,
  enquiry_id INTEGER REFERENCES enquiries(id),
  contact_id INTEGER REFERENCES contacts(id),
  company_id INTEGER REFERENCES companies(id),
  job_id INTEGER REFERENCES jobs(id),
  done_at TEXT,
  done_by TEXT,
  outcome TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX tasks_assignee ON tasks(assignee, done_at, due_on);
CREATE INDEX tasks_enquiry ON tasks(enquiry_id);
CREATE INDEX tasks_contact ON tasks(contact_id);

-- The notification centre: one row per person per event.
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX notifications_user ON notifications(user_id, read_at, id DESC);

-- New permissions for the built-in roles: approving vacancies and seeing everyone's tasks.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'jobs.publish') WHERE key IN ('manager', 'recruiter') AND permissions NOT LIKE '%jobs.publish%';
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'tasks.all') WHERE key = 'manager' AND permissions NOT LIKE '%tasks.all%';

PRAGMA defer_foreign_keys = off;
