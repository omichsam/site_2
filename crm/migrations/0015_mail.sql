-- Email workspace: mail folders, stars, unread, snooze and labels on each conversation;
-- CC, BCC, rich text, importance and open tracking on sent emails; drafts and scheduled
-- sending; attachments. Folders are a separate way of sorting from the workflow
-- (status, recruitment stage): archiving a conversation does not change its stage.

-- A conversation is one submission's thread. NULL folder = Inbox.
ALTER TABLE enquiries ADD COLUMN mail_folder TEXT;          -- NULL | archive | spam | trash
ALTER TABLE enquiries ADD COLUMN folder_at TEXT;            -- when it was moved there
ALTER TABLE enquiries ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;
ALTER TABLE enquiries ADD COLUMN unread INTEGER NOT NULL DEFAULT 0;
ALTER TABLE enquiries ADD COLUMN snoozed_until TEXT;        -- hidden from the Inbox folder until then
CREATE INDEX enquiries_mail_folder ON enquiries(mail_folder) WHERE mail_folder IS NOT NULL;
CREATE INDEX enquiries_starred ON enquiries(starred) WHERE starred = 1;
CREATE INDEX enquiries_snoozed ON enquiries(snoozed_until) WHERE snoozed_until IS NOT NULL;

-- Sent and received emails: who else was on them, the formatted version, and whether it was opened.
ALTER TABLE messages ADD COLUMN cc TEXT;                    -- comma-separated addresses
ALTER TABLE messages ADD COLUMN bcc TEXT;
ALTER TABLE messages ADD COLUMN html TEXT;                  -- cleaned HTML (outgoing emails written in the portal)
ALTER TABLE messages ADD COLUMN important INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN track_token TEXT;
ALTER TABLE messages ADD COLUMN opened_at TEXT;
ALTER TABLE messages ADD COLUMN open_count INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX messages_track ON messages(track_token) WHERE track_token IS NOT NULL;

-- Labels: Finance, Partnerships… shared by the team. A conversation can have several.
CREATE TABLE mail_labels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT NOT NULL DEFAULT 'peri',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO mail_labels (name, color) VALUES ('Finance', 'green'), ('Partnerships', 'peri'), ('Recruitment', 'orange'), ('Urgent', 'red');
CREATE TABLE enquiry_labels (
  enquiry_id INTEGER NOT NULL,
  label_id INTEGER NOT NULL,
  PRIMARY KEY (enquiry_id, label_id)
);
CREATE INDEX enquiry_labels_label ON enquiry_labels(label_id);

-- Emails being written: drafts, and emails waiting to go (scheduled, or inside the undo window).
CREATE TABLE mail_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  enquiry_id INTEGER,                     -- the conversation; NULL for a new email until it is sent
  kind TEXT NOT NULL DEFAULT 'reply',     -- reply | reply_all | forward | new
  to_addrs TEXT NOT NULL DEFAULT '',
  cc TEXT NOT NULL DEFAULT '',
  bcc TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL DEFAULT '',
  important INTEGER NOT NULL DEFAULT 0,
  signature INTEGER NOT NULL DEFAULT 1,
  quote_id INTEGER,                       -- the message replied to or forwarded
  status TEXT NOT NULL DEFAULT 'draft',   -- draft | scheduled | sending | sent | failed
  send_at TEXT,
  undo_window INTEGER NOT NULL DEFAULT 0, -- 1: "scheduled" only for the few seconds Undo is offered
  message_id INTEGER,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX mail_drafts_user ON mail_drafts(user_id, status);
CREATE INDEX mail_drafts_due ON mail_drafts(send_at) WHERE status = 'scheduled';

-- Attachments, sent or received. Kept in R2 when it is bound, otherwise in D1 in parts.
CREATE TABLE mail_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER,
  message_id INTEGER,
  draft_id INTEGER,
  user_id INTEGER,
  direction TEXT NOT NULL DEFAULT 'out',  -- out | in
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  store TEXT NOT NULL,                    -- r2 | db
  r2_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX mail_files_enquiry ON mail_files(enquiry_id);
CREATE INDEX mail_files_draft ON mail_files(draft_id);
CREATE INDEX mail_files_message ON mail_files(message_id);
CREATE TABLE mail_file_parts (
  file_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (file_id, n)
);
