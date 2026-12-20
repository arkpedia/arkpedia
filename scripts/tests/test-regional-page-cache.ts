import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { test, type TestContext } from 'node:test';
import { getRouteCacheKey } from 'next/dist/server/lib/route-cache-key';
import type { RouteKind } from 'next/dist/server/route-kind';
import r2Cache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import { operatorPageCache } from '../../lib/cloudflare/operatorPageCache';
import { keepAtLeast, regionalPageCache, REGIONAL_COPY_SECONDS } from '../../lib/cloudflare/regionalPageCache';

/*
 * The Worker keeps a day-long copy of each page in the data centre that served it
 * (lib/cloudflare/regionalPageCache.ts). The lifetime is set inside OpenNext's regional cache,
 * which is not public API, so this runs the real regional cache against a stand-in for
 * Cloudflare's Cache: an OpenNext upgrade that moves it fails here, not as pages that quietly
 * cross the Atlantic again.
 */

class MemoryCache {
  entries = new Map<string, { body: string; cacheControl: string | null }>();
  async put(request: RequestInfo | URL, response: Response) {
    this.entries.set(String(request), { body: await response.text(), cacheControl: response.headers.get('cache-control') });
  }
  async match(request: RequestInfo | URL) {
    const entry = this.entries.get(String(request));
    return entry ? new Response(entry.body, { headers: entry.cacheControl ? { 'cache-control': entry.cacheControl } : {} }) : undefined;
  }
  async delete(request: RequestInfo | URL) { return this.entries.delete(String(request)); }
}

test('a page cached with a 60 s revalidate time keeps its regional copy for a day', async () => {
  const memory = new MemoryCache();
  (globalThis as { caches?: unknown }).caches = { open: async () => memory };
  const store = {
    name: 'test-store',
    async get() { return null; },
    async set() {},
    async delete() {},
  };
  const cache = regionalPageCache(store as unknown as Parameters<typeof regionalPageCache>[0]);
  await cache.set('/operators', { type: 'page', html: '<p>roster</p>', json: {}, revalidate: 60 } as never, 'cache');
  const [[key, entry]] = [...memory.entries];
  assert.match(key, /\/operators\.cache$/, 'the regional cache stored the page');
  assert.equal(entry.cacheControl, `max-age=${REGIONAL_COPY_SECONDS}`, 'a day, not the page\'s 60 s');
  assert.match(entry.body, /roster/);
});

test('a lifetime longer than the floor is kept as it is', async () => {
  const memory = new MemoryCache();
  await keepAtLeast(memory as unknown as Cache, 3600).put('http://cache.local/a', new Response('x', { headers: { 'cache-control': 'max-age=90000' } }));
  await keepAtLeast(memory as unknown as Cache, 3600).put('http://cache.local/b', new Response('y', { headers: { 'cache-control': 'max-age=60' } }));
  assert.equal(memory.entries.get('http://cache.local/a')?.cacheControl, 'max-age=90000');
  assert.equal(memory.entries.get('http://cache.local/b')?.cacheControl, 'max-age=3600');
});

const operator = getRouteCacheKey('/operators/Surtr', { kind: 'PAGES' as RouteKind, sourceRoute: '/operators/[name]' });
const page = (html: string) => ({ type: 'page' as const, html, json: { html }, revalidate: 900 });

