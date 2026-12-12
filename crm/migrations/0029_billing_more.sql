-- Billing, continued: payment reminders and refunds.

-- When the employer was last reminded about an open invoice, and how many times.
ALTER TABLE invoices ADD COLUMN reminded_at TEXT;
ALTER TABLE invoices ADD COLUMN reminders INTEGER NOT NULL DEFAULT 0;

-- A refund is a payment with a negative amount that points at the payment it gives back.
ALTER TABLE payments ADD COLUMN refund_of INTEGER REFERENCES payments(id);
ALTER TABLE payments ADD COLUMN note TEXT;
CREATE INDEX IF NOT EXISTS payments_refund_of ON payments (refund_of);
