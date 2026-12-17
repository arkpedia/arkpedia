-- The large, immutable list of recording IDs stays off the polling path.
CREATE TABLE music_standalone (
  source_hash TEXT PRIMARY KEY NOT NULL,
  dock_hash TEXT UNIQUE NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  session TEXT NOT NULL CHECK (json_valid(session) AND length(session) <= 4096),
  expires_at INTEGER NOT NULL
);
CREATE INDEX music_standalone_expiry ON music_standalone(expires_at);

CREATE TABLE music_standalone_queue (
  source_hash TEXT PRIMARY KEY NOT NULL REFERENCES music_standalone(source_hash) ON DELETE CASCADE,
  settings TEXT NOT NULL CHECK (json_valid(settings) AND length(settings) <= 40100)
);
