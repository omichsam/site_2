-- An employer's changes to a live vacancy that wait for our team's review (employer.ts, recruitment.ts).
-- pending_changes: JSON { column: new value } for the wording fields; the live advert keeps its
-- current wording until the team applies them. Practical details (closing date, positions, location,
-- how to apply) are changed at once and never wait here.
ALTER TABLE jobs ADD COLUMN pending_changes TEXT;
ALTER TABLE jobs ADD COLUMN pending_changes_at TEXT;
ALTER TABLE jobs ADD COLUMN pending_changes_by TEXT;
