import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import test, { type TestContext } from 'node:test';
import type { R2Bucket } from '@cloudflare/workers-types';
import { decodePathParams } from 'next/dist/server/lib/router-utils/decode-path-params';
import { getRouteCacheKey } from 'next/dist/server/lib/route-cache-key';
import type { RouteKind } from 'next/dist/server/route-kind';
import r2Cache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import { operatorPageCache } from '../../lib/cloudflare/operatorPageCache';
import { regeneratePages, PLANNERS, queuePlannerRefresh } from '../../lib/cloudflare/pageRefresh';
import { readRefreshState, STATE_KEY, updateRefreshState } from '../../lib/cloudflare/refreshState.mjs';
import { RELEASE_REFRESH_ROUTES } from '../../lib/content/releaseRefresh';
import { canonicalPublicHref } from '../../lib/nav/publicRoutes';
import { refreshPublicPage } from '../../lib/dashboard/pageMaintenance';
import handler from '../../pages/api/release-refresh';
import { createEdge, readRefreshedRelease, STATE_HEADER } from '../../workers/edge/edge.mjs';
// @ts-expect-error The scheduled handler is a plain Worker module.
import { refreshChangedRelease } from '../deploy/content-refresh-cron.mjs';

const origin = 'https://www.arkpedia.net';
const releaseA = 'a'.repeat(64), releaseB = 'b'.repeat(64);
const build = 'build-A';
const routes = RELEASE_REFRESH_ROUTES.map(canonicalPublicHref);
const detail = new Map([
  ['/operators/Surtr', '/operators/[name]'], ['/events/Shatterpoint', '/events/[slug]'],
  ['/stages/content/act10d5', '/stages/content/[id]'],
  ['/operators/M%C5%82ynar', '/operators/[name]'],
  ['/operators/%D0%A2%D0%BE%D1%81%D0%BA%D0%B0', '/operators/[name]'],
  ['/events/Tactical%20Support%20%231', '/events/[slug]'],
]);
const dataUrl = (path: string) => `/_next/data/${build}${path === '/' ? '/index' : path}.json`;
const routeKey = (path: string) => getRouteCacheKey(decodePathParams(path), { kind: 'PAGES' as RouteKind, sourceRoute: detail.get(path) ?? path });

class Bucket {
  entries = new Map<string, { value: string; uploaded: Date; version: string; etag: string }>();
  conflicts = 0;
  deletes = 0;
  async delete(key: string) { this.deletes++; this.entries.delete(key); }
  beforePut?: (key: string, value: string) => Promise<void>;
  blocked = false;
  failPageReads = false;
  sequence = 0;
  async head(key: string) { return this.entries.get(key) ?? null; }
  async get(key: string) {
    if (this.failPageReads && key.endsWith('.cache')) throw Error('R2 unavailable');
    const item = this.entries.get(key);
    if (!item) return null;
    return { ...item, json: async () => JSON.parse(item.value), text: async () => item.value, body: { cancel() {} } };
  }
  async put(key: string, value: string, options?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }) {
    if (this.blocked && key !== STATE_KEY) throw Error('Write rejected');
    await this.beforePut?.(key, value);
    const before = this.entries.get(key);
    const condition = options?.onlyIf;
    if ((condition?.etagMatches && condition.etagMatches !== before?.etag) || (condition?.etagDoesNotMatch === '*' && before)) {
      this.conflicts++;
      return null;
    }
    const version = String(++this.sequence);
    const result = { value, version, etag: version, uploaded: new Date(Date.now()) };
    this.entries.set(key, result);
    return result;
  }
}

const address = (key: string | Request) => typeof key === 'string' ? key : key.url;
class LocalCache {
  entries = new Map<string, Response>();
  async match(key: string | Request) { return this.entries.get(address(key))?.clone(); }
  async put(key: string | Request, response: Response) { this.entries.set(address(key), response); }
  async delete(key: string | Request) { return this.entries.delete(address(key)); }
}

