import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { build } from 'esbuild';
import { decodePathParams } from 'next/dist/server/lib/router-utils/decode-path-params.js';
import queueCache from '@opennextjs/cloudflare/overrides/queue/queue-cache';
import { recordPageRead } from '../../lib/cloudflare/pageRoutes.ts';
import { pageRefreshQueue } from '../../lib/cloudflare/pageRefreshQueue.ts';
import { patchQueueSource } from '../build/patch-opennext-queue.mjs';

// Exercise the installed queue that OpenNext compiles, replacing only the runtime
// base class. This catches an install/build that silently drops the timeout fix.
const require = createRequire(import.meta.url);
const file = require.resolve('@opennextjs/cloudflare/durable-objects/queue');
const source = readFileSync(file, 'utf8');
const bundle = await build({
  stdin: { contents: source, resolveDir: dirname(file), sourcefile: file },
  bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'durable-object-test-runtime', setup(builder) {
    builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'base', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }' }));
  } }],
});
const { DOQueueHandler } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const message = (id = 'version-a') => ({ MessageGroupId: 'revalidate-0', MessageDeduplicationId: id, MessageBody: { host: 'www.arkpedia.net', url: '/operators/Closure', lastModified: 0 } });

function fixture(t, fetch) {
  const timers = new Map(), work = [], alarms = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    const handle = {};
    timers.set(handle, { callback, delay });
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', handle => timers.delete(handle));
  t.mock.method(console, 'error', () => {});
  const ctx = { storage: { getAlarm: async () => null, setAlarm: async at => alarms.push(at) }, waitUntil: promise => work.push(promise), blockConcurrencyWhile: fn => fn() };
  const queue = new DOQueueHandler(ctx, { WORKER_SELF_REFERENCE: { fetch }, NEXT_CACHE_DO_QUEUE_DISABLE_SQLITE: 'true' });
  return { queue, timers, alarms, work };
}

test('the installed queue has the idempotent patch and rejects upstream drift', () => {
  assert.match(source, /clearTimeout\(timeout\)/);
  assert.doesNotMatch(source, /AbortSignal\.timeout/);
  assert.equal(patchQueueSource(source), source);
  assert.throws(() => patchQueueSource('different upstream implementation'), /no longer matches/);
  assert.throws(() => patchQueueSource(source.replace('this.finishRetry(msg.MessageDeduplicationId);', '')), /no longer matches/);
});

test('successful refresh leaves no timer keeping the object awake', async t => {
  let signal;
  const { queue, timers, work } = fixture(t, async (_url, options) => {
    assert.equal(timers.size, 1, 'the timeout protects the pending fetch');
    signal = options.signal;
    return new Response(null, { headers: { 'x-nextjs-cache': 'REVALIDATED' } });
  });
  await queue.revalidate(message());
  await Promise.all(work);
  assert.equal(signal.aborted, false);
  assert.equal(timers.size, 0);
  assert.equal(queue.ongoingRevalidations.size, 0);
  assert.equal(queue.routeInFailedState.size, 0);
});

test('network failure clears the timer and retains the retry alarm', async t => {
  const { queue, timers, work, alarms } = fixture(t, async () => { throw new Error('network failure'); });
  await queue.revalidate(message());
  await Promise.all(work);
  assert.equal(timers.size, 0);
  assert.equal(queue.ongoingRevalidations.size, 0);
  assert.equal(queue.routeInFailedState.size, 1);
  assert.equal(alarms.length, 1);
});

test('a stalled refresh still aborts at ten seconds and schedules a retry', async t => {
  let signal;
  const { queue, timers, work, alarms } = fixture(t, (_url, options) => {
    signal = options.signal;
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  await queue.revalidate(message());
  assert.equal(timers.size, 1);
  const [{ callback, delay }] = timers.values();
  assert.equal(delay, 10_000);
  callback();
  await Promise.all(work);
  assert.equal(signal.reason.name, 'TimeoutError');
  assert.equal(timers.size, 0);
  assert.equal(queue.routeInFailedState.size, 1);
  assert.equal(alarms.length, 1);
});

test('completing one refresh preserves another refresh timeout', async t => {
  const pending = [];
  const { queue, timers, work } = fixture(t, () => new Promise(resolve => pending.push(resolve)));
  await queue.revalidate(message('a'));
  await queue.revalidate(message('b'));
  assert.equal(timers.size, 2);
  pending[0](new Response(null, { headers: { 'x-nextjs-cache': 'REVALIDATED' } }));
  await work[0];
  assert.equal(timers.size, 1);
  pending[1](new Response(null, { headers: { 'x-nextjs-cache': 'REVALIDATED' } }));
  await work[1];
  assert.equal(timers.size, 0);
});

test('regional deduplication skips duplicates, allows new versions and retries failed acknowledgements', async t => {
  const entries = new Map(), sent = [];
  const cache = { match: async key => entries.get(key), put: async (key, value) => { entries.set(key, value); } };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'caches', previous); else delete globalThis.caches; });
  let fail = false;
  const queue = queueCache({ name: 'test-queue', send: async msg => { sent.push(msg.MessageDeduplicationId); if (fail) throw new Error('queue unavailable'); } }, { regionalCacheTtlSec: 5, waitForQueueAck: true });
  t.mock.method(console, 'error', () => {});
  await queue.send(message());
  // Use a second isolate's local cache to exercise the shared regional cache.
  queue.localCache.clear();
  await queue.send(message());
  await queue.send(message('version-b'));
  assert.deepEqual(sent, ['version-a', 'version-b']);
  assert.ok([...entries.values()].every(response => response.headers.get('cache-control') === 'max-age=5'));
  fail = true;
  await queue.send(message('version-c'));
  fail = false;
  await queue.send(message('version-c'));
  assert.deepEqual(sent, ['version-a', 'version-b', 'version-c', 'version-c']);
});

