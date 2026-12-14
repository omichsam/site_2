-- Super admin: an admin who may also give "Website developer" (person by person) and change
-- other super admins' accounts. The first admin (who set up the portal) becomes the super admin.
ALTER TABLE users ADD COLUMN super_admin INTEGER NOT NULL DEFAULT 0;
UPDATE users SET super_admin = 1 WHERE id = (SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1);