// One real regional adapter and front cache per location. The synthetic site
// exposes the two bodies and meta headers exactly as the interceptor does.
function fixture(t: TestContext) {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'info', () => {});
  t.mock.method(console, 'error', () => {});
  const r2 = new Bucket(), bucket = r2 as unknown as R2Bucket;
  const env = { NEXT_INC_CACHE_R2_BUCKET: bucket, ARKPEDIA_DEPLOYMENT_ROLE: 'production',
    ARKPEDIA_AUTH_URL: origin, ARKPEDIA_RELEASE_REFRESH_SECRET: 'fixture' };
  const store = { bucket, build, cacheBuild: 'storage-A' };
  const contexts = new AsyncLocalStorage<{ local: LocalCache; env: typeof env; ctx: typeof ctx }>();
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (work: Promise<unknown>) => pending.push(work) };
  for (const [key, value] of Object.entries({ NEXT_BUILD_ID: build, OPEN_NEXT_BUILD_ID: store.cacheBuild,
    ARKPEDIA_AUTH_URL: origin, ARKPEDIA_DEPLOYMENT_ROLE: 'production', ARKPEDIA_RELEASE_REFRESH_SECRET: 'fixture' })) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
  for (const [key, get] of [
    [Symbol.for('__cloudflare-context__'), () => contexts.getStore()],
    ['caches', () => ({ open: async () => contexts.getStore()?.local })],
  ] as const) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, get });
    t.after(() => { if (before) Object.defineProperty(globalThis, key, before); else Reflect.deleteProperty(globalThis, key); });
  }
  const flush = async () => { while (pending.length) await pending.shift(); };
  const region = () => {
    const local = new LocalCache(), front = new LocalCache();
    const adapter = operatorPageCache(r2Cache);
    const edge = createEdge();
    const request = <T>(read: () => Promise<T>) => contexts.run({ env, ctx, local }, read);
    const calls: string[] = [];
    const persist = async (path: string, release: string, revision: number, mismatch = false) => {
      const json = { pageProps: { __contentRelease: { release }, revision } };
      const htmlData = { props: json, page: detail.get(path) ?? path, buildId: build };
      const html = `<script src="/_next/static/${build}/_buildManifest.js"></script>` +
        `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(htmlData)}</script>`;
      if (mismatch) json.pageProps.revision++;
      await adapter.set(routeKey(path), { type: 'page', html, json, revalidate: 3600 }, 'cache');
    };
    const write = (...args: Parameters<typeof persist>) => request(() => persist(...args));
    const cold = (path: string, intercepted: boolean, wait: () => Promise<void>) => request(async () => {
      if (intercepted) assert.equal(await adapter.get(routeKey(path)), null);
      assert.equal(await adapter.get(routeKey(path), 'cache'), null);
      await wait();
      await persist(path, releaseA, 1);
    });
    const stale = (path: string, release: string, revision: number, wait: () => Promise<void>) => request(async () => {
      assert.ok(await adapter.get(routeKey(path), 'cache'));
      await wait();
      await persist(path, release, revision);
    });
    const read = (path: string) => request(async () => {
      const entry = await adapter.get(routeKey(path), 'cache');
      await flush();
      return entry?.value ?? null;
    });
    const retire = (path: string, wait?: () => Promise<void>, observe = true) => request(async () => {
      if (observe) await adapter.get(routeKey(path), 'cache');
      await wait?.();
      await adapter.delete(routeKey(path));
    });
    const redirect = (path: string, target: string) => request(async () => {
      await adapter.get(routeKey(path), 'cache');
      await adapter.set(routeKey(path), { type: 'redirect', props: { __N_REDIRECT: target } }, 'cache');
    });
    const restore = (path: string, revision: number, wait?: () => Promise<void>) => request(async () => {
      assert.equal(await adapter.get(routeKey(path), 'cache'), null);
      await wait?.();
      await persist(path, releaseB, revision);
    });
    const site = { fetch: async (req: Request) => {
      const pathname = new URL(req.url).pathname;
      if (pathname.endsWith('/_buildManifest.js')) return new Response(null);
      calls.push(pathname);
      const data = pathname.startsWith('/_next/data/');
      const address = data ? pathname.slice(`/_next/data/${build}`.length, -5) : pathname;
      const path = canonicalPublicHref(data && address === '/index' ? '/' : address);
      const value = (await request(() => adapter.get(routeKey(path))))?.value;
      if (!value) return new Response('Missing', { status: 404, headers: { 'cache-control': 'private, no-store' } });
      assert.equal(value?.type, 'page');
      return new Response(data ? JSON.stringify(value.json) : value.html, { headers: {
        'content-type': data ? 'application/json' : 'text/html',
        'cache-control': 's-maxage=3600, stale-while-revalidate=86400',
        ...value.meta?.headers as Record<string, string>,
      } });
    } };
    const visit = async (path: string) => {
      const response = await edge(new Request(origin + path), {
        cache: front, site, waitUntil: ctx.waitUntil, refreshedRelease: () => readRefreshedRelease(r2),
      });
      if (response.status === 404) {
        await flush();
        return { revision: 404, release: null, state: response.headers.get(STATE_HEADER), age: null };
      }
      assert.equal(response.status, 200);
      assert.equal(response.headers.has('x-arkpedia-edge-generation'), false);
      const body = await response.text();
      const data = path.startsWith('/_next/data/') ? JSON.parse(body)
        : JSON.parse(body.match(/id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)![1]).props;
      await flush();
      return { revision: data.pageProps.revision, release: data.pageProps.__contentRelease.release,
        state: response.headers.get(STATE_HEADER), age: response.headers.get('age') };
    };
    return { calls, request, visit, write, stale, cold, front, read, retire, redirect, restore };
  };
  const first = region(), second = region();
  const rendered: string[] = [];
  let pointer = releaseB, revision = 2, failure = '';
  const appFetch = async (request: Request) => {
    const url = new URL(request.url);
    const req = { method: request.method, headers: Object.fromEntries(request.headers), query: Object.fromEntries(url.searchParams) };
    let status = 0;
    const res = { setHeader() {}, status(code: number) { status = code; return this; }, json() {},
      revalidate: async (path: string) => {
        rendered.push(path);
        if (path === failure) throw Error('Render failed');
        await second.write(path, pointer, revision);
      },
    };
    await second.request(() => handler(req as never, res as never));
    return new Response(null, { status });
  };
  return { first, second, region, r2, store, rendered,
    advance: (ms: number) => { now += ms; },
    change: (release: string, next: number, fail = '') => { pointer = release; revision = next; failure = fail; rendered.length = 0; },
    state: async () => (await readRefreshState(bucket)).state,
    tick: () => refreshChangedRelease(env, { appFetch, fetchImpl: async () => Response.json({ release: pointer }) }),
    noon: () => appFetch(new Request(origin + '/api/release-refresh?scope=skin-planner',
      { method: 'POST', headers: { authorization: 'Bearer fixture' } })),
  };
}

