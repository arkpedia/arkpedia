-- Track only one-time classifications made from opted-in community imports.
CREATE TABLE pull_poll_owned_backfill (
  userId TEXT PRIMARY KEY NOT NULL REFERENCES community_account(userId) ON DELETE CASCADE,
  ballotRevision INTEGER NOT NULL CHECK(ballotRevision>0),
  ownedOperators TEXT NOT NULL CHECK(json_valid(ownedOperators) AND json_type(ownedOperators)='object')
);

CREATE TRIGGER pull_poll_owned_backfill_apply
AFTER INSERT ON pull_poll_owned_backfill
BEGIN
  UPDATE pull_poll_ballot SET ownedOperators=NEW.ownedOperators, revision=revision+1
    WHERE poll='pull-or-skip-v1' AND voter='user:'||NEW.userId
      AND revision=NEW.ballotRevision AND ownedOperators='{}';
  UPDATE poll_result_snapshot SET refreshedAt=0 WHERE poll='pull-or-skip-v1';
END;

-- Legacy array entries were seeded by the backfill. The submission dialog writes
-- explicit confirmations as objects, which survive a later sharing withdrawal.
CREATE TRIGGER pull_poll_owned_backfill_remove
AFTER DELETE ON pull_poll_owned_backfill
BEGIN
  UPDATE pull_poll_ballot SET ownedOperators=(
    SELECT json_group_object(entry.key,json(entry.value))
    FROM json_each(pull_poll_ballot.ownedOperators) entry
    WHERE entry.type!='array' OR NOT EXISTS (
      SELECT 1 FROM json_each(OLD.ownedOperators) inferred WHERE inferred.key=entry.key
    )
  ), revision=revision+1
    WHERE poll='pull-or-skip-v1' AND voter='user:'||OLD.userId
      AND EXISTS (SELECT 1 FROM json_each(pull_poll_ballot.ownedOperators) entry
        JOIN json_each(OLD.ownedOperators) inferred ON inferred.key=entry.key
        WHERE entry.type='array');
  UPDATE poll_result_snapshot SET refreshedAt=0 WHERE poll='pull-or-skip-v1';
END;

CREATE TRIGGER pull_poll_owned_backfill_withdraw
BEFORE UPDATE OF stats, server, gameKey ON community_account
WHEN OLD.stats=1 AND (NEW.stats!=1 OR NEW.server!=OLD.server OR NEW.gameKey IS NOT OLD.gameKey)
BEGIN
  DELETE FROM pull_poll_owned_backfill WHERE userId=OLD.userId;
END;

CREATE TRIGGER pull_poll_owned_backfill_stop_sharing
BEFORE DELETE ON community_account
BEGIN
  DELETE FROM pull_poll_owned_backfill WHERE userId=OLD.userId;
END;

CREATE TRIGGER pull_poll_owned_backfill_superseded
AFTER UPDATE OF ownedOperators ON pull_poll_ballot
WHEN NEW.poll='pull-or-skip-v1' AND NEW.userId IS NOT NULL
BEGIN
  DELETE FROM pull_poll_owned_backfill WHERE userId=NEW.userId AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.ownedOperators) entry
    JOIN json_each(pull_poll_owned_backfill.ownedOperators) inferred ON inferred.key=entry.key
    WHERE entry.type='array'
  );
END;