// Use separate middleware and server caches in each request, backed by one R2 object.
function operatorFixture(t: TestContext, key = operator) {
  const requests = new AsyncLocalStorage<{ memory: MemoryCache }>();
  const pending: Promise<unknown>[] = [], attempts: string[] = [];
  const object = { body: '', version: 0, onConflict: () => {}, beforeRepair: () => {} };
  const store = (body: string) => { object.body = body; object.version++; };
  const bucket = {
    async get() {
      const { body, version } = object;
      return body ? { uploaded: new Date(version), etag: String(version), json: async () => JSON.parse(body), text: async () => body } : null;
    },
    async put(key: string, body: string, options?: { onlyIf: { etagMatches?: string; etagDoesNotMatch?: string } }) {
      assert.match(key, /^pages\/test-build\/[a-f0-9]{64}\.cache$/);
      const condition = options?.onlyIf;
      attempts.push(condition?.etagDoesNotMatch ?? condition?.etagMatches ?? 'refresh');
      if (condition?.etagDoesNotMatch === '*' && object.body) { object.onConflict(); return null; }
      if (condition?.etagMatches) {
        object.beforeRepair();
        if (condition.etagMatches !== String(object.version)) return null;
      }
      store(body);
      return { uploaded: new Date(object.version) };
    },
  };
  const previous = process.env.OPEN_NEXT_BUILD_ID;
  process.env.OPEN_NEXT_BUILD_ID = 'test-build';
  t.after(() => {
    if (previous) process.env.OPEN_NEXT_BUILD_ID = previous;
    else delete process.env.OPEN_NEXT_BUILD_ID;
  });
  for (const [key, getter] of [
    [Symbol.for('__cloudflare-context__'), () => requests.getStore()],
    ['caches', () => ({ open: async () => requests.getStore()?.memory })],
  ] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, get: getter });
    t.after(() => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); });
  }
  function request() {
    const env = { NEXT_INC_CACHE_R2_BUCKET: bucket, NEXT_INC_CACHE_R2_PREFIX: 'pages' };
    const context = { memory: new MemoryCache(), env, ctx: { waitUntil: (promise: Promise<unknown>) => pending.push(promise) } };
    const middleware = operatorPageCache(r2Cache), server = operatorPageCache(r2Cache);
    const read = () => requests.run(context, () => server.get(key, 'cache'));
    return {
      intercept: () => requests.run(context, () => middleware.get(key)),
      read,
      write: (html: string) => requests.run(context, () => server.set(key, page(html), 'cache')),
      copy: () => {
        const entry = [...context.memory.entries.values()][0];
        return entry && JSON.parse(entry.body);
      },
    };
  }
  const miss = async () => {
    const reader = request();
    assert.equal(await reader.intercept(), null);
    assert.equal(await reader.read(), null);
    return reader;
  };
  return { request, miss, attempts, store, object, flush: () => Promise.all(pending) };
}

test('overlapping cold operator HTML and data requests agree on the winning page and R2 timestamp', async t => {
  const { miss, object, attempts } = operatorFixture(t);
  const [html, data] = await Promise.all([miss(), miss()]);
  await Promise.all([html.write('first'), data.write('second')]);
  assert.deepEqual(attempts, ['*', '*']);
  assert.equal(object.version, 1);
  assert.deepEqual(html.copy(), { value: page('first'), lastModified: 1 });
  assert.deepEqual(data.copy(), html.copy());
});

test('a second read finding a page or a forced refresh always renews the generation, even with equal bytes', async t => {
  const { request, store, attempts, flush } = operatorFixture(t);
  const reader = request();
  assert.equal(await reader.intercept(), null);
  store(JSON.stringify(page('first')));
  assert.deepEqual((await reader.read())?.value, page('first'));
  await flush();
  await reader.write('first');
  assert.equal(reader.copy().lastModified, 2);
  const forced = request();
  await forced.read();
  await flush();
  await forced.write('updated');
  assert.deepEqual(attempts, ['refresh', 'refresh']);
  assert.deepEqual(forced.copy(), { value: page('updated'), lastModified: 3 });
});

test('a rejected operator create only repairs broken JSON if the same object still exists', async t => {
  const { miss, store, object, attempts } = operatorFixture(t);
  const first = await miss();
  store('{');
  await first.write('fixed');
  assert.deepEqual(first.copy().value, page('fixed'));
  store('');
  const second = await miss();
  store('{"type":"page"}');
  object.beforeRepair = () => store(JSON.stringify(page('newer')));
  await second.write('stale');
  assert.deepEqual(attempts, ['*', '1', '*', '4']);
  assert.equal(second.copy(), undefined);
  assert.deepEqual(JSON.parse(object.body), page('newer'));
});

test('a winner deleted before the follow-up read leaves the page retryable', async t => {
  const { miss, object, store, attempts } = operatorFixture(t);
  const first = await miss();
  store(JSON.stringify(page('winner')));
  object.onConflict = () => store('');
  await first.write('loser');
  assert.equal(first.copy(), undefined);
  const retry = await miss();
  await retry.write('retry');
  assert.deepEqual(attempts, ['*', '*']);
  assert.deepEqual(retry.copy().value, page('retry'));
});