test('verified HTML and data converge in two locations, retry only failures and roll back to the original release', async t => {
  const h = fixture(t);
  const untouched = ['/operators/Surtr', '/dps-calculator', '/events/Shatterpoint'];
  for (const path of [...routes, ...untouched]) {
    await h.second.write(path, releaseA, 1);
    for (const key of [path, dataUrl(path)]) assert.equal((await h.first.visit(key)).state, 'MISS');
  }
  const variants = ['/schedule?tab=one', dataUrl('/schedule') + '?tab=two'];
  for (const key of variants) await h.first.visit(key);
  h.first.calls.length = 0;
  assert.equal((await h.tick()).action, 'queued');
  h.advance(300_000);
  h.change(releaseB, 2, '/skins');
  await assert.rejects(h.tick, /revalidation failed/);
  const state = await h.state();
  assert.equal(state.refreshed, false);
  assert.equal(state.pages?.[build]['/skins'], undefined);
  assert.deepEqual(Object.keys(state.pages![build]).sort(), routes.filter(path => path !== '/skins').sort());
  assert.ok(state.pages![build]['/gacha-simulator']);
  assert.equal(state.pages![build]['/gacha'], undefined);

  for (const key of ['/schedule', dataUrl('/schedule')]) {
    assert.equal((await h.first.visit(key)).revision, 1);
    assert.equal((await h.second.visit(key)).revision, 2);
  }
  h.advance(20_000);
  assert.equal((await h.first.visit('/schedule')).age, '320', 'the previous regional copy did not reset the front age');
  for (const path of routes) for (const key of [path, dataUrl(path)]) await h.first.visit(key);
  for (const key of variants) await h.first.visit(key);
  h.advance(20_000);
  for (const path of routes) for (const key of [path, dataUrl(path)]) await h.first.visit(key);
  for (const key of variants) assert.equal((await h.first.visit(key)).revision, 2);
  for (const path of routes) for (const key of [path, dataUrl(path)]) {
    assert.equal((await h.first.visit(key)).revision, path === '/skins' ? 1 : 2, key);
  }
  assert.equal(h.first.calls.includes('/skins'), false);
  for (let sample = 0; sample < 27; sample++) {
    for (const key of untouched) assert.equal((await h.first.visit(key)).revision, 1);
    h.advance(20_000);
  }
  assert.deepEqual(h.first.calls.filter(path => untouched.includes(path)), []);
  h.change(releaseB, 2);
  assert.equal((await h.tick()).action, 'refreshed');
  assert.deepEqual(h.rendered, ['/skins']);
  assert.equal((await h.state()).refreshed, true);
  assert.equal((await h.tick()).action, 'unchanged');
  h.change(releaseA, 3);
  assert.equal((await h.tick()).action, 'queued');
  h.advance(300_000);
  assert.equal((await h.tick()).action, 'refreshed');
  assert.deepEqual(h.rendered.sort(), [...routes].sort());
  for (let i = 0; i < 3; i++) {
    for (const key of ['/schedule', dataUrl('/schedule')]) {
      const result = await h.first.visit(key);
      if (i === 2) assert.deepEqual([result.revision, result.release], [3, releaseA]);
    }
    h.advance(20_000);
  }
});

