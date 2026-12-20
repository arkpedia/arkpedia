# Skin rating index change

Migration `0052_skin_rating_buckets.sql` can ship separately from the app. Both app versions work with either index. No reader forces an index by name. The new index keeps the active-rating predicate and the existing poll and skin prefix. Per-account reads and revision checks use the unchanged primary key. Null scores remain revision tombstones.

## Before applying

1. Review the migration separately. Verify the intended environment and its account database, a current recovery bookmark, migration history through 0051 and the original partial index from 0016. Stop on drift or unrelated pending migrations.
2. Allow headroom to build a second index before dropping the original. Use the normal account migration procedure for that database only. Preserve its migration history.
3. Confirm that only `skin_poll_rating_buckets` remains alongside the primary key. Inspect the anonymous bucket query plan for a covering search without a temporary grouping tree. Compare aggregate read duration and rows read, rating save duration and errors against the preceding period. Use synthetic accounts in local tests for writes, clears, stale edits, and deletion.

## Scope of local measurements

With 104 synthetic accounts, 600 skins and 61,776 active ratings, seven in-memory SQLite 3.45.3 runs gave the following medians. Row lengths and page occupancy affect space. These measurements do not predict D1 latency or billing.

| Operation | Original | Both indexes | Replacement only |
|---|---:|---:|---:|
| Anonymous bucket read | 30.27 ms | 6.03 ms | 6.07 ms |
| Insert 62,400 ratings | 105.13 ms | 146.28 ms | 109.99 ms |
| Edit 6,178 scores | 16.68 ms | 24.70 ms | 17.52 ms |
| Clear 3,089 scores | 8.42 ms | 10.95 ms | 7.38 ms |
| Delete 10 accounts with cascading ratings | 54.88 ms | 63.04 ms | 57.85 ms |
| Additional occupied database bytes for seeded rows | 17,031,168 | 21,356,544 | 16,990,208 |

## Schema-only recovery

If writes regress or the expected plan does not hold, first confirm the exact replacement-only state. Apply these statements in a new reviewed forward migration. Keep every rating, account, revision and migration receipt, including writes made after 0052. Recheck the indexes and the reader and save metrics afterwards. An app rollback alone does not require removing the index.

```sql
CREATE INDEX skin_poll_rating_results ON skin_poll_rating(poll, skin) WHERE rating IS NOT NULL;
DROP INDEX skin_poll_rating_buckets;
```

Run `node --import tsx --test scripts/tests/test-skin-rating-index.ts scripts/tests/test-community.ts` to exercise both schema directions and the API.
