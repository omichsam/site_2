-- Two demo accounts for trying the portals (one applicant, one employer). They start switched off
-- and without a password; an admin turns them on (Settings → Demo accounts), which sets a fresh
-- password. A demo account can't change anything: every write is refused, nothing is emailed or
-- logged, and the employer sees made-up sample data, never a real company's.
ALTER TABLE portal_accounts ADD COLUMN demo INTEGER NOT NULL DEFAULT 0;
INSERT OR IGNORE INTO portal_accounts (kind, email, name, username, status, demo) VALUES
  ('applicant', 'demo.applicant@demo.invalid', 'Demo Applicant', 'demo.applicant', 'disabled', 1),
  ('client', 'demo.employer@demo.invalid', 'Demo Employer', 'demo.employer', 'disabled', 1);