const refreshed = () => new Response(null, { headers: { 'x-nextjs-cache': 'REVALIDATED' } });

function region(t, send) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const symbol = Symbol.for('__cloudflare-context__');
  const prior = Object.getOwnPropertyDescriptor(globalThis, symbol);
  const context = {};
  Object.defineProperty(globalThis, symbol, { configurable: true, value: context });
  const build = process.env.OPEN_NEXT_BUILD_ID;
  process.env.OPEN_NEXT_BUILD_ID = 'current';
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => ({
    match: async () => undefined, put: async () => {},
  }) } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else delete globalThis.caches;
    if (prior) Object.defineProperty(globalThis, symbol, prior);
    else delete globalThis[symbol];
    if (build === undefined) delete process.env.OPEN_NEXT_BUILD_ID;
    else process.env.OPEN_NEXT_BUILD_ID = build;
  });
  return () => {
    const queue = pageRefreshQueue({ name: 'queue', send });
    return {
      send(msg, generation = msg.MessageBody.lastModified) {
        const path = decodePathParams(msg.MessageBody.url);
        recordPageRead(context, { key: `/route-cache/PAGES/${'a'.repeat(64)}/$${path}`, lastModified: generation });
        return queue.send(msg);
      },
    };
  };
}

const stale = (format, fields = {}) => ({
  ...message(format), MessageBody: { ...message().MessageBody, eTag: `"${format}"`, lastModified: 123456, ...fields },
});

test('HTML and data share one operator refresh within and across regions, including a failed render', async t => {
  const requests = [], delivered = [];
  let release;
  const { queue, work } = fixture(t, url => {
    requests.push(url);
    return new Promise(resolve => { release = resolve; });
  });
  const connect = region(t, msg => { delivered.push(msg); return queue.revalidate(msg); });
  const first = connect();
  await first.send(stale('html'));
  await first.send(stale('json'));
  assert.equal(delivered.length, 1, 'the regional cache remembers the acknowledgement');
  await connect().send(stale('json'));
  assert.deepEqual(delivered.map(msg => msg.MessageBody.eTag), ['"html"', '"json"']);
  assert.equal(delivered[0].MessageDeduplicationId, delivered[1].MessageDeduplicationId);
  assert.equal(requests.length, 1, 'both regions use the same Durable Object lock');
  release(new Response(null, { status: 500 }));
  await Promise.all(work);
  await connect().send(stale('json'));
  assert.equal(requests.length, 1, 'the pending retry covers both formats');
  assert.equal(queue.routeInFailedState.size, 1);
});

test('operator refreshes isolate versions, hosts, builds and paths even with identical body ETags', async t => {
  const { queue, work } = fixture(t, () => gate);
  let release;
  const gate = new Promise(resolve => { release = () => resolve(refreshed()); });
  const connect = region(t, msg => queue.revalidate(msg));
  const local = connect();
  await local.send(stale('same'));
  await local.send(stale('same', { lastModified: 123457 }));
  await local.send(stale('same', { host: 'different.invalid' }));
  await local.send(stale('same', { url: '/operators/Vigil' }));
  process.env.OPEN_NEXT_BUILD_ID = 'new-build';
  await local.send(stale('same'));
  assert.equal(queue.ongoingRevalidations.size, 5);
  release();
  await Promise.all(work);
});

