import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  PROPAGATION_WAIT_MS,
  STATE_KEY,
  refreshChangedRelease,
} from '../deploy/content-refresh-cron.mjs';

const RELEASE_A = 'a'.repeat(64);
const RELEASE_B = 'b'.repeat(64);

function createMemoryBucket() {
  const store = new Map();
  return {
    store,
    async get(key) {
      if (!store.has(key)) return null;
      const value = store.get(key);
      return { etag: value, async text() { return value; } };
    },
    async put(key, value, { onlyIf }) {
      if (onlyIf.etagDoesNotMatch === '*' && store.has(key)) return null;
      if (onlyIf.etagMatches && onlyIf.etagMatches !== store.get(key)) return null;
      store.set(key, String(value));
      return { etag: value };
    },
  };
}

function pointerFetchFor(getRelease) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return new Response(JSON.stringify({ release: getRelease() }), { status: 200 });
  };
  return { calls, fetchImpl };
}

test('content refresh cron returns disabled when secret or bucket is missing', async () => {
  assert.deepEqual(await refreshChangedRelease({}), { action: 'disabled' });
  assert.deepEqual(
    await refreshChangedRelease({ ARKPEDIA_RELEASE_REFRESH_SECRET: 's3cret' }),
    { action: 'disabled' },
  );
  assert.deepEqual(
    await refreshChangedRelease({ NEXT_INC_CACHE_R2_BUCKET: createMemoryBucket() }),
    { action: 'disabled' },
  );
});

test('content refresh cron queues on first sighting, waits for propagation, refreshes once, and retries on failure', async () => {
  let currentRelease = RELEASE_A;
  let currentTime = 1_000_000;
  let nextStatus = 200;
  const appCalls = [];
  const bucket = createMemoryBucket();
  const pointer = pointerFetchFor(() => currentRelease);
  const env = {
    ARKPEDIA_RELEASE_REFRESH_SECRET: 'top-secret',
    NEXT_INC_CACHE_R2_BUCKET: bucket,
  };
  const appFetch = async (request) => {
    appCalls.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.get('authorization'),
    });
    assert.equal(request.headers.get('x-arkpedia-release'), currentRelease);
    const initial = JSON.parse(bucket.store.get(STATE_KEY));
    assert.equal(request.headers.get('x-arkpedia-sweep'), String(initial.seenAt));
    if (nextStatus === 200) bucket.store.set(STATE_KEY, JSON.stringify({ ...initial, refreshed: true }));
    return new Response('ok', { status: nextStatus });
  };

  const run = () => refreshChangedRelease(env, {
    appFetch, build: 'current',
    fetchImpl: pointer.fetchImpl,
    now: () => currentTime,
  });

  // First sighting records state without calling appFetch.
  assert.deepEqual(await run(), { action: 'queued', release: RELEASE_A });
  assert.equal(appCalls.length, 0);
  assert.deepEqual(pointer.calls, ['https://raw.githubusercontent.com/arkpedia/arkpedia-data/live/current.json']);

  // Before PROPAGATION_WAIT_MS, stays waiting.
  currentTime += PROPAGATION_WAIT_MS - 1;
  assert.deepEqual(await run(), { action: 'waiting', release: RELEASE_A });
  assert.equal(appCalls.length, 0);

  // If /api/release-refresh returns 500, throws and leaves refreshed: false so next tick retries.
  currentTime += 1;
  nextStatus = 500;
  await assert.rejects(run, /revalidation failed \(500\)/);
  assert.equal(JSON.parse(bucket.store.get(STATE_KEY)).refreshed, false);

  // Next tick retries and succeeds.
  nextStatus = 200;
  currentTime += 60_000;
  assert.deepEqual(await run(), { action: 'refreshed', release: RELEASE_A });
  assert.equal(appCalls.length, 2);
  assert.deepEqual(appCalls[1], {
    method: 'POST',
    url: 'https://www.arkpedia.net/api/release-refresh',
    authorization: 'Bearer top-secret',
  });
  assert.equal(JSON.parse(bucket.store.get(STATE_KEY)).refreshed, true);

  // Subsequent ticks do not re-trigger while release stays the same.
  currentTime += 300_000;
  assert.deepEqual(await run(), { action: 'unchanged', release: RELEASE_A });
  assert.equal(appCalls.length, 2);

  // New release resets state and waits again before refreshing.
  currentRelease = RELEASE_B;
  assert.deepEqual(await run(), { action: 'queued', release: RELEASE_B });
  currentTime += PROPAGATION_WAIT_MS;
  assert.deepEqual(await run(), { action: 'refreshed', release: RELEASE_B });
  assert.equal(appCalls.length, 3);
});

test('wrangler.jsonc schedules the 5-minute cron and production-worker wires it', () => {
  const wranglerRaw = fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const wrangler = JSON.parse(wranglerRaw);
  assert.ok(wrangler.triggers.crons.includes('*/5 * * * *'));

  const workerSrc = fs.readFileSync('scripts/deploy/production-worker.mjs', 'utf8');
  assert.match(workerSrc, /refreshChangedRelease/);
  assert.match(workerSrc, /event\.cron === '\*\/5 \* \* \* \*'/);
});


test('a successful HTTP status without a matching stored receipt does not acknowledge a release', async () => {
  const bucket = createMemoryBucket();
  const env = { NEXT_INC_CACHE_R2_BUCKET: bucket, ARKPEDIA_RELEASE_REFRESH_SECRET: 'fixture' };
  const fetchImpl = pointerFetchFor(() => RELEASE_A).fetchImpl;
  let now = 1_000_000;
  const run = build => refreshChangedRelease(env, { build, fetchImpl, now: () => now, appFetch: async () => new Response(null) });
  assert.equal((await run('new')).action, 'queued');
  now += PROPAGATION_WAIT_MS;
  await assert.rejects(run('new'), /Missing completed/);
  assert.equal(JSON.parse(bucket.store.get(STATE_KEY)).refreshed, false);
  assert.equal((await run('restored')).action, 'queued');
  assert.equal(JSON.parse(bucket.store.get(STATE_KEY)).build, 'restored');
});
