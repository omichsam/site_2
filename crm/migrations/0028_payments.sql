-- Payments: invoices to employers (plan subscriptions and placement fees) and the payments made
-- against them, by M-Pesa (Daraja STK push), card (Paystack) or recorded by hand (bank transfer, cheque).

CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT UNIQUE,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  -- plan | placement | other
  kind TEXT NOT NULL DEFAULT 'other',
  description TEXT NOT NULL,
  -- For plan invoices: the plan and how many months it pays for.
  plan TEXT,
  months INTEGER,
  -- For placement invoices: the hired application.
  enquiry_id INTEGER REFERENCES enquiries(id),
  -- Whole currency units (KES has no cents in practice). Tax included in amount; tax is the part that is tax.
  amount INTEGER NOT NULL,
  tax INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'KES',
  -- draft | open | paid | void
  status TEXT NOT NULL DEFAULT 'draft',
  due_on TEXT,
  note TEXT,
  created_by TEXT,
  sent_at TEXT,
  paid_at TEXT,
  voided_at TEXT,
  void_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX invoices_company ON invoices(company_id, status);
CREATE INDEX invoices_status ON invoices(status, due_on);
CREATE UNIQUE INDEX invoices_placement ON invoices(enquiry_id) WHERE enquiry_id IS NOT NULL AND status != 'void';

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  -- mpesa | card | manual
  method TEXT NOT NULL,
  -- Our reference, sent to the provider (Paystack reference; M-Pesa account reference).
  reference TEXT NOT NULL UNIQUE,
  -- The provider's own reference: M-Pesa receipt number, Paystack transaction id, or the bank reference.
  receipt TEXT,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'KES',
  -- pending | paid | failed
  status TEXT NOT NULL DEFAULT 'pending',
  phone TEXT,
  -- M-Pesa: CheckoutRequestID, and the secret in the callback address.
  checkout_id TEXT,
  callback_token TEXT,
  failure TEXT,
  -- Who started it: an employer's portal account, or a team member (manual).
  account_id INTEGER,
  recorded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  paid_at TEXT
);
CREATE INDEX payments_invoice ON payments(invoice_id);
CREATE INDEX payments_checkout ON payments(checkout_id);
CREATE INDEX payments_paid ON payments(status, paid_at);