test('same-release planner updates survive a partial noon run and an interrupted Admin approval', async t => {
  const h = fixture(t);
  for (const path of PLANNERS) {
    await h.second.write(path, releaseB, 1);
    for (const key of [path, dataUrl(path)]) await h.first.visit(key);
  }
  h.change(releaseB, 2, '/pull-planner');
  h.advance(360_000);
  assert.equal((await h.noon()).status, 500);
  assert.deepEqual((await h.state()).planner?.remaining, ['/pull-planner']);
  h.change(releaseB, 2);
  h.advance(180_000);
  await h.tick();
  assert.deepEqual(h.rendered, ['/pull-planner']);
  assert.equal((await h.state()).planner, undefined);
  for (const revision of [2, 3]) {
    if (revision === 3) {
      h.change(releaseB, revision);
      await queuePlannerRefresh(h.store);
      h.advance(180_000);
      await h.tick();
      assert.ok(PLANNERS.every(path => h.rendered.includes(path)));
    }
    for (let i = 0; i < 3; i++) {
      for (const path of PLANNERS) for (const key of [path, dataUrl(path)]) {
        const result = await h.first.visit(key);
        if (i === 2) assert.equal(result.revision, revision, key);
      }
      h.advance(20_000);
    }
  }
});

test('concurrent receipts merge and an obsolete planner completion cannot erase a newer retry', async t => {
  const h = fixture(t);
  const save = (route: string) => regeneratePages([route], path => h.second.write(path, releaseB, 2), { store: h.store });
  await Promise.all([save('/pulls'), save('/schedule')]);
  assert.ok(h.r2.conflicts >= 1);
  assert.deepEqual(Object.keys((await h.state()).pages![build]).sort(), ['/pull-planner', '/schedule']);
  const planner = await queuePlannerRefresh(h.store);
  const newer = await queuePlannerRefresh(h.store);
  await assert.rejects(regeneratePages(PLANNERS, async () => {}, { store: h.store, planner }), /superseded/);
  assert.equal((await h.state()).planner?.id, newer);
  const state = await h.state();
  await updateRefreshState(h.store.bucket, current => ({ ...current, build: 'other-build', pages: { ...current.pages, 'other-build': {} } }));
  h.advance(1_000);
  await save('/music');
  assert.ok((await h.state()).pages?.['other-build']);
  assert.deepEqual((await h.state()).pages?.[build]['/schedule'], state.pages?.[build]['/schedule']);
});

