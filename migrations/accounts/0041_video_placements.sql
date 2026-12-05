CREATE TABLE video_placement_edits (
  target TEXT NOT NULL,
  video_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  removed INTEGER NOT NULL CHECK (removed IN (0, 1)),
  value_json TEXT NOT NULL,
  editor TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (target, video_id)
);