test('a forced update during a cold render takes precedence, including a redirect', async t => {
  const { miss, request, store, object, attempts } = operatorFixture(t);
  const delayed = await miss();
  const forced = request();
  assert.equal(await forced.read(), null);
  await forced.write('newer');
  await delayed.write('older');
  assert.deepEqual(delayed.copy(), forced.copy());
  store('');
  const second = await miss();
  const redirect = { type: 'redirect', props: { __N_REDIRECT: '/operators' } };
  store(JSON.stringify(redirect));
  await second.write('obsolete');
  assert.deepEqual(second.copy().value, redirect);
  assert.deepEqual(JSON.parse(object.body), redirect);
  assert.deepEqual(attempts, ['refresh', '*', '*']);
});


test('the guarded public routes protect a cold pair and renew equal bytes on a forced refresh', async t => {
  t.mock.method(console, 'info', () => {});
  for (const path of ['/operators', '/schedule', '/base', '/skin-planner', '/pull-planner',
    '/dps-calculator', '/events/Shatterpoint', '/stages/content/act10d5', '/operators/Mr. Nothing']) {
    const sourceRoute = path.startsWith('/events/') ? '/events/[slug]' : path.startsWith('/stages/') ? '/stages/content/[id]'
      : path.startsWith('/operators/') ? '/operators/[name]' : path;
    const key = getRouteCacheKey(path, { kind: 'PAGES' as RouteKind, sourceRoute });
    await t.test(path, async t => {
      const { miss, request, attempts, object } = operatorFixture(t, key);
      const [first, second] = await Promise.all([miss(), miss()]);
      await first.write('newer');
      await second.write('older');
      assert.deepEqual(first.copy(), second.copy());
      assert.equal(object.version, 1);
      const forced = request();
      await forced.read();
      await forced.write('newer');
      assert.equal(object.version, 2);
      assert.deepEqual(attempts, ['*', '*', 'refresh']);
    });
  }
});

test('a temporary Cache API open or match error falls through to R2 and the same wrapper recovers', async t => {
  const memory = new MemoryCache();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const symbol = Symbol.for('__cloudflare-context__');
  const old = Object.getOwnPropertyDescriptor(globalThis, symbol);
  const pending: Promise<unknown>[] = [];
  let opens = 0, reads = 0;
  Object.defineProperty(globalThis, symbol, { configurable: true, value: { ctx: { waitUntil: (work: Promise<unknown>) => pending.push(work) } } });
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => {
    if (++opens === 1) throw Error('Unavailable');
    return memory;
  } } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, symbol, old);
    else Reflect.deleteProperty(globalThis, symbol);
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else Reflect.deleteProperty(globalThis, 'caches');
  });
  const cache = regionalPageCache({ name: 'fixture', get: async () => ({ value: page('known'), lastModified: ++reads }) } as unknown as Parameters<typeof regionalPageCache>[0]);
  assert.equal((await cache.get('/schedule'))?.lastModified, 1);
  await Promise.all(pending);
  assert.equal(opens, 2);
  assert.equal((await cache.get('/schedule'))?.lastModified, 1, 'the recovered cache was populated');
  await Promise.all(pending);
  assert.equal(reads, 2, 'a regional hit still refreshes from the shared store');
  t.mock.method(memory, 'match', async () => { throw Error('Temporary match failure'); }, { times: 1 });
  assert.equal((await cache.get('/schedule'))?.lastModified, 3);
  await Promise.all(pending);
  assert.equal((await cache.get('/schedule'))?.lastModified, 3);
  await Promise.all(pending);
});

test('a synchronous regional write fault leaves the shared copy usable and later cache writes recover', async t => {
  const memory = new MemoryCache();
  const wrapper = keepAtLeast(memory as unknown as Cache, REGIONAL_COPY_SECONDS);
  t.mock.method(memory, 'put', () => { throw Error('Temporary fault'); }, { times: 1 });
  await wrapper.put('https://www.arkpedia.net/schedule', new Response('first'));
  assert.equal(memory.entries.size, 0);
  await wrapper.put('https://www.arkpedia.net/schedule', new Response('second'));
  assert.equal(memory.entries.size, 1);
});
