-- Employers can create a client portal account themselves. Until the team links it to a company
-- (company_id stays NULL) it is "pending": they can only send their company details and wait.
-- signup: JSON { company, website, phone, jobTitle, size, needs }; signup_at: when they sent it.
ALTER TABLE portal_accounts ADD COLUMN signup TEXT;
ALTER TABLE portal_accounts ADD COLUMN signup_at TEXT;
CREATE INDEX portal_accounts_pending ON portal_accounts(kind, signup_at) WHERE company_id IS NULL;

-- Sign up with a username and password, confirmed by a link in an email. Until the link is opened
-- the details (password as a hash only) wait in portal_links.data.
ALTER TABLE portal_accounts ADD COLUMN username TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX portal_accounts_username ON portal_accounts(kind, username) WHERE username IS NOT NULL;
ALTER TABLE portal_links ADD COLUMN data TEXT;
