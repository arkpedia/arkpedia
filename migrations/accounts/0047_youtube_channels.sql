CREATE TABLE IF NOT EXISTS youtube_channel_edits (
  channel_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  editor TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
