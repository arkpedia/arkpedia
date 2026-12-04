ALTER TABLE pull_poll_ballot ADD COLUMN ownedOperators TEXT NOT NULL DEFAULT '{}'
  CHECK(json_valid(ownedOperators) AND json_type(ownedOperators)='object');
