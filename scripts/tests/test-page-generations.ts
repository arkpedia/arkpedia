import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import test, { type TestContext } from 'node:test';
import type { R2Bucket } from '@cloudflare/workers-types';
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
const detail = new Map([['/operators/Surtr', '/operators/[name]'], ['/events/Shatterpoint', '/events/[slug]']]);
const dataUrl = (path: string) => `/_next/data/${build}${path === '/' ? '/index' : path}.json`;
const routeKey = (path: string) => getRouteCacheKey(path, { kind: 'PAGES' as RouteKind, sourceRoute: detail.get(path) ?? path });

class Bucket {
  entries = new Map<string, { value: string; uploaded: Date; version: string; etag: string }>();
  conflicts = 0;
  blocked = false;
  sequence = 0;
  async head(key: string) { return this.entries.get(key) ?? null; }
  async get(key: string) {
    const item = this.entries.get(key);
    if (!item) return null;
    return { ...item, json: async () => JSON.parse(item.value), text: async () => item.value, body: { cancel() {} } };
  }
  async put(key: string, value: string, options?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }) {
    if (this.blocked && key !== STATE_KEY) throw Error('Write rejected');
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
    const write = async (path: string, release: string, revision: number, mismatch = false) => {
      const json = { pageProps: { __contentRelease: { release }, revision } };
      const htmlData = { props: json, page: detail.get(path) ?? path, buildId: build };
      const html = `<script src="/_next/static/${build}/_buildManifest.js"></script>` +
        `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(htmlData)}</script>`;
      if (mismatch) json.pageProps.revision++;
      await request(() => adapter.set(routeKey(path), { type: 'page', html, json, revalidate: 3600 }, 'cache'));
    };
    const site = { fetch: async (req: Request) => {
      const pathname = new URL(req.url).pathname;
      if (pathname.endsWith('/_buildManifest.js')) return new Response(null);
      calls.push(pathname);
      const data = pathname.startsWith('/_next/data/');
      const address = data ? pathname.slice(`/_next/data/${build}`.length, -5) : pathname;
      const path = canonicalPublicHref(data && address === '/index' ? '/' : address);
      const value = (await request(() => adapter.get(routeKey(path))))?.value;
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
      assert.equal(response.status, 200);
      assert.equal(response.headers.has('x-arkpedia-edge-generation'), false);
      const body = await response.text();
      const data = path.startsWith('/_next/data/') ? JSON.parse(body)
        : JSON.parse(body.match(/id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)![1]).props;
      await flush();
      return { revision: data.pageProps.revision, release: data.pageProps.__contentRelease.release,
        state: response.headers.get(STATE_HEADER), age: response.headers.get('age') };
    };
    return { calls, request, visit, write, front };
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
  return { first, second, r2, store, rendered,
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
