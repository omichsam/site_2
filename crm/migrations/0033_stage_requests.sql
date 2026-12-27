-- An employer who chooses Offer or Hired asks our team for it: the application keeps its stage, and the
-- applicant sees nothing new, until our team moves it or declines (employer.ts, enquiries.ts).
-- stage_request: the employer's column ('offer' or 'hired'). Any change of stage clears all three.
ALTER TABLE enquiries ADD COLUMN stage_request TEXT;
ALTER TABLE enquiries ADD COLUMN stage_request_by TEXT;
ALTER TABLE enquiries ADD COLUMN stage_request_at TEXT;
