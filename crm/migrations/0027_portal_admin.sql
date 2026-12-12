-- The team's control over the employer and job seeker portals.
--  - "Open as": a team member can open someone's portal as them. Their session is marked with who
--    opened it, so the portal shows a banner and the log names the team member.
--  - Pages per company: which employer portal pages one company sees, and their names, on top of
--    the defaults in Settings (JSON: { "hidden": ["reports"], "labels": { "jobs": "Roles" } }).
ALTER TABLE portal_sessions ADD COLUMN staff_id INTEGER;
ALTER TABLE portal_sessions ADD COLUMN staff_name TEXT;
ALTER TABLE companies ADD COLUMN portal_pages TEXT;