test('guarded public HTML and data share exactly one refresh for the same stored generation', async t => {
  const sent = [];
  const local = region(t, async msg => { sent.push(msg); })();
  const routes = ['/operators', '/events/Shatterpoint', '/stages/content/act10d5', '/schedule',
    '/base', '/skin-planner', '/pull-planner', '/dps-calculator', '/operators/Mr.%20Nothing', '/events/%61', '/events/a', '/events/Tactical%20Support%20%231'];
  for (const url of routes) {
    await local.send(stale('html', { url }));
    await local.send(stale('json', { url }));
  }
  assert.deepEqual(sent.map(msg => msg.MessageBody.url), routes);
  const other = { ...stale('json', { url: '/schedule' }), MessageGroupId: 'revalidate-1' };
  await local.send(other);
  assert.equal(new Set(sent.map(msg => msg.MessageDeduplicationId)).size, routes.length + 1);
});

test('preserves original IDs for other routes and missing or invalidated generations', async t => {
  const sent = [];
  const local = region(t, async msg => { sent.push(msg); })();
  const inputs = [
    stale('account', { url: '/account' }), stale('other', { url: '/about' }),
    stale('unknown', { lastModified: 0 }), stale('invalidated', { lastModified: 1 }),
  ];
  for (const msg of inputs) await local.send(msg);
  const redirect = stale('redirect', { url: '/events/Closure' }), missing = stale('missing', { url: '/schedule' });
  await local.send(redirect, 0);
  await local.send(missing, 123457);
  inputs.push(redirect, missing);
  delete process.env.OPEN_NEXT_BUILD_ID;
  const noBuild = stale('no-build');
  await local.send(noBuild);
  assert.deepEqual(sent, [...inputs, noBuild]);
});

// Durable Object state survives a cold start even though its queues in memory do not.
function persistentQueue(t, fetch, maxRevalidations = 5) {
  const db = new DatabaseSync(':memory:');
  db.function('unixepoch', () => Math.floor(Date.now() / 1000));
  const before = process.env.__OPEN_NEXT_BUILD_ID;
  process.env.__OPEN_NEXT_BUILD_ID = 'test-build';
  t.after(() => {
    db.close();
    if (before === undefined) delete process.env.__OPEN_NEXT_BUILD_ID;
    else process.env.__OPEN_NEXT_BUILD_ID = before;
  });
  t.mock.method(console, 'error', () => {});
  let scheduled = null, queue;
  const work = [];
  const storage = {
    sql: { exec(sql, ...params) {
      const rows = db.prepare(sql).all(...params);
      return Object.assign(rows, { toArray: () => rows });
    } },
    getAlarm: async () => scheduled,
    setAlarm: async at => { scheduled = at; },
  };
  return {
    async start() {
      let ready;
      const ctx = { storage, waitUntil: p => work.push(p), blockConcurrencyWhile: fn => { ready = fn(); } };
      queue = new DOQueueHandler(ctx, {
        WORKER_SELF_REFERENCE: { fetch }, NEXT_CACHE_DO_QUEUE_MAX_RETRIES: '2',
        NEXT_CACHE_DO_QUEUE_MAX_REVALIDATION: String(maxRevalidations),
      });
      await ready;
    },
    async send(msg) { await queue.revalidate(msg); await Promise.all(work.splice(0)); },
    async fire() {
      if (scheduled === null) return;
      scheduled = null;
      await queue.alarm();
    },
    pending: () => db.prepare('SELECT id FROM failed_state ORDER BY id').all().map(row => row.id),
    alarm: () => scheduled,
  };
}

test('cold starts retry an interrupted page once and never replay a completed retry', async t => {
  let requests = 0;
  const worker = persistentQueue(t, async () => ++requests === 1 ? new Response(null, { status: 500 }) : refreshed());
  await worker.start();
  await worker.send(message());
  assert.deepEqual(worker.pending(), ['version-a']);
  for (let i = 0; i < 10; i++) {
    await worker.start();
    await worker.fire();
  }
  assert.equal(requests, 2, 'one failure and one successful retry across ten restarts');
  assert.deepEqual(worker.pending(), []);
  assert.equal(worker.alarm(), null);
});

test('terminal failures retire their retry and never prevent the next request', async t => {
  const outcomes = [500, 404, 500, 500, 500, 200];
  const worker = persistentQueue(t, async () => {
    const status = outcomes.shift();
    return status === 200 ? refreshed() : new Response(null, { status });
  });
  await worker.start();
  await worker.send(message('missing'));
  await worker.fire();
  assert.deepEqual(worker.pending(), []);
  await worker.send(message('exhausted'));
  await worker.fire();
  assert.deepEqual(worker.pending(), ['exhausted']);
  await worker.fire();
  await worker.start();
  assert.deepEqual(worker.pending(), []);
  assert.equal(worker.alarm(), null);
  await worker.send(message('exhausted'));
  assert.deepEqual(outcomes, []);
});

