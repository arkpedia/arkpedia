-- Written content in the site's languages: the mastery guides first (lib/i18n/guideText.ts).
-- A document is one piece of written content, `guide:<operator game id>`. A line's key is its
-- field and a hash of the English it was made from (`s1:k3j9x`), and `source` keeps that
-- English: written content changes without a deploy, so a translation is only ever shown
-- beside the very words it translates. Languages are site_languages' (0043); removing one
-- removes its content too.
CREATE TABLE content_translations (
  language TEXT NOT NULL REFERENCES site_languages(code) ON DELETE CASCADE,
  document TEXT NOT NULL,
  key TEXT NOT NULL,
  source TEXT NOT NULL,
  value TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('ai', 'manual')),
  reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
  editor TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (language, document, key)
);
