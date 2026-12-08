-- How people apply to a vacancy (Post a job → How people apply), in both portals.
-- apply_method: NULL (through this portal, the default) | 'link' (the employer's own page or system) | 'email'
ALTER TABLE jobs ADD COLUMN apply_method TEXT;
-- The page where people apply, when apply_method = 'link'.
ALTER TABLE jobs ADD COLUMN apply_url TEXT;
-- Where applications are emailed, when apply_method = 'email'.
ALTER TABLE jobs ADD COLUMN apply_email TEXT;
-- Through the portal: how the CV is given. NULL (a file) | 'link' (LinkedIn, Google Drive…) | 'either'
ALTER TABLE jobs ADD COLUMN apply_cv TEXT;
-- Through the portal: a copy of each application, with the CV, to this address.
ALTER TABLE jobs ADD COLUMN apply_forward TEXT;
-- Through the portal: each application sent as JSON to the employer's own system (https).
ALTER TABLE jobs ADD COLUMN apply_hook TEXT;
