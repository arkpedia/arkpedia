CREATE TABLE navigation_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  layout TEXT NOT NULL CHECK (json_valid(layout)),
  revision INTEGER NOT NULL DEFAULT 0,
  editor TEXT
);

INSERT INTO navigation_settings (id, layout) VALUES (1, '{"groups":[],"items":[]}');