test('a failed R2 write or divergent HTML/data cannot refresh a page, its history or its generation', async t => {
  const h = fixture(t);
  await h.second.write('/schedule', releaseA, 1);
  const headers = { host: 'admin.arkpedia.net', cookie: 'private' }, req = { headers };
  const manual = (mismatch = false) => h.second.request(() => refreshPublicPage('/schedule', origin, req, async path => {
    assert.deepEqual(req.headers, { host: 'www.arkpedia.net' });
    await h.second.write(path, releaseB, 2, mismatch);
  }, h.store.bucket));
  h.r2.blocked = true;
  await assert.rejects(manual(), /not yet in shared storage/);
  assert.equal(req.headers, headers);
  assert.equal((await h.second.visit('/schedule')).revision, 1);
  assert.equal((await h.first.visit('/schedule')).revision, 1);
  h.r2.blocked = false;
  await assert.rejects(manual(true), /does not match/);
  assert.equal(h.r2.entries.has(STATE_KEY), false);
  assert.equal(h.r2.entries.has('dashboard/page-refresh/schedule'), false);
  await manual();
  assert.ok((await h.state()).pages?.[build]['/schedule']);
  assert.equal(h.r2.entries.has('dashboard/page-refresh/schedule'), true);
});

function pauseRender(count = 1) {
  let start!: () => void, finish!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const waiting = new Promise<void>(resolve => { finish = resolve; });
  return { started, finish, wait: () => { if (--count === 0) start(); return waiting; } };
}

test('superseded planner renders cannot replace an approved same-release page in either location', async t => {
  const h = fixture(t);
  const pause = pauseRender();
  const old = regeneratePages(PLANNERS, async path => {
    await pause.wait();
    await h.second.write(path, releaseB, 1);
  }, { store: h.store, planner: await queuePlannerRefresh(h.store), concurrency: 2 });
  await pause.started;
  h.advance(2100);
  assert.equal((await h.noon()).status, 200);
  const approved = await h.state();
  assert.equal(approved.planner, undefined);
  h.advance(2100);
  pause.finish();
  await assert.rejects(old, /superseded/);
  assert.deepEqual(await h.state(), approved);
  for (const path of PLANNERS) for (const key of [path, dataUrl(path)]) {
    assert.equal((await h.first.visit(key)).revision, 2);
    assert.equal((await h.second.visit(key)).revision, 2);
  }
});

test('a delayed sweep cannot replace a newer publication or a rollback to its original release', async t => {
  const h = fixture(t);
  const paths = [...routes, '/pull-planner', '/dps-calculator', '/base', ...detail.keys()];
  const begin = async (release: string) => {
    h.advance(2100);
    const sweep = { release, seenAt: Date.now() };
    await updateRefreshState(h.store.bucket, state => ({ ...state, ...sweep, build, refreshed: false }));
    return sweep;
  };
  const original = await begin(releaseA);
  const pause = pauseRender();
  const old = regeneratePages(paths, async path => {
    await pause.wait();
    await h.second.write(path, releaseA, 1);
  }, { store: h.store, sweep: original, concurrency: 3 });
  await pause.started;
  for (const [release, revision] of [[releaseB, 2], [releaseA, 3]] as const) {
    const sweep = await begin(release);
    const result = await regeneratePages(paths, path => h.second.write(path, release, revision),
      { store: h.store, sweep, concurrency: 3 });
    assert.deepEqual(result.failed, []);
    assert.equal((await h.state()).refreshed, true);
  }
  const rollback = await h.state();
  h.advance(2100);
  pause.finish();
  await assert.rejects(old, /superseded/);
  assert.deepEqual(await h.state(), rollback);
  for (const path of paths) for (const key of [path, dataUrl(path)]) {
    const page = await h.first.visit(key);
    assert.deepEqual([page.release, page.revision], [releaseA, 3], key);
  }
});

