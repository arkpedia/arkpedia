-- The languages the site's text can be read in, and their translations.
-- A language starts hidden. English is not a row: it is the text in the app's code.
CREATE TABLE site_languages (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  native_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'hidden' CHECK (status IN ('hidden', 'preview', 'live')),
  position INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  -- Counts every change to the language's translations: what a reader's stored copy is compared with.
  text_revision INTEGER NOT NULL DEFAULT 0,
  editor TEXT,
  updated_at TEXT NOT NULL
);

-- One translated message. source_hash is the English it was made from, so a translation
-- whose English has changed since is known and never shown as current.
CREATE TABLE site_translations (
  language TEXT NOT NULL REFERENCES site_languages(code) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  source_hash TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('ai', 'manual')),
  reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
  editor TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (language, key)
);
