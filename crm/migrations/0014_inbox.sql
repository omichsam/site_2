-- Inbox: priority levels for submissions.
-- NULL is normal; 'high' and 'urgent' are shown in the list and can be filtered and sorted on.
ALTER TABLE enquiries ADD COLUMN priority TEXT;
CREATE INDEX enquiries_priority ON enquiries(priority) WHERE priority IS NOT NULL;
-- Finding possible duplicates by phone number and the people at the same company.
CREATE INDEX IF NOT EXISTS contacts_phone ON contacts(phone) WHERE phone IS NOT NULL;
