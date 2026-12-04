CREATE TABLE IF NOT EXISTS offline_events (
  id TEXT PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  revision INTEGER NOT NULL DEFAULT 1,
  published_at INTEGER,
  updated_at INTEGER NOT NULL,
  actor TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS offline_events_published ON offline_events (published_at) WHERE published_at IS NOT NULL;
