-- Employer alerts waiting for a person's daily or weekly summary, or for their quiet hours to end
-- (employer-mail.ts). One row per person and alert, deleted once sent. An application or vacancy that is
-- deleted takes its waiting alerts with it.
CREATE TABLE employer_mail_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES portal_accounts(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  enquiry_id INTEGER REFERENCES enquiries(id) ON DELETE CASCADE,
  job_id INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  lead TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- Set while an email is being sent, so two runs never send the same alert twice.
  claim TEXT,
  claimed_at TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  retry_at TEXT
);
CREATE INDEX employer_mail_queue_account ON employer_mail_queue (account_id, claim);
CREATE INDEX employer_mail_queue_enquiry ON employer_mail_queue (enquiry_id);
CREATE INDEX employer_mail_queue_job ON employer_mail_queue (job_id);
