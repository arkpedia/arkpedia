-- The same active ratings and (poll, skin) prefix as 0016. Include the score
-- so counting each bucket no longer needs table lookups or a temporary sort.
CREATE INDEX skin_poll_rating_buckets ON skin_poll_rating(poll, skin, rating) WHERE rating IS NOT NULL;
DROP INDEX skin_poll_rating_results;
