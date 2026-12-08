-- Portal settings: people's photos, the employer's logo and company settings (hiring inbox, signature…).
ALTER TABLE portal_accounts ADD COLUMN photo TEXT;
ALTER TABLE portal_accounts ADD COLUMN photo_at TEXT;
ALTER TABLE companies ADD COLUMN logo TEXT;
ALTER TABLE companies ADD COLUMN logo_at TEXT;
ALTER TABLE companies ADD COLUMN portal_settings TEXT;