test('finishing a retry keeps a later alarm for the other page', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let requests = 0;
  const worker = persistentQueue(t, async () => ++requests <= 2 ? new Response(null, { status: 500 }) : refreshed());
  await worker.start();
  await worker.send(message('first'));
  now += 500;
  const second = message('second');
  second.MessageBody.url = '/schedule';
  await worker.send(second);
  // An early alarm handles the first pending retry. The next still needs its turn.
  await worker.fire();
  assert.deepEqual(worker.pending(), ['second']);
  assert.ok(worker.alarm() > now);
  now = worker.alarm();
  await worker.fire();
  assert.deepEqual(worker.pending(), []);
  assert.equal(requests, 4);
});

test('duplicate waiters share a refresh when a saturated queue opens, even if it fails', async t => {
  const requests = [];
  let release;
  const { queue, work } = fixture(t, url => {
    requests.push(url);
    if (requests.length === 1) return new Promise(resolve => { release = resolve; });
    return Promise.resolve(new Response(null, { status: 500 }));
  });
  queue.maxRevalidations = 1;
  const blocker = message('blocker');
  blocker.MessageBody.url = '/schedule';
  await queue.revalidate(blocker);
  const pending = Array.from({ length: 10 }, () => queue.revalidate(message()));
  release(refreshed());
  await Promise.all(pending);
  await Promise.all(work);
  assert.equal(requests.length, 2, 'the blocker and one render for ten identical waiters');
  assert.equal(queue.routeInFailedState.get('version-a').retryCount, 1, 'duplicates did not spend the retry budget');
});

test('different versions and routes waiting for capacity all refresh', async t => {
  const requests = [];
  let release;
  const { queue, work } = fixture(t, url => {
    requests.push(new URL(url).pathname);
    if (requests.length === 1) return new Promise(resolve => { release = resolve; });
    return Promise.resolve(refreshed());
  });
  queue.maxRevalidations = 1;
  await queue.revalidate(message());
  const newer = message('version-b'), other = message('different-route');
  newer.MessageBody.lastModified = 12345;
  other.MessageBody.url = '/events/New';
  const waiting = [queue.revalidate(newer), queue.revalidate(other)];
  release(refreshed());
  await Promise.all(waiting);
  await Promise.all(work);
  assert.deepEqual(requests.sort(), ['/events/New', '/operators/Closure', '/operators/Closure']);
});

test('a persisted success for one version cannot skip a different version already waiting on that route', async t => {
  const requests = [];
  let release;
  const worker = persistentQueue(t, async url => {
    requests.push(new URL(url).pathname);
    if (requests.length === 1) return new Promise(resolve => { release = resolve; });
    return refreshed();
  }, 1);
  await worker.start();
  const first = worker.send(message());
  const newer = message('version-b');
  // Both versions predate the first successful render. SQLite records successes by
  // host/path only, so rechecking its timestamp after waiting would lose version B.
  newer.MessageBody.lastModified = Date.now() - 3000;
  const waiting = Array.from({ length: 10 }, () => worker.send(newer));
  release(refreshed());
  await Promise.all([first, ...waiting]);
  assert.deepEqual(requests, ['/operators/Closure', '/operators/Closure']);
  await worker.start();
  assert.deepEqual(worker.pending(), []);
  assert.equal(worker.alarm(), null);
  await worker.send(newer);
  assert.equal(requests.length, 2, 'the normal freshness check still skips stale copies on arrival');
});

test('identical waiters spend one persisted retry and leave no state to replay', async t => {
  let requests = 0, release;
  const worker = persistentQueue(t, async () => {
    if (++requests === 1) return new Promise(resolve => { release = resolve; });
    return requests === 2 ? new Response(null, { status: 500 }) : refreshed();
  }, 1);
  await worker.start();
  const blocker = message('blocker');
  blocker.MessageBody.url = '/schedule';
  const first = worker.send(blocker);
  const waiting = Array.from({ length: 10 }, () => worker.send(message()));
  release(refreshed());
  await Promise.all([first, ...waiting]);
  assert.equal(requests, 2);
  assert.deepEqual(worker.pending(), ['version-a']);
  await worker.start();
  await worker.fire();
  await worker.start();
  assert.equal(requests, 3);
  assert.deepEqual(worker.pending(), []);
  assert.equal(worker.alarm(), null);
});

test('a REVALIDATED response only suppresses an unchanged R2 generation for one minute', async t => {
  let now = 1_800_000_000_000, requests = 0;
  t.mock.method(Date, 'now', () => now);
  const worker = persistentQueue(t, async () => { requests++; return refreshed(); });
  const old = message('same-stale-page');
  old.MessageBody.lastModified = now - 900_000;
  await worker.start();
  await worker.send(old);
  now += 59_000;
  await worker.start();
  await worker.send(old);
  assert.equal(requests, 1);
  now += 1_000;
  await worker.send(old);
  await worker.send(old);
  assert.equal(requests, 2, 'the same stale version can retry after a failed R2 commit');
  assert.deepEqual(worker.pending(), []);
  assert.equal(worker.alarm(), null);
});
