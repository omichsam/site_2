-- The employer portal pages through many applicants a vacancy: look-ups by candidate.
CREATE INDEX IF NOT EXISTS interview_slots_enquiry ON interview_slots(enquiry_id) WHERE enquiry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS slot_invites_enquiry ON slot_invites(enquiry_id);
CREATE INDEX IF NOT EXISTS enquiries_job_stage ON enquiries(job_id, client_stage);