test('a delayed Admin put loses to a concurrent write even after it passed the state check', async t => {
  const h = fixture(t);
  const path = '/schedule';
  await h.second.write(path, releaseA, 0);
  const pause = pauseRender();
  h.r2.beforePut = async (key, value) => {
    if (key.endsWith('.cache') && JSON.parse(value).json.pageProps.revision === 1) await pause.wait();
  };
  const manual = (revision: number) => h.second.request(() => refreshPublicPage(path, origin, { headers: {} },
    route => h.second.write(route, releaseA, revision), h.store.bucket));
  const old = manual(1);
  await pause.started;
  await manual(2);
  const receipt = await h.state();
  const history = h.r2.entries.get('dashboard/page-refresh/schedule');
  pause.finish();
  await assert.rejects(old, /shared storage/);
  assert.equal(h.r2.conflicts, 1);
  assert.deepEqual(await h.state(), receipt);
  assert.deepEqual(h.r2.entries.get('dashboard/page-refresh/schedule'), history);
  for (const key of [path, dataUrl(path)]) assert.equal((await h.first.visit(key)).revision, 2);
  // Equal content and equal clock time are still distinct, legitimate forced refreshes.
  await manual(2);
  assert.notEqual((await h.state()).pages![build][path].generation, receipt.pages![build][path].generation);
});

test('a late timed ISR write or a failed forced render cannot displace a completed publication', async t => {
  const h = fixture(t);
  for (const path of ['/skin-planner', '/music']) {
    await h.second.write(path, releaseA, 0);
    const pause = pauseRender();
    const timed = h.second.stale(path, releaseA, 1, pause.wait);
    await pause.started;
    const publish = (fail: boolean) => regeneratePages([path], async route => {
      await h.second.write(route, releaseB, fail ? 3 : 2);
      if (fail) throw Error('Render aborted after cache callback');
    }, { store: h.store });
    assert.deepEqual((await publish(false)).failed, []);
    const approved = await h.state();
    h.advance(2100);
    pause.finish();
    await timed;
    assert.equal((await publish(true)).failed.length, 1);
    assert.deepEqual(await h.state(), approved);
    for (const key of [path, dataUrl(path)]) assert.equal((await h.first.visit(key)).revision, 2);
    await h.second.stale(path, releaseB, 4, async () => {});
    const third = h.region();
    for (const key of [path, dataUrl(path)]) assert.equal((await third.visit(key)).revision, 4);
  }
});

test('cold page, data and queue HEAD renders cannot displace a completed publication on any refresh route', async t => {
  const h = fixture(t);
  const paths = [...routes, '/pull-planner', '/dps-calculator', '/base', ...detail.keys()];
  const queue = h.region(), late = h.region();
  const pause = pauseRender(2 * paths.length);
  const readers = paths.flatMap(path => [h.first.cold(path, true, pause.wait), queue.cold(path, false, pause.wait)]);
  await pause.started;
  h.advance(2100);
  const publication = await regeneratePages(paths, path => h.second.write(path, releaseB, 2),
    { store: h.store, concurrency: 3 });
  assert.deepEqual(publication.failed, []);
  const approved = await h.state();
  h.advance(2100);
  pause.finish();
  await Promise.all(readers);
  assert.equal(h.r2.conflicts, paths.length * 2);
  assert.deepEqual(await h.state(), approved);
  for (const path of paths) for (const key of [path, dataUrl(path)]) {
    for (const location of [h.first, queue, late]) assert.equal((await location.visit(key)).revision, 2, key);
  }
});

