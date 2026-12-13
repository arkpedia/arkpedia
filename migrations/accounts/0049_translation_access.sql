-- The existing Access audience is exclusively for full administrators.
-- Use a DIFFERENT app audience for a mixed translator and admin team.
-- No grant is created by migration. An unlisted member or missing table is denied.
CREATE TABLE translation_access (
  audience TEXT NOT NULL CHECK (length(audience) = 64 AND audience NOT GLOB '*[^a-f0-9]*'),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(email)),
  role TEXT NOT NULL CHECK (role IN ('translator', 'admin')),
  languages TEXT NOT NULL CHECK (json_valid(languages) AND json_type(languages) = 'array'
    AND ((role = 'admin' AND json_array_length(languages) = 0)
      OR (role = 'translator' AND json_array_length(languages) > 0))),
  PRIMARY KEY (audience, email)
);
