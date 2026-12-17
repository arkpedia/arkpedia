-- One anonymous, replaceable snapshot per link. No credentials or playback history.
CREATE TABLE music_overlay (
  reader_hash TEXT PRIMARY KEY NOT NULL,
  writer_hash TEXT UNIQUE NOT NULL,
  snapshot TEXT CHECK (snapshot IS NULL OR (length(snapshot) <= 256 AND json_valid(snapshot))),
  sent_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX music_overlay_updated ON music_overlay(updated_at);
CREATE INDEX music_overlay_visible ON music_overlay(updated_at) WHERE snapshot IS NOT NULL;

-- Short lived, keyed per-address budgets for creating new links.
CREATE TABLE music_overlay_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX music_overlay_limits_expiry ON music_overlay_limits(expires_at);