test('a transient read failure and an unobserved first fill both adopt the shared winner', async t => {
  const h = fixture(t);
  const path = '/music';
  await h.second.write(path, releaseB, 2);
  h.r2.failPageReads = true;
  await h.first.cold(path, false, async () => { h.r2.failPageReads = false; });
  const blind = h.region();
  await blind.write(path, releaseA, 1);
  assert.equal(h.r2.conflicts, 2);
  for (const location of [h.first, blind, h.region()]) for (const key of [path, dataUrl(path)]) {
    assert.equal((await location.visit(key)).revision, 2);
  }
});

test('a legacy page can seed a generation once and a delayed render of that seed cannot overwrite it', async t => {
  const h = fixture(t);
  const path = '/music';
  await h.second.write(path, releaseA, 0);
  const entry = [...h.r2.entries.values()][0];
  const legacy = JSON.parse(entry.value);
  delete legacy.pageGeneration;
  entry.value = JSON.stringify(legacy);
  const pause = pauseRender();
  const delayed = h.first.stale(path, releaseA, 1, pause.wait);
  await pause.started;
  // Keep the clock fixed. Only the UUID distinguishes the new object.
  await h.region().stale(path, releaseB, 2, async () => {});
  pause.finish();
  await delayed;
  const fresh = h.region();
  for (const key of [path, dataUrl(path)]) assert.equal((await fresh.visit(key)).revision, 2);
});

test('a late notFound after a cold miss or failed read cannot delete a published detail', async t => {
  const h = fixture(t);
  for (const path of detail.keys()) {
    const pause = pauseRender();
    const missing = h.first.retire(path, pause.wait);
    await pause.started;
    const result = await regeneratePages([path], route => h.second.write(route, releaseB, 2), { store: h.store });
    assert.deepEqual(result.failed, []);
    pause.finish();
    await missing;
    await h.region().retire(path, undefined, false);
    h.r2.failPageReads = true;
    await h.region().retire(path);
    h.r2.failPageReads = false;
    for (const key of [path, dataUrl(path)]) assert.equal((await h.region().visit(key)).revision, 2);
  }
  assert.equal(h.r2.deletes, 0);
});

test('confirmed removal propagates to regional copies and only a current marker authorizes restoration', async t => {
  const h = fixture(t);
  const path = '/operators/Surtr';
  const pause = pauseRender();
  const delayed = h.first.cold(path, true, pause.wait);
  await pause.started;
  await h.second.write(path, releaseA, 0);
  const remote = h.region();
  assert.equal((await remote.read(path))?.type, 'page');
  await h.second.retire(path);
  pause.finish();
  await delayed;
  assert.equal(await h.first.read(path), null, 'a delayed cold fill cannot resurrect the deleted page');
  assert.equal(await h.second.read(path), null);
  assert.equal((await remote.read(path))?.type, 'page', 'the first read starts the normal regional refresh');
  assert.equal(await remote.read(path), null);
  assert.equal(await h.region().read(path), null);
  const stale = pauseRender();
  const lateRestore = h.first.restore(path, 1, stale.wait);
  await stale.started;
  await h.second.restore(path, 2);
  assert.equal((await h.region().visit(path)).revision, 2);
  await h.second.retire(path);
  stale.finish();
  await lateRestore;
  assert.equal(await h.region().read(path), null, 'different markers at the same timestamp are distinct');
  await h.region().restore(path, 3);
  for (const key of [path, dataUrl(path)]) assert.equal((await h.region().visit(key)).revision, 3);
  assert.equal(h.r2.deletes, 0);
});

