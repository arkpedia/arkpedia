CREATE TABLE IF NOT EXISTS skin_shop_review (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  candidate_id TEXT,
  prepared_at INTEGER NOT NULL DEFAULT 0,
  publish_at INTEGER,
  held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1)),
  live_id TEXT,
  live_payload TEXT
);

INSERT OR IGNORE INTO skin_shop_review (singleton) VALUES (1);
