-- The admin Music tab's Stream-safe verdicts (lib/dashboard/musicStreamSafeStore.ts). One row per
-- recording by its track id (a YouTube video id, or msr:<cid>). A NULL verdict is "follow the
-- built-in rules" (lib/music/claimRisk.ts): the row stays, so its note and revision history do.
CREATE TABLE music_stream_safe (
  track_id TEXT PRIMARY KEY,
  verdict TEXT CHECK (verdict IS NULL OR verdict IN ('blocked', 'cleared')),
  note TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  editor TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
