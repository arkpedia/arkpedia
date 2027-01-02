import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { INVENTORY_KEY, nativeKey } from '../content/native-assets.mjs';
import { planUnifiedAssets, publishUnifiedAssets } from '../content/unified-assets.mjs';
import { applyPruneUnifiedAssets, planPruneUnifiedAssets } from '../content/prune-unified-assets.mjs';
import { objectKey, readyKey } from '../../workers/assets/contract.mjs';

const hash = (type, bytes) => createHash(type).update(bytes).digest('hex');
const mediaRepo = 'arkpedia-image-assets';
const makeFile = (path, text) => {
  const body = Buffer.from(text);
  return { path, body, bytes: body.length, sha: hash('sha1', Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])) };
};

function memoryStoreWithDates() {
  const objects = new Map(), modified = new Map(), deletedBatches = [];
  let clock = Date.parse('2026-11-01T00:00:00Z');
  const setClock = iso => { clock = Date.parse(iso); };
  const store = {
    list: async prefix => new Map([...objects].filter(([k]) => k.startsWith(prefix)).map(([k, body]) => [k, {
      bytes: body.length, md5: hash('md5', body), modifiedAt: modified.get(k) ?? clock,
    }])),
    get: async key => { assert.ok(objects.has(key), `Missing ${key}`); return objects.get(key); },
    head: async key => {
      const body = objects.get(key);
      return {
        ContentLength: body.length, ETag: `"${hash('md5', body)}"`, ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
        Metadata: { 'git-sha1': hash('sha1', Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])) },
      };
    },
    put: async (key, body) => { objects.set(key, Buffer.from(body)); modified.set(key, clock); },
    putControl: async (key, body) => { objects.set(key, Buffer.from(body)); modified.set(key, clock); },
    deleteBatch: async keys => {
      deletedBatches.push([...keys]);
      for (const k of keys) { objects.delete(k); modified.delete(k); }
      return keys.length;
    },
  };
  return { objects, modified, deletedBatches, setClock, store };
}

test('prune-unified-assets preserves keepPins, native reuse physical targets, fresh objects, and deletes receipts before objects', async () => {
  const f = memoryStoreWithDates();
  const budgets = { maxNewBytes: 10_000_000, maxTotalBytes: 20_000_000, log: () => {} };
  const mediaOld = '1'.repeat(40), mediaSharedBase = '2'.repeat(40), mediaLive = '3'.repeat(40);
  const dataOld = 'a'.repeat(40), dataLive = 'b'.repeat(40);
  const imgOld = makeFile('icons/old.webp', 'old-bytes');
  const imgShared = makeFile('icons/shared.webp', 'shared-bytes');
  const imgNew = makeFile('banners/new.webp', 'new-banner-bytes');

  const manifestFor = (rev, path) => makeFile('release/manifest.json', JSON.stringify({
    image: `https://raw.githubusercontent.com/arkpedia/${mediaRepo}/${rev}/${path}`,
  }));

  const sources = {
    [`${mediaRepo}/${mediaOld}`]: [imgOld],
    [`${mediaRepo}/${mediaSharedBase}`]: [imgShared],
    [`${mediaRepo}/${mediaLive}`]: [imgShared, imgNew],
    [`arkpedia-data/${dataOld}`]: [manifestFor(mediaOld, imgOld.path)],
    [`arkpedia-data/${dataLive}`]: [manifestFor(mediaLive, imgNew.path)],
  };
  const resolveSource = async (repo, rev) => ({
    files: sources[`${repo}/${rev}`],
    read: async file => file.body,
  });

  // Publish old release + shared base at 2026-11-01.
  f.setClock('2026-11-01T00:00:00Z');
  await publishUnifiedAssets(await planUnifiedAssets([
    { repository: 'arkpedia-data', revision: dataOld },
    { repository: mediaRepo, revision: mediaSharedBase },
  ], f.store, resolveSource, { reuseMedia: true }), f.store, budgets);

  // Publish live release at 2026-11-10 reusing mediaSharedBase's icons/ folder via native map.
  f.setClock('2026-11-10T00:00:00Z');
  await publishUnifiedAssets(await planUnifiedAssets([
    { repository: 'arkpedia-data', revision: dataLive },
  ], f.store, resolveSource, { reuseMedia: true }), f.store, budgets);

  // Verify mediaLive indeed references mediaSharedBase in its native map!
  const liveMediaReceipt = JSON.parse(f.objects.get(`__ready/${mediaRepo}/${mediaLive}`));
  assert.ok(liveMediaReceipt.native, 'Expected native reuse map on mediaLive');
  assert.ok(
    liveMediaReceipt.native.baseRevision === mediaSharedBase
    || Object.values(liveMediaReceipt.native.overrides || {}).includes(mediaSharedBase),
    'Expected mediaLive to reference mediaSharedBase',
  );

  // Plan prune at 2026-12-01 keeping only dataLive (recentDataCount=1, minAgeMs=7d).
  const plan = await planPruneUnifiedAssets(f.store, {
    keepPins: [{ repository: 'arkpedia-data', revision: dataLive }],
    recentDataCount: 1,
    minAgeMs: 7 * 24 * 60 * 60_000,
    pruneDataBlobs: true,
    now: Date.parse('2026-12-01T00:00:00Z'),
  });

  // Must delete dataOld + mediaOld, while KEEPING mediaSharedBase (referenced via native map!) and dataLive.
  assert.ok(plan.receiptDeletes.includes(readyKey('arkpedia-data', dataOld)));
  assert.ok(plan.receiptDeletes.includes(`__ready/${mediaRepo}/${mediaOld}`));
  assert.ok(plan.objectDeletes.includes(nativeKey(mediaRepo, mediaOld, imgOld.path)));
  assert.equal(plan.receiptDeletes.includes(`__ready/${mediaRepo}/${mediaSharedBase}`), false, 'Must keep native reuse base receipt');
  assert.equal(plan.objectDeletes.includes(nativeKey(mediaRepo, mediaSharedBase, imgShared.path)), false, 'Must keep native reuse base physical object');
  assert.equal(plan.objectDeletes.includes(nativeKey(mediaRepo, mediaLive, imgNew.path)), false);

  // Apply prune: receipts must be deleted in batch 0 BEFORE objects in batch 1.
  await applyPruneUnifiedAssets(plan, f.store);
  assert.equal(f.deletedBatches.length, 2);
  assert.ok(f.deletedBatches[0].every(k => k.startsWith('__ready/') || k.startsWith('github-v1/ready/')));
  assert.ok(!f.objects.has(nativeKey(mediaRepo, mediaOld, imgOld.path)));
  assert.ok(f.objects.has(nativeKey(mediaRepo, mediaSharedBase, imgShared.path)));
  assert.ok(f.objects.has(nativeKey(mediaRepo, mediaLive, imgNew.path)));
  assert.ok(f.objects.has(objectKey(sources[`arkpedia-data/${dataLive}`][0].sha)));
  assert.ok(!f.objects.has(objectKey(sources[`arkpedia-data/${dataOld}`][0].sha)));
  assert.ok(f.objects.has(INVENTORY_KEY));
});

test('prune-unified-assets fails closed when a kept pin receipt is missing', async () => {
  const f = memoryStoreWithDates();
  await assert.rejects(
    planPruneUnifiedAssets(f.store, {
      keepPins: [{ repository: 'arkpedia-data', revision: 'd'.repeat(40) }],
      now: Date.parse('2026-12-01T00:00:00Z'),
    }),
    /Missing kept arkpedia-data receipt/,
  );
});
