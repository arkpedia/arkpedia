import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { reviewStatus, applyShopReview, nextZurichNoon, type ShopReviewCandidate } from '@/lib/skin-shop-review/model';
import { pageReadContext, recordPageRead } from '@/lib/cloudflare/pageRoutes';
import { liveShopReview, observeShopReview, updateShopReview } from '@/lib/skin-shop-review/server';

const time = (value: string) => Date.parse(value);

test('the review schedule follows Zurich noon through both daylight saving transitions', () => {
  assert.equal(nextZurichNoon(time('2026-03-28T20:00:00Z')), time('2026-03-29T10:00:00Z'));
  assert.equal(nextZurichNoon(time('2026-10-24T20:00:00Z')), time('2026-10-25T11:00:00Z'));
  assert.equal(nextZurichNoon(time('2026-11-28T10:59:59Z')), time('2026-11-28T11:00:00Z'));
  assert.equal(nextZurichNoon(time('2026-11-28T11:00:00Z')), time('2026-11-29T11:00:00Z'));
});

const first: ShopReviewCandidate = {
  id: 'a'.repeat(64), preparedAt: '2026-11-27T21:00:00Z', prices: [], entries: [], collections: [],
  catalogue: [{ id: 'Tragodia / 真我自扼', skinId: 'char_fixture@1', operator: 'Tragodia', name: '真我自扼', op: 21, image: null }],
};
const later = { ...first, id: 'b'.repeat(64), preparedAt: '2026-11-28T21:00:00Z' };

test('a hold survives noon and superseding imports and preserves the last public snapshot', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync('migrations/accounts/0035_skin_shop_review.sql', 'utf8'));
  function prepare(sql: string, args: string[] = []) {
    const stmt = sqlite.prepare(sql);
    return {
      bind: (...values: string[]) => prepare(sql, values),
      first: async () => stmt.get(...args) ?? null,
      run: async () => ({ meta: stmt.run(...args) }),
    };
  }
  const db = { prepare } as unknown as D1Database;
  const at = time('2026-11-28T10:59:00Z');
  const noon = time('2026-11-28T11:00:00Z');
  const nextNoon = time('2026-11-29T11:00:00Z');
  const newReady = time(later.preparedAt);
  const reader = async () => ({ candidate: later, readyAt: newReady });
  const initial = await observeShopReview(db, first, 0, at);
  assert.equal(initial.publish_at, noon);
  assert.equal(initial.live_id, null);
  assert.equal((await observeShopReview(db, first, 0, noon)).live_id, first.id);
  assert.equal((await observeShopReview(db, later, newReady, newReady)).live_id, first.id);
  assert.equal(await updateShopReview(db, 'hold', first.id, newReady, reader), null);
  assert.equal((await updateShopReview(db, 'hold', later.id, newReady, reader))?.held, true);

  const newest = { ...later, id: 'c'.repeat(64), preparedAt: '2026-11-29T21:00:00Z' };
  const newestReady = time(newest.preparedAt);
  const newestReader = async () => ({ candidate: newest, readyAt: newestReady });
  assert.equal((await observeShopReview(db, later, newReady, nextNoon)).live_id, first.id);
  assert.equal((await observeShopReview(db, newest, newestReady, newestReady)).held, 1);
  const afterHold = time('2026-11-30T11:10:00Z');
  const resumed = await updateShopReview(db, 'resume', newest.id, afterHold, newestReader);
  assert.equal(resumed?.liveId, first.id);
  assert.equal(resumed?.publishAt, time('2026-12-01T11:00:00Z'));
  await updateShopReview(db, 'hold', newest.id, afterHold, newestReader);
  const manual = await updateShopReview(db, 'publish', newest.id, afterHold, newestReader);
  assert.equal(manual?.liveId, newest.id);
  assert.equal(manual?.held, false);
  assert.equal((await observeShopReview(db, later, newReady, afterHold)).live_id, newest.id);
  const late = { ...later, id: 'd'.repeat(64), preparedAt: '2026-12-01T08:00:00Z' };
  const firstSeen = time('2026-12-01T11:01:00Z');
  const observed = await observeShopReview(db, late, time(late.preparedAt), firstSeen);
  assert.equal(observed.live_id, newest.id);
  assert.equal(observed.publish_at, time('2026-12-02T11:00:00Z'));

});

