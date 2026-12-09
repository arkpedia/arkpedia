CREATE TABLE video_placement_order (
  target TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  order_json TEXT NOT NULL,
  editor TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
