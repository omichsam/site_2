-- People who have contacted Avenyra Global, one row per email address.
CREATE TABLE contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  phone TEXT,
  organisation TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One row per Contact form submission. ref is shown to the visitor (AVG-1042).
CREATE TABLE enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id),
  enquiry_type TEXT,
  solution TEXT,
  roles TEXT,
  headcount TEXT,
  team_location TEXT,
  start_date TEXT,
  message TEXT NOT NULL,
  -- new → contacted → in_progress → won | lost | closed
  status TEXT NOT NULL DEFAULT 'new',
  owner TEXT,
  follow_up_on TEXT,
  -- Secret part of the reply address reply+<token>@domain.
  reply_token TEXT NOT NULL UNIQUE,
  source_page TEXT,
  last_inbound_at TEXT,
  last_outbound_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX enquiries_status ON enquiries(status, created_at DESC);
CREATE INDEX enquiries_contact ON enquiries(contact_id);

-- The thread for an enquiry: emails in and out, internal notes and system events.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id),
  -- in: from the visitor · out: to the visitor · note: internal · event: status changes etc.
  kind TEXT NOT NULL CHECK (kind IN ('in', 'out', 'note', 'event')),
  author TEXT,
  from_addr TEXT,
  to_addr TEXT,
  subject TEXT,
  body TEXT NOT NULL,
  -- sent | failed | logged (MAIL_PROVIDER=log) for outgoing mail
  delivery TEXT,
  provider_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX messages_enquiry ON messages(enquiry_id, created_at);

-- Every email the CRM sends, including alerts to the team.
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_addr TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  reply_to TEXT,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Simple per-IP limit on form submissions.
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
