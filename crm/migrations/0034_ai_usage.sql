-- One row for each request to an AI service (Settings → AI services): which service did what, how it went and
-- roughly what it cost. Never what was sent or answered. Also counts towards the daily limit. Kept 13 months.
CREATE TABLE ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task TEXT NOT NULL,               -- vacancy | advert | cv | test
  service TEXT NOT NULL,            -- claude | openai | gemini
  model TEXT NOT NULL,
  ok INTEGER NOT NULL,
  problem TEXT,                     -- why it failed: key | busy | model | unreachable | refused | incomplete | other
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL,                    -- from list prices; NULL when the model's price isn't known
  who TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_ai_usage_created ON ai_usage (created_at);