test('the shared planner overlay only adds active outfits and preserves the Global catalogue', () => {
  assert.deepEqual(applyShopReview([], [], null).catalogue, []);
  assert.deepEqual(applyShopReview([], [], first).catalogue.map(skin => skin.op), [21]);
  const localized = { ...first.catalogue[0], id: 'Tragodia / Global name', op: 18 };
  assert.deepEqual(applyShopReview([localized], [], first).catalogue, [localized]);
});

test('the review is sent each priced outfit with its art, and none of the catalogue', () => {
  const price = { operator: 'Tragodia', name: '真我自扼', op: 21, source: 'https://example.org/price' };
  const other = { operator: 'Tragodia', name: 'Another outfit', op: 18, source: 'https://example.org/other' };
  const candidate: ShopReviewCandidate = {
    ...first, prices: [price, other],
    catalogue: [
      { id: 'Tragodia / 真我自扼', skinId: 'char_fixture@1', operator: 'Tragodia', name: '真我自扼', op: 21, image: '/six-star-skins/Tragodia%20-%20x.webp' },
      // The same outfit name under another operator is another outfit.
      { id: 'Someone / Another outfit', skinId: 'char_fixture@2', operator: 'Someone', name: 'Another outfit', op: 18, image: '/six-star-skins/Someone.webp' },
    ],
  };
  const status = reviewStatus(candidate, null, 5, false);
  assert.deepEqual(status.candidate, {
    id: candidate.id, preparedAt: candidate.preparedAt, entries: [],
    prices: [{ ...price, image: '/six-star-skins/Tragodia%20-%20x.webp' }, { ...other, image: null }],
  });
  assert.equal(reviewStatus(null, 'live', null, true).candidate, null);
});


test('a planner storage failure keeps an existing approval and permits a first visit with the base catalogue', async t => {
  const symbol = Symbol.for('__cloudflare-context__');
  const previous = Object.getOwnPropertyDescriptor(globalThis, symbol);
  const context = { env: { ARKPEDIA_DEPLOYMENT_ROLE: 'production', ARKPEDIA_ACCOUNTS_DB: {
    prepare() { throw Error('Transient database failure'); },
  } } };
  const before = process.env.ARKPEDIA_CONTENT_DISABLED;
  process.env.ARKPEDIA_CONTENT_DISABLED = '1';
  Object.defineProperty(globalThis, symbol, { configurable: true, value: context });
  t.after(() => {
    if (before === undefined) delete process.env.ARKPEDIA_CONTENT_DISABLED;
    else process.env.ARKPEDIA_CONTENT_DISABLED = before;
    if (previous) Object.defineProperty(globalThis, symbol, previous);
    else Reflect.deleteProperty(globalThis, symbol);
  });
  assert.equal(await liveShopReview(null, [], 'build'), null);
  assert.equal(await liveShopReview(null, [], 'stale'), null);
  await assert.rejects(liveShopReview(null, [], 'on-demand'), /snapshot unavailable/);
  recordPageRead(pageReadContext(), { key: '/skin-planner', lastModified: 123456 });
  await assert.rejects(liveShopReview(null, [], 'stale'), /snapshot unavailable/);
});

test('scheduled shop corrections preserve rotation offsets, IDs and explicit confirmed sales', async () => {
  const { alignSkinCollections } = await import('../../lib/skins/releasedCollections');
  const row = { id: 'Carnival / 2027-01-17 / second', name: 'Carnival · second', estimated: true, start: '2027-01-24', end: '2027-02-07', skinIds: ['skin'], featuredIds: [] };
  const confirmed = { ...row, estimated: false, startAt: '2027-01-24T15:00:00Z' };
  const shops = alignSkinCollections([row, confirmed], [{ name: 'Carnival', start: Date.parse('2027-01-11T15:00:00Z') }]);
  assert.deepEqual(shops, [{ ...row, start: '2027-01-18', end: '2027-02-01' }, confirmed]);
});
