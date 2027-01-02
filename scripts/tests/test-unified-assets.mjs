import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { mirrorRevision, source, treeFiles } from '../content/mirror-github-assets.mjs';
import { nativeKey } from '../content/native-assets.mjs';
import { planUnifiedAssets, publishUnifiedAssets, verifyReadyPins } from '../content/unified-assets.mjs';
import { planDedupData, publishDedupData } from '../content/migrate-dedup-data.mjs';
import { MAX_BYTES, MAX_MEDIA_BYTES, objectKey, readyKey } from '../../workers/assets/contract.mjs';
import { createDataDelivery } from '../../workers/assets/data-worker.mjs';
import { uploadedAssetVersion } from '../deploy/public-assets-worker.mjs';

const hash = (type, bytes) => createHash(type).update(bytes).digest('hex');
const mediaRepo = 'arkpedia-image-assets', mediaRev = 'a'.repeat(40), dataRev = 'b'.repeat(40), oldRev = 'c'.repeat(40);
const makeFile = (path, text) => {
  const body = Buffer.from(text);
  return { path, body, bytes: body.length, sha: hash('sha1', Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])) };
};
const mediaFile = makeFile('icons/example.webp', 'public image bytes');
const jsonFile = makeFile('release/manifest.json', JSON.stringify({ image: `https://raw.githubusercontent.com/arkpedia/${mediaRepo}/${mediaRev}/${mediaFile.path}` }));
const mediaFiles = [mediaFile, { ...mediaFile, path: 'icons/repeated.webp' }];
const jsonFiles = [jsonFile, { ...jsonFile, path: 'release/public/repeated.json' }];
const budgets = { maxNewBytes: 1_000_000, maxTotalBytes: 2_000_000, log: () => {} };
function memoryStore() {
  const objects = new Map(), metadata = new Map(), puts = [];
  const store = {
    list: async prefix => new Map([...objects].filter(([key]) => key.startsWith(prefix)).map(([key, body]) => [key, { bytes: body.length, md5: hash('md5', body) }])),
    get: async key => { assert.ok(objects.has(key), `Missing fixture ${key}`); return objects.get(key); },
    head: async key => metadata.get(key),
    put: async (key, body, contentType) => {
      if (objects.has(key)) assert.ok(objects.get(key).equals(body), 'Immutable fixture conflict');
      puts.push(key); objects.set(key, Buffer.from(body));
      metadata.set(key, { ContentLength: body.length, ETag: `"${hash('md5', body)}"`, ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable', Metadata: { 'git-sha1': hash('sha1', Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])) } });
    },
  };
  return { objects, metadata, puts, store };
}
function gitSources() {
  const reads = [];
  const source = async (repository, revision) => {
    const files = repository === 'arkpedia-data' && [dataRev, oldRev].includes(revision) ? jsonFiles
      : repository === mediaRepo && revision === mediaRev ? mediaFiles : null;
    assert.ok(files, 'Unexpected Git source');
    return { files, read: async file => { reads.push(`${repository}/${revision}/${file.path}`); return file.body; } };
  };
  return { source, reads };
}

test('large media is accepted without raising JSON or total storage limits', async () => {
  const path = 'originals/anniversary-5/terra/maps/full-map-r1.png';
  const listing = (bytes, name = path) => `100644 blob ${mediaFile.sha} ${bytes}\t${name}\0`;
  assert.equal(treeFiles(mediaRepo, listing(82_636_688))[0].bytes, 82_636_688);
  assert.equal(treeFiles(mediaRepo, listing(MAX_MEDIA_BYTES))[0].bytes, MAX_MEDIA_BYTES);
  assert.throws(() => treeFiles(mediaRepo, listing(MAX_MEDIA_BYTES + 1)), /Unsupported public object/);
  assert.throws(() => treeFiles('arkpedia-data', listing(MAX_BYTES + 1, 'release/manifest.json')), /Unsupported public object/);
  const f = memoryStore();
  for (const [repository, bytes, name] of [[mediaRepo, MAX_MEDIA_BYTES + 1, path], ['arkpedia-data', MAX_BYTES + 1, 'release/manifest.json']]) {
    await assert.rejects(planUnifiedAssets([{ repository, revision: mediaRev }], f.store,
      async () => ({ files: [{ ...mediaFile, path: name, bytes }] })), /Git tree/);
  }
  const plan = await planUnifiedAssets([{ repository: mediaRepo, revision: mediaRev }], f.store,
    async () => ({ files: treeFiles(mediaRepo, listing(82_636_688)) }));
  await assert.rejects(publishUnifiedAssets(plan, f.store, budgets), /budget/);
  assert.deepEqual(f.puts, []);
});
test('Git blobs beyond the old read buffer publish intact to native storage', async () => {
  const cache = await mkdtemp(join(tmpdir(), 'arkpedia-large-media-'));
  try {
    const directory = join(cache, mediaRepo); await mkdir(directory);
    const git = (args, input) => execFileSync('git', ['-C', directory, ...args], { input, encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 'Asset test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Asset test', GIT_COMMITTER_EMAIL: 'test@example.invalid' } }).trim();
    git(['init', '--bare', '--quiet']);
    // Exceeds both the old file cap (64 MB) and subprocess buffer (65 MB).
    const body = Buffer.alloc(66_000_000, 97);
    const sha = git(['hash-object', '-w', '--stdin'], body);
    const tree = git(['mktree'], `100644 blob ${sha}\tlarge.png\n`);
    const revision = git(['commit-tree', tree], 'Large media fixture\n');
    const f = memoryStore();
    const plan = await planUnifiedAssets([{ repository: mediaRepo, revision }], f.store,
      (repository, commit) => source(repository, commit, cache));
    await publishUnifiedAssets(plan, f.store, { maxNewBytes: 100_000_000, maxTotalBytes: 100_000_000, log: () => {} });
    assert.ok(f.objects.get(nativeKey(mediaRepo, revision, 'large.png')).equals(body));
    assert.ok(f.objects.has(`__ready/${mediaRepo}/${revision}`));
  } finally { await rm(cache, { recursive: true, force: true }); }
});
test('unified Git publication writes URL-shaped media and deduplicated JSON into one bucket without the old mirror', async () => {
  const f = memoryStore(), git = gitSources();
  const pins = [{ repository: 'arkpedia-data', revision: oldRev }, { repository: 'arkpedia-data', revision: dataRev }];
  const plan = await planUnifiedAssets(pins, f.store, git.source);
  assert.deepEqual(f.puts, []); assert.equal(plan.summary.oldBucketRequired, false);
  assert.equal(plan.media.length, 1); assert.equal(plan.data.length, 2);
  await publishUnifiedAssets(plan, f.store, budgets);
  assert.ok(f.objects.has(nativeKey(mediaRepo, mediaRev, mediaFile.path)));
  assert.ok(f.objects.has(nativeKey(mediaRepo, mediaRev, mediaFiles[1].path)));
  assert.ok(!f.objects.has(objectKey(mediaFile.sha)), 'Media must not retain an extra CAS copy');
  assert.ok(f.objects.has(objectKey(jsonFile.sha)));
  assert.equal(f.puts.filter(key => key === objectKey(jsonFile.sha)).length, 1, 'Repeated data revisions share a JSON blob');
  assert.ok(f.puts.indexOf(`__ready/${mediaRepo}/${mediaRev}`) < f.puts.indexOf(readyKey('arkpedia-data', oldRev)));
  assert.ok(f.objects.get(readyKey('arkpedia-data', dataRev)));
  const resumed = await planUnifiedAssets(pins, f.store, async () => { throw Error('Completed immutable pins must not require Git or the old bucket'); });
  assert.equal(resumed.summary.newBytes, 0);
  f.puts.length = 0; await publishUnifiedAssets(resumed, f.store, { ...budgets, maxNewBytes: 0 });
  assert.deepEqual(f.puts, []);
});
test('unified storage budgets and invalid source paths fail before asset writes', async () => {
  const f = memoryStore(), git = gitSources(), pins = [{ repository: mediaRepo, revision: mediaRev }];
  const plan = await planUnifiedAssets(pins, f.store, git.source);
  await assert.rejects(publishUnifiedAssets(plan, f.store, { ...budgets, maxNewBytes: 0 }), /budget/);
  assert.deepEqual(f.puts, []);
  for (const value of [{ repository: 'private-repository', revision: mediaRev }, { repository: mediaRepo, revision: 'main' }]) {
    await assert.rejects(planUnifiedAssets([value], f.store, git.source), /immutable/);
  }
  await assert.rejects(planUnifiedAssets(pins, f.store, async () => ({ files: [{ ...mediaFile, path: '../private.js' }] })), /Git tree/);
  assert.deepEqual(f.puts, []);
});
test('interrupted native revisions reuse verified paths, including partially copied duplicate blobs', async () => {
  const f = memoryStore(), git = gitSources(), pins = [{ repository: mediaRepo, revision: mediaRev }];
  const plan = await planUnifiedAssets(pins, f.store, git.source);
  const first = nativeKey(mediaRepo, mediaRev, mediaFiles[0].path), second = nativeKey(mediaRepo, mediaRev, mediaFiles[1].path);
  await assert.rejects(publishUnifiedAssets(plan, { ...f.store, put: async (key, ...args) => {
    if (key === second) throw Error('interrupted duplicate copy'); return f.store.put(key, ...args);
  } }, budgets));
  assert.ok(f.objects.has(first)); assert.ok(!f.objects.has(second));
  f.puts.length = 0; git.reads.length = 0;
  const resumed = await planUnifiedAssets(pins, f.store, git.source);
  assert.equal(git.reads.length, 0, 'Verified Git metadata avoids rereading already copied bodies');
  await publishUnifiedAssets(resumed, f.store, budgets);
  assert.equal(git.reads.length, 1, 'The missing duplicate path reads the Git blob only once');
  assert.deepEqual(f.puts, [second, `__ready/${mediaRepo}/${mediaRev}`]);
  f.objects.delete(`__ready/${mediaRepo}/${mediaRev}`); f.puts.length = 0;
  const noReads = async (...args) => ({ ...(await git.source(...args)), read: async () => { throw Error('Existing bodies must not be read or resent'); } });
  await publishUnifiedAssets(await planUnifiedAssets(pins, f.store, noReads), f.store, budgets);
  assert.deepEqual(f.puts, [`__ready/${mediaRepo}/${mediaRev}`]);
});
test('a failed or corrupt media upload cannot publish generated-data readiness', async () => {
  for (const reason of ['upload', 'source']) {
    const f = memoryStore(), git = gitSources();
    const source = async (...args) => {
      const result = await git.source(...args);
      if (reason === 'source' && args[0] === mediaRepo) result.read = async () => Buffer.from('corrupt media');
      return result;
    };
    const plan = await planUnifiedAssets([{ repository: 'arkpedia-data', revision: dataRev }], f.store, source);
    const destination = reason === 'upload' ? { ...f.store, put: async () => { throw Error('interrupted'); } } : f.store;
    await assert.rejects(publishUnifiedAssets(plan, destination, budgets));
    assert.ok(!f.objects.has(`__ready/${mediaRepo}/${mediaRev}`));
    assert.ok(!f.objects.has(readyKey('arkpedia-data', dataRev)));
  }
});
async function legacyFixture() {
  const legacy = memoryStore(), native = memoryStore();
  for (const revision of [oldRev, dataRev]) await mirrorRevision({ repository: 'arkpedia-data', revision, files: jsonFiles,
    references: [{ repository: mediaRepo, revision: mediaRev }], read: async file => file.body, store: legacy.store, known: new Map(), log: () => {} });
  await mirrorRevision({ repository: mediaRepo, revision: mediaRev, files: mediaFiles, read: async file => file.body,
    store: legacy.store, known: new Map(), log: () => {} });
  native.objects.set(`__ready/${mediaRepo}/${mediaRev}`, legacy.objects.get(readyKey(mediaRepo, mediaRev)));
  return { legacy, native };
}
test('historical data migration copies only unique JSON and its indexes/receipts, preserving old revisions', async () => {
  const { legacy, native } = await legacyFixture();
  legacy.puts.length = 0;
  const plan = await planDedupData(legacy.store, native.store);
  assert.equal(plan.summary.revisions, 2); assert.equal(plan.summary.uniqueDataBlobs, 1);
  assert.equal(plan.summary.deduplicatedDataBytes, jsonFile.bytes);
  assert.deepEqual(native.puts, []);
  await publishDedupData(plan, legacy.store, native.store, budgets);
  assert.ok(native.objects.get(objectKey(jsonFile.sha)).equals(jsonFile.body));
  assert.ok(!native.objects.has(objectKey(mediaFile.sha)));
  for (const revision of [dataRev, oldRev]) assert.ok(native.objects.has(readyKey('arkpedia-data', revision)));
  assert.deepEqual(legacy.puts, [], 'The old bucket is read-only');
  const firstReady = native.puts.findIndex(key => key.startsWith('github-v1/ready/'));
  assert.ok(native.puts.slice(firstReady).every(key => key.startsWith('github-v1/ready/')));
});
test('data migration rejects incomplete media, corrupt indexes/blobs and exceeded budgets', async () => {
  for (const reason of ['media', 'index', 'blob', 'budget']) {
    const { legacy, native } = await legacyFixture();
    if (reason === 'media') native.objects.clear();
    if (reason === 'index') {
      for (const key of legacy.objects.keys()) if (key.startsWith('github-v1/indexes/arkpedia-data/')) legacy.objects.set(key, Buffer.from('{}'));
    }
    if (['media', 'index'].includes(reason)) { await assert.rejects(planDedupData(legacy.store, native.store)); continue; }
    const plan = await planDedupData(legacy.store, native.store);
    if (reason === 'blob') legacy.objects.set(objectKey(jsonFile.sha), Buffer.from('corrupt JSON'));
    await assert.rejects(publishDedupData(plan, legacy.store, native.store, { ...budgets, ...(reason === 'budget' ? { maxNewBytes: 0 } : {}) }));
    assert.ok(!native.puts.some(key => key.startsWith('github-v1/ready/')));
  }
});
test('new-bucket data reader serves migrated historical JSON and rejects media and internal CAS paths', async () => {
  const { legacy, native } = await legacyFixture();
  await publishDedupData(await planDedupData(legacy.store, native.store), legacy.store, native.store, budgets);
  const answer = createDataDelivery();
  const bucket = { get: async key => {
    const bytes = native.objects.get(key);
    return bytes ? { size: bytes.length, arrayBuffer: async () => bytes, body: bytes } : null;
  } };
  const base = 'https://arkpedia-data-assets.cloudflare-1ff.workers.dev';
  for (const revision of [oldRev, dataRev]) {
    const response = await answer(new Request(`${base}/arkpedia/arkpedia-data/${revision}/${jsonFile.path}`), { bucket });
    assert.equal(response.status, 200); assert.ok(Buffer.from(await response.arrayBuffer()).equals(jsonFile.body));
    assert.equal(response.headers.get('x-arkpedia-storage'), 'arkpedia-public-assets-direct');
  }
  for (const path of [`/arkpedia/${mediaRepo}/${mediaRev}/${mediaFile.path}`, `/${objectKey(jsonFile.sha)}`]) {
    const response = await answer(new Request(base + path), { bucket });
    assert.equal(response.status, 404); assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
test('new data reader deployment accepts only its exact uploaded version', () => {
  const record = { type: 'version-upload', version: 1, worker_name: 'arkpedia-data-assets', version_id: '12345678-abcd-1234-abcd-123456789abc' };
  assert.equal(uploadedAssetVersion(JSON.stringify(record), record.worker_name), record.version_id);
  assert.throws(() => uploadedAssetVersion(JSON.stringify(record)));
  assert.throws(() => uploadedAssetVersion(JSON.stringify(record), 'arkpedia'));
});

test('parallel uploads reserve body bytes before reading and retain readiness ordering', async () => {
  for (const maxInFlightBytes of [30, 80]) {
    const files = Array.from({ length: 16 }, (_, i) => makeFile(`icons/${i}.webp`, String(i).padStart(10, '0')));
    let activeBytes = 0, peakBytes = 0, writes = 0;
    const puts = [];
    await mirrorRevision({ repository: mediaRepo, revision: mediaRev, files, known: new Map(), concurrency: 8, maxInFlightBytes, log: () => {},
      read: async file => { activeBytes += file.bytes; peakBytes = Math.max(peakBytes, activeBytes); return file.body; },
      store: { put: async (key, bytes) => {
        if (key.startsWith('github-v1/objects/')) {
          await new Promise(resolve => setImmediate(resolve));
          activeBytes -= bytes.length; writes++;
        } else assert.equal(writes, files.length, 'Metadata must follow every completed body');
        puts.push(key);
      } },
    });
    assert.equal(activeBytes, 0);
    assert.equal(peakBytes, maxInFlightBytes, 'Small files use available slots within their byte reservation');
    assert.equal(puts.at(-1), readyKey(mediaRepo, mediaRev));
  }
});
test('a failed body releases reservations and never publishes readiness', async () => {
  const files = Array.from({ length: 8 }, (_, i) => makeFile(`icons/${i}.webp`, String(i).padStart(10, '0')));
  const puts = [];
  await assert.rejects(mirrorRevision({ repository: mediaRepo, revision: mediaRev, files, known: new Map(), concurrency: 8, maxInFlightBytes: 20, log: () => {},
    read: async file => { if (file === files[0]) throw Error('Source unavailable'); return file.body; },
    store: { put: async key => { puts.push(key); } },
  }), /Source unavailable/);
  assert.ok(puts.every(key => key.startsWith('github-v1/objects/')));
  await assert.rejects(mirrorRevision({ repository: mediaRepo, revision: mediaRev, files, known: new Map(), concurrency: 8, maxInFlightBytes: 9 }), /memory budget/);
});

test('verifyReadyPins skips bucket listing when all receipts exist, returns null on 404, and rejects corrupt receipts', async () => {
  const f = memoryStore(), git = gitSources();
  const pins = [{ repository: 'arkpedia-data', revision: dataRev }];
  await publishUnifiedAssets(await planUnifiedAssets(pins, f.store, git.source), f.store, budgets);
  const storeWithNoList = {
    get: async key => {
      if (!f.objects.has(key)) throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
      return f.objects.get(key);
    },
    list: async () => { throw new Error('verifyReadyPins must never list the bucket'); },
  };
  const verified = await verifyReadyPins(pins, storeWithNoList);
  assert.ok(verified);
  assert.deepEqual(verified.identities, [
    { repository: 'arkpedia-data', revision: dataRev, reused: true },
    { repository: mediaRepo, revision: mediaRev, reused: true },
  ]);

  // Missing transitive dependency falls back to null.
  f.objects.delete(`__ready/${mediaRepo}/${mediaRev}`);
  assert.equal(await verifyReadyPins(pins, storeWithNoList), null);

  // Corrupt receipt fails closed rather than silently falling back.
  f.objects.set(`__ready/${mediaRepo}/${mediaRev}`, Buffer.from('{bad-json'));
  await assert.rejects(verifyReadyPins(pins, storeWithNoList));
});

test('scoped inventory avoids listing unrelated media prefixes on data-only releases and preserves exact totalBytes', async () => {
  const f = memoryStore();
  const listedPrefixes = [];
  const controlPuts = [];
  const trackedStore = {
    ...f.store,
    list: async prefix => {
      listedPrefixes.push(prefix);
      return f.store.list(prefix);
    },
    putControl: async (key, body) => {
      controlPuts.push(key);
      f.objects.set(key, Buffer.from(body));
    },
  };
  const git = gitSources();

  // First publish bootstraps __control/inventory-totals.json via full listing.
  const plan1 = await planUnifiedAssets([{ repository: 'arkpedia-data', revision: oldRev }], trackedStore, git.source);
  assert.equal(plan1.summary.scopedInventory, false);
  assert.deepEqual(listedPrefixes, ['']);
  await publishUnifiedAssets(plan1, trackedStore, budgets);
  assert.deepEqual(controlPuts, ['__control/inventory-totals.json']);

  // Second publish (data-only release reusing mediaRev) must ONLY list github-v1/, never arkpedia/ or ''!
  listedPrefixes.length = 0;
  const plan2 = await planUnifiedAssets([{ repository: 'arkpedia-data', revision: dataRev }], trackedStore, git.source);
  assert.equal(plan2.summary.scopedInventory, true);
  assert.deepEqual(listedPrefixes, ['github-v1/']);
  assert.equal(plan2.summary.existingBytes, plan1.summary.totalBytes);
  await publishUnifiedAssets(plan2, trackedStore, budgets);

  // Verify stored inventory totals match a full bucket recount exactly.
  const totals = JSON.parse(f.objects.get('__control/inventory-totals.json'));
  const savedSum = Object.values(totals.prefixBytes).reduce((s, n) => s + n, 0);
  let actualSum = 0;
  for (const [k, v] of f.objects) if (k !== '__control/inventory-totals.json') actualSum += v.length;
  assert.equal(savedSum, actualSum);
});
