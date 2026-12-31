-- The employer control centre (Settings → Employer & job seeker portals).
-- portal_policy: this company's own values for the employer rules, on top of the standard that every
-- employer gets: {"messages.on": {"v": false, "by": "Jane", "at": "2026-12-31T…"}}. Empty: the standard.
ALTER TABLE companies ADD COLUMN portal_policy TEXT;
-- portal_changes: who last changed each of the company's portal settings, and when:
-- {"signature": {"by": "Jane", "at": "…", "team": true}}. Changes made before this was added have no name.
ALTER TABLE companies ADD COLUMN portal_changes TEXT;
