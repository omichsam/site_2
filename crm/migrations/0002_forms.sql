-- Every website form lands in `enquiries`: the Contact form (form = 'enquiry')
-- and the Careers CV form (form = 'cv'). Answers that only one form asks for
-- are kept as JSON in `details`; an uploaded CV is stored in R2 under cv_key.
ALTER TABLE enquiries ADD COLUMN form TEXT NOT NULL DEFAULT 'enquiry';
ALTER TABLE enquiries ADD COLUMN details TEXT;
ALTER TABLE enquiries ADD COLUMN cv_key TEXT;
ALTER TABLE enquiries ADD COLUMN cv_name TEXT;
ALTER TABLE enquiries ADD COLUMN cv_size INTEGER;
ALTER TABLE enquiries ADD COLUMN cv_type TEXT;
CREATE INDEX enquiries_form ON enquiries(form, created_at DESC);
