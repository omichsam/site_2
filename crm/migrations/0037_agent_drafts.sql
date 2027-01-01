-- What the follow-up agent has prepared and a person must decide on (followup.ts): a reply to a candidate's
-- email, or a note that a person should handle it. One row per email, so the same email is never drafted
-- twice. The text is emptied once it is sent, skipped or out of date; the sent email is in the conversation.
CREATE TABLE agent_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enquiry_id INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  -- The candidate's email it answers (messages.id).
  message_id INTEGER NOT NULL UNIQUE,
  -- reply: a draft to approve. person: someone should write this one. nothing: needs no answer.
  kind TEXT NOT NULL DEFAULT 'reply',
  why TEXT NOT NULL DEFAULT '',
  reply TEXT NOT NULL DEFAULT '',
  checks TEXT NOT NULL DEFAULT '[]',
  service TEXT NOT NULL DEFAULT '',
  -- drafting | waiting | sending | sent | skipped | outdated
  status TEXT NOT NULL DEFAULT 'drafting',
  -- 1: changed by the person before it was sent.
  edited INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX agent_drafts_status ON agent_drafts (status, created_at);
CREATE INDEX agent_drafts_enquiry ON agent_drafts (enquiry_id);
