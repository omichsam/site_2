-- A complete applicant tracking system on top of the recruitment lifecycle:
--  - each application gets a private link for the applicant (status, documents, interview times, the offer, withdraw)
--  - knock-out questions, the time spent in each stage, candidate consent and retention,
--    what was read from the CV, and interview times candidates can book themselves.

-- ---------- applications ----------
-- The applicant's private link: <portal>/my-application#<token>.
ALTER TABLE enquiries ADD COLUMN applicant_token TEXT;
UPDATE enquiries SET applicant_token = lower(hex(randomblob(16))) WHERE form = 'cv' AND applicant_token IS NULL;
CREATE UNIQUE INDEX enquiries_applicant_token ON enquiries(applicant_token);
-- Knock-out questions the applicant did not meet: JSON ["Do you hold a valid driving licence?"].
ALTER TABLE enquiries ADD COLUMN knockouts TEXT;
-- The applicant withdrew (from their link, or recorded by the team).
ALTER TABLE enquiries ADD COLUMN withdrawn_at TEXT;
ALTER TABLE enquiries ADD COLUMN withdraw_reason TEXT;

-- Every stage an application entered, and when: time in each stage, and where candidates drop out.
CREATE TABLE stage_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  by TEXT
);
CREATE INDEX stage_history_enquiry ON stage_history(enquiry_id, entered_at);
CREATE INDEX stage_history_stage ON stage_history(stage, entered_at);
-- What is known so far: everyone applied when they sent the form; the current stage since the last change.
INSERT INTO stage_history (enquiry_id, stage, entered_at, by)
  SELECT id, 'applied', created_at, 'System' FROM enquiries WHERE form = 'cv';
INSERT INTO stage_history (enquiry_id, stage, entered_at, by)
  SELECT id, stage, updated_at, 'System' FROM enquiries WHERE form = 'cv' AND stage IS NOT NULL AND stage <> 'applied';

-- ---------- candidates: consent, retention, the CV's contents ----------
-- Agreed to be kept for future vacancies (the talent pool), and when.
ALTER TABLE candidates ADD COLUMN pool_consent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE candidates ADD COLUMN consent_at TEXT;
-- Data is deleted after this date unless the candidate renews or has an open application.
ALTER TABLE candidates ADD COLUMN keep_until TEXT;
ALTER TABLE candidates ADD COLUMN renewal_sent_at TEXT;
-- The candidate asked (from their link) for their data to be deleted.
ALTER TABLE candidates ADD COLUMN erase_requested_at TEXT;
-- The CV's text, for searching, and where the profile was filled in from.
ALTER TABLE candidates ADD COLUMN cv_text TEXT;
ALTER TABLE candidates ADD COLUMN cv_read_at TEXT;
ALTER TABLE candidates ADD COLUMN cv_read_from TEXT;
CREATE INDEX candidates_keep ON candidates(keep_until);

-- ---------- interview times candidates book themselves ----------
CREATE TABLE interview_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Slots offered together (one invitation) share a batch.
  batch TEXT NOT NULL,
  job_id INTEGER REFERENCES jobs(id),
  round TEXT,
  kind TEXT NOT NULL DEFAULT 'interview',
  format TEXT,
  location TEXT,
  meeting_link TEXT,
  lead TEXT,
  panel TEXT,
  starts_on TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 45,
  enquiry_id INTEGER REFERENCES enquiries(id) ON DELETE SET NULL,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  booked_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX interview_slots_batch ON interview_slots(batch, starts_on, starts_at);
CREATE INDEX interview_slots_job ON interview_slots(job_id, starts_on);
-- Who was invited to choose a time from a batch.
CREATE TABLE slot_invites (
  batch TEXT NOT NULL,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  invited_by TEXT,
  invited_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (batch, enquiry_id)
);

-- ---------- permission: candidate data requests ----------
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'recruit.privacy')
  WHERE (permissions LIKE '%"users.manage"%' OR permissions LIKE '%"settings.manage"%') AND permissions NOT LIKE '%recruit.privacy%';
