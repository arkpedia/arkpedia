import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
// @ts-expect-error Available in the supported Node runtime.
import { DatabaseSync } from 'node:sqlite';

const migrate = readFileSync('migrations/accounts/0052_skin_rating_buckets.sql', 'utf8');
const rollback = readFileSync('docs/development/skin-rating-index.md', 'utf8').split('```sql\n')[1].split('```')[0];
const buckets = 'SELECT skin,rating,count(*) ratings FROM skin_poll_rating WHERE poll=? AND rating IS NOT NULL GROUP BY skin,rating';
const mine = 'SELECT skin,rating,revision FROM skin_poll_rating WHERE poll=? AND userId=?';

test('0052 covers active buckets and can be reversed after further edits and account deletion', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE user (id TEXT PRIMARY KEY);');
    db.exec(readFileSync('migrations/accounts/0016_skin_ratings.sql', 'utf8'));
    db.exec(`
      INSERT INTO user VALUES ('a'),('b'),('c');
      INSERT INTO skin_poll_rating VALUES
        ('one','a','coat',3,1), ('one','a','cape',NULL,3),
        ('one','b','coat',3,2), ('one','c','coat',1,1),
        ('two','a','coat',7,1);
    `);
    const data = () => db.prepare('SELECT * FROM skin_poll_rating ORDER BY poll,userId,skin').all();
    const counts = () => db.prepare(buckets).all('one');
    const indexes = () => db.prepare("SELECT name FROM sqlite_schema WHERE type='index' AND tbl_name='skin_poll_rating' AND sql IS NOT NULL").all()
      .map(({name}: {name: string}) => name);
    const plan = (sql: string, ...args: string[]) => db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args)
      .map(({detail}: {detail: string}) => detail).join(' ');
    const before = data(), totals = counts();
    assert.deepEqual(indexes(), ['skin_poll_rating_results']);
    assert.match(plan(buckets, 'one'), /TEMP B-TREE/);
    db.exec(migrate);
    assert.deepEqual(indexes(), ['skin_poll_rating_buckets']);
    assert.match(plan(buckets, 'one'), /COVERING INDEX skin_poll_rating_buckets/);
    assert.doesNotMatch(plan(buckets, 'one'), /TEMP B-TREE/);
    assert.match(plan(mine, 'one', 'a'), /sqlite_autoindex_skin_poll_rating/);
    assert.deepEqual(counts(), totals);
    assert.deepEqual(data(), before);
    const change = db.prepare("UPDATE skin_poll_rating SET rating=?,revision=revision+1 WHERE poll='one' AND userId='a' AND skin='coat' AND revision=?");
    assert.equal(change.run(null, 1).changes, 1);
    assert.equal(change.run(9, 1).changes, 0);
    assert.equal(counts().reduce((n: number, row: {ratings: number}) => n + row.ratings, 0), 2);
    assert.equal(change.run(9, 2).changes, 1);
    db.exec("DELETE FROM user WHERE id='b'");
    assert.deepEqual(db.prepare(mine).all('one', 'b'), []);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const after = data(), edited = counts();
    db.exec(rollback);
    assert.deepEqual(indexes(), ['skin_poll_rating_results']);
    assert.deepEqual(data(), after);
    assert.deepEqual(counts(), edited);
    assert.equal(db.prepare(mine).all('one', 'a').length, 2, 'private read includes the cleared cape revision');
  } finally { db.close(); }
});