test('a removal racing a redirect cannot retire the new target, even after its precommit read', async t => {
  const h = fixture(t);
  const path = '/events/Shatterpoint';
  await h.first.write(path, releaseA, 1);
  const pause = pauseRender();
  h.r2.beforePut = async (key, value) => {
    if (key.endsWith('.cache') && JSON.parse(value).pageAbsent) await pause.wait();
  };
  const removal = h.first.retire(path);
  await pause.started;
  await h.second.redirect(path, '/events/New');
  pause.finish();
  await removal;
  assert.equal(h.r2.conflicts, 1);
  assert.equal((await h.region().read(path))?.type, 'redirect');
  const later = pauseRender();
  const removeRedirect = h.region().retire(path, later.wait);
  await later.started;
  await h.second.redirect(path, '/events/Newer');
  later.finish();
  await removeRedirect;
  const redirect = await h.region().read(path);
  assert.equal(redirect?.type, 'redirect');
  assert.deepEqual(redirect.props, { __N_REDIRECT: '/events/Newer' });
  await h.region().retire(path);
  assert.equal(await h.region().read(path), null);
  assert.equal(h.r2.deletes, 0);
});

test('manual detail removal retires its receipt while aborted and fixed-page refreshes preserve their pages', async t => {
  const h = fixture(t);
  const detail = '/stages/content/act10d5';
  const issue = (path: string, regenerate: (route: string) => Promise<void>) =>
    regeneratePages([path], regenerate, { store: h.store });
  for (const path of [detail, '/schedule']) {
    assert.deepEqual((await issue(path, route => h.second.write(route, releaseB, 2))).failed, []);
    assert.equal((await issue(path, async route => {
      await h.second.retire(route);
      throw Error('Render aborted');
    })).failed.length, 1);
    assert.equal((await h.region().visit(path)).revision, 2);
  }
  const keys = [detail, dataUrl(detail)];
  for (const key of keys) assert.equal((await h.first.visit(key)).revision, 2);
  assert.equal((await issue('/schedule', path => h.second.retire(path))).failed.length, 1);
  assert.deepEqual((await issue(detail, path => h.second.retire(path))).failed, []);
  assert.equal(await h.region().read(detail), null);
  assert.equal((await h.state()).pages![build][detail].absent, true);
  for (let visit = 0; visit < 3; visit++) {
    h.advance(61_000);
    for (const key of keys) {
      const page = await h.first.visit(key);
      if (visit === 2) assert.equal(page.revision, 404, key);
    }
  }
  assert.ok((await h.state()).pages![build]['/schedule']);
  assert.equal((await h.region().visit('/schedule')).revision, 2);
});

test('timed ISR retries after a transient generation read or shared write failure', async t => {
  const h = fixture(t);
  for (const [path, fault] of [['/music', 'failPageReads'], ['/operators', 'blocked']] as const) {
    await h.first.write(path, releaseA, 1);
    await h.first.stale(path, releaseB, 2, async () => { h.r2[fault] = true; });
    h.r2[fault] = false;
    assert.equal((await h.region().visit(path)).revision, 1);
    await h.first.stale(path, releaseB, 2, async () => {});
    assert.equal((await h.region().visit(path)).revision, 2);
  }
});

test('strict Admin publishers decline private, unsupported or ambiguously encoded routes', async t => {
  const h = fixture(t);
  const paths = ['/dashboard', '/account', '/unknown/detail', '/operators/a%2Fb', '/events/a%5Cb', '/events/foo?x', '/events/#bad'];
  const result = await regeneratePages(paths, async path => { h.rendered.push(path); }, { store: h.store, verify: true });
  assert.deepEqual(result.failed.map(item => item.route), paths);
  assert.deepEqual(h.rendered, []);
  const detail = '/operators/Surtr';
  await h.second.write(detail, releaseB, 2);
  const removed = await regeneratePages([detail], path => h.second.retire(path), { store: h.store, verify: true });
  assert.equal(removed.failed.length, 1);
  assert.equal((await h.first.visit(detail)).revision, 2);
});
