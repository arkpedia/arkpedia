-- Moderation belongs to the exact wording, independent of editorial approval.
-- Only the public source adapter supplies the snapshots below. A reader cannot
-- submit an address, a page selection or an identity.
CREATE TABLE translation_reports (
  id INTEGER PRIMARY KEY,
  language TEXT NOT NULL REFERENCES site_languages(code) ON DELETE CASCADE,
  document TEXT NOT NULL,
  key TEXT NOT NULL,
  version TEXT NOT NULL,
  english TEXT NOT NULL,
  wording TEXT NOT NULL,
  context TEXT NOT NULL,
  href TEXT,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'confirmed', 'dismissed', 'resolved')),
  revision INTEGER NOT NULL,
  report_count INTEGER NOT NULL DEFAULT 0,
  reported_at INTEGER NOT NULL,
  UNIQUE (language, document, key, version)
);
CREATE INDEX translation_reports_inbox ON translation_reports (language, state, reported_at DESC, id DESC);
CREATE INDEX translation_reports_all ON translation_reports (language, reported_at DESC, id DESC);
CREATE INDEX translation_reports_expiry ON translation_reports (reported_at);

-- The HMAC is specific to a single version of a single line. It cannot be
-- used to join reports from one visitor across pages or even across edits.
CREATE TABLE translation_report_receipts (
  report_id INTEGER NOT NULL REFERENCES translation_reports(id) ON DELETE CASCADE,
  digest TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  suggestion TEXT,
  PRIMARY KEY (report_id, digest)
);
CREATE INDEX translation_receipts_expiry ON translation_report_receipts (received_at);

-- Anonymous, per-minute HMAC buckets, without a matching receipt identifier.
CREATE TABLE translation_report_limits (
  bucket TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX translation_limits_expiry ON translation_report_limits (expires_at);
