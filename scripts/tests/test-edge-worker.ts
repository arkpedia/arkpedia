/* The front Worker (workers/edge): which requests it answers from the data centre's cache, what
   it keeps and for how long, and that a page from a build no longer deployed is never answered.
   The cache and the site Worker are stand-ins with the Cache API's rules that matter here. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BUILD_CHECK_SECONDS, KEEP_SECONDS, RELEASE_CHECK_SECONDS, RELEASE_RETRY_SECONDS, RELEASE_STATE_KEY, STATE_HEADER, buildOf, createEdge, fromCache, lifetime, notModified, readRefreshedRelease, releaseOf } from '../../workers/edge/edge.mjs';
// @ts-expect-error -- a plain .mjs script without types
import { STATE_KEY } from '../deploy/content-refresh-cron.mjs';

const ROOT = process.cwd();
const jsonc = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

const SITE = 'https://www.arkpedia.net';
const BUILD = 'Bld_one-1';
const html = (build = BUILD, text = 'page') => `<html><head><script src="/_next/static/${build}/_buildManifest.js" defer></script></head><body>${text}</body></html>`;
const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 's-maxage=60, stale-while-revalidate=2592000',
  vary: 'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url',
  'x-robots-tag': 'noindex',
};

/** Cloudflare's Cache API, as far as this Worker relies on it: GET keys by address, entries
 *  gone after their max-age, Set-Cookie never kept, Vary: * refused. */
class StandInCache {
  entries = new Map<string, { status: number; headers: [string, string][]; body: ArrayBuffer; until: number }>();
  constructor(private clock: { now: number }) {}
  async match(request: Request) {
    const entry = this.entries.get(request.url);
    if (!entry || entry.until <= this.clock.now) return undefined;
    return new Response(entry.body.slice(0), { status: entry.status, headers: entry.headers });
  }
  async put(request: Request, response: Response) {
    if (request.method !== 'GET') throw new TypeError('Cache.put: only GET');
    if (response.headers.get('vary') === '*') throw new TypeError('Cache.put: Vary: *');
    const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 0);
    if (response.headers.has('set-cookie') || !maxAge) return;
    this.entries.set(request.url, { status: response.status, headers: [...response.headers], body: await response.arrayBuffer(), until: this.clock.now + maxAge * 1000 });
  }
  async delete(request: Request) {
    return this.entries.delete(request.url);
  }
}

type Route = (request: Request) => Response;

/** The site Worker behind the binding. Its static files are the live build's manifest; a page
 *  is whatever `pages` says. It records every call it gets. */
function standInSite(pages: Record<string, Route>, live = { build: BUILD }) {
  const calls: Request[] = [];
  return {
    calls,
    live,
    fetch: async (request: Request) => {
      calls.push(request);
      const { pathname } = new URL(request.url);
      const manifest = /^\/_next\/static\/([^/]+)\/_buildManifest\.js$/.exec(pathname);
      if (manifest) return new Response(request.method === 'HEAD' ? null : 'self.__BUILD_MANIFEST={}', { status: manifest[1] === live.build ? 200 : 404 });
      const route = pages[pathname];
      return route ? route(request) : new Response('Not found', { status: 404, headers: { 'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate' } });
    },
  };
}

function setUp(pages: Record<string, Route>) {
  const clock = { now: 1_800_000_000_000 };
  const cache = new StandInCache(clock);
  const site = standInSite(pages);
  const answer = createEdge({ now: () => clock.now });
  const pending: Promise<unknown>[] = [];
  // What the site's cron has recorded, and how often it was read.
  const record = { release: null as Awaited<ReturnType<typeof readRefreshedRelease>>, reads: 0, fails: false };
  const refreshedRelease = async () => {
    record.reads += 1;
    if (record.fails) throw new Error('R2 unavailable');
    return record.release;
  };
  const ask = async (pathOrRequest: string | Request, init?: RequestInit) => {
    const request = typeof pathOrRequest === 'string' ? new Request(SITE + pathOrRequest, init) : pathOrRequest;
    const response = await answer(request, { cache, site, waitUntil: (promise) => pending.push(promise), refreshedRelease });
    return response;
  };
  const settle = async () => {
    while (pending.length) await pending.shift();
  };
  const pageCalls = () => site.calls.filter((call) => !call.url.includes('/_buildManifest.js'));
  return { clock, cache, site, ask, settle, pending, pageCalls, record };
}

const page = (headers: Record<string, string> = {}, body = html()): Route => () => new Response(body, { status: 200, headers: { ...PAGE_HEADERS, ...headers } });

test('pages and their data come from the cache; API routes, images, static files and the account pages never do', () => {
  const ask = (url: string, init?: RequestInit) => fromCache(new Request(SITE + url, init));
  for (const url of ['/', '/operators', '/operators/Closure', "/operators/Ch'en", '/operators/Mr.%20Nothing', '/schedule?view=list', `/_next/data/${BUILD}/operators.json`, `/_next/data/${BUILD}/operators/Closure.json?name=Closure`]) {
    assert.equal(ask(url), true, url);
  }
  assert.equal(ask('/operators', { method: 'HEAD' }), true);
  for (const url of ['/api/gacha-operator/Closure', '/api/release-refresh', '/api/account-import/network', '/_next/image?url=%2Fx.png&w=64&q=75', '/_next/static/chunks/main.js', '/cdn-cgi/rum', '/account', '/account/settings', '/endfield/account', '/admin-preview', '/dashboard/overview', `/_next/data/${BUILD}/account.json`, '/build-info.json', '/stages-index.json', '/images/operators/Closure.png', '/robots.txt', '/sitemap.xml']) {
    assert.equal(ask(url), false, url);
  }
  assert.equal(ask('/accounts-guide'), true, 'only /account and below');
  assert.equal(ask('/operators', { method: 'POST', body: '{}' }), false);
  assert.equal(ask('/operators', { headers: { authorization: 'Bearer x' } }), false);
  assert.equal(ask('/operators', { headers: { range: 'bytes=0-10' } }), false);
  assert.equal(ask('/operators', { headers: { upgrade: 'websocket' } }), false);
  assert.equal(ask('/operators', { headers: { cookie: 'theme=dark; __prerender_bypass=1' } }), false, 'Next preview mode');
  assert.equal(ask('/operators', { headers: { cookie: '__cf_bm=abc' } }), true, "Cloudflare's own cookies change nothing");
});

test("a response is kept only as the site's Cache-Control allows, and for at most a day", () => {
  const life = (value: string | null) => lifetime(new Headers(value === null ? {} : { 'cache-control': value }));
  assert.deepEqual(life('s-maxage=60, stale-while-revalidate=2592000'), { fresh: 60, keep: KEEP_SECONDS });
  assert.deepEqual(life('s-maxage=1, stale-while-revalidate=2592000'), { fresh: 1, keep: KEEP_SECONDS }, 'a stale page is refreshed on its next visit');
  assert.deepEqual(life('public, max-age=300, stale-while-revalidate=86400'), { fresh: 300, keep: KEEP_SECONDS }, 'page data, under the .json header rule');
  assert.deepEqual(life('public, max-age=0, s-maxage=31536000, must-revalidate'), { fresh: KEEP_SECONDS, keep: KEEP_SECONDS }, 'a page with no revalidate');
  assert.deepEqual(life('public, max-age=300'), { fresh: 300, keep: 300 }, 'no stale-while-revalidate: gone when stale');
  for (const value of [null, 'private, no-cache, no-store, max-age=0, must-revalidate', 'no-store', 'public, no-cache, max-age=60', 'private, max-age=60', 'public', 'max-age=0', 's-maxage=0, must-revalidate']) {
    assert.equal(life(value), null, String(value));
  }
});

test("a page's build is read from the manifest its HTML loads; a data file's from its address", () => {
  assert.equal(buildOf(`${SITE}/operators`, html('abc_DEF-123')), 'abc_DEF-123');
  assert.equal(buildOf(`${SITE}/operators`, '<html>no scripts</html>'), null);
  assert.equal(buildOf(`${SITE}/operators`), null);
  assert.equal(buildOf(`${SITE}/_next/data/abc_DEF-123/operators/Closure.json`), 'abc_DEF-123');
  assert.equal(buildOf(`${SITE}/_next/data/a%2Fb/operators.json`), null);
});

test("a reader's own copy is answered with a 304 when its ETag or date still matches", () => {
  const request = (headers: Record<string, string>) => new Request(SITE + '/x', { headers });
  const tagged = new Headers({ etag: '"abc"' });
  assert.equal(notModified(request({ 'if-none-match': '"abc"' }), tagged), true);
  assert.equal(notModified(request({ 'if-none-match': 'W/"abc"' }), tagged), true);
  assert.equal(notModified(request({ 'if-none-match': '"old", "abc"' }), tagged), true);
  assert.equal(notModified(request({ 'if-none-match': '*' }), tagged), true);
  assert.equal(notModified(request({ 'if-none-match': '"old"' }), tagged), false);
  assert.equal(notModified(request({ 'if-none-match': '"abc"' }), new Headers()), false, 'HTML has no ETag');
  assert.equal(notModified(request({}), tagged), false);
  const dated = new Headers({ 'last-modified': 'Fri, 23 Oct 2026 10:00:00 GMT' });
  assert.equal(notModified(request({ 'if-modified-since': 'Fri, 23 Oct 2026 10:00:00 GMT' }), dated), true);
  assert.equal(notModified(request({ 'if-modified-since': 'Fri, 23 Oct 2026 09:00:00 GMT' }), dated), false);
});

test('a miss asks the site Worker once and keeps the page; the next reader gets it from the cache', async () => {
  const { ask, settle, pageCalls } = setUp({ '/operators': page() });
  const first = await ask('/operators');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get(STATE_HEADER), 'MISS');
  assert.equal(await first.text(), html());
  await settle();
  const second = await ask('/operators');
  assert.equal(second.headers.get(STATE_HEADER), 'HIT');
  assert.equal(await second.text(), html());
  assert.equal(pageCalls().length, 1);
  assert.equal(pageCalls()[0].headers.get(STATE_HEADER), 'miss', 'wrangler tail can tell the call apart');
  // The site's own headers come back as it sent them, with no trace of what the cache keeps.
  assert.equal(second.headers.get('cache-control'), PAGE_HEADERS['cache-control']);
  assert.equal(second.headers.get('vary'), PAGE_HEADERS.vary);
  assert.equal(second.headers.get('x-robots-tag'), 'noindex');
  assert.equal(second.headers.get('age'), '0');
  assert.deepEqual([...second.headers.keys()].filter((name) => name.startsWith('x-arkpedia-edge-')), []);
});

test('client-side filter URLs fetch and share the base HTML on the three allowed routes', async () => {
  const routes = {
    '/operators': ['?owned=missing&rarity=6', '?q=Violet%20Mizutsune%20Orchid'],
    '/community/statistics': ['?mode=relative&order=asc', '?class=Guard&stage=main_01-07'],
    '/polls/favourite-skins': ['?view=results&display=tierlist', '?rated=rated&tierSize=compact'],
  };
  const { ask, settle, cache, pageCalls } = setUp(Object.fromEntries(Object.keys(routes).map(path => [path, page({}, html(BUILD, path))])));
  for (const [path, [first, second]] of Object.entries(routes)) {
    assert.equal((await ask(path + first)).headers.get(STATE_HEADER), 'MISS');
    await settle();
    assert.equal((await ask(path)).headers.get(STATE_HEADER), 'HIT');
    const hit = await ask(path + second);
    assert.equal(hit.headers.get(STATE_HEADER), 'HIT');
    assert.equal(await hit.text(), html(BUILD, path));
    const head = await ask(path + second, { method: 'HEAD' });
    assert.equal(head.headers.get(STATE_HEADER), 'HIT');
    assert.equal(head.body, null);
  }
  for (const entry of cache.entries.values()) assert.equal(new Headers(entry.headers).has('vary'), false);
  const expected = Object.keys(routes).map(path => SITE + path);
  assert.deepEqual(pageCalls().map(call => call.url), expected);
  assert.deepEqual([...cache.entries.keys()], expected);
});

test('unknown parameters, other routes and Next data keep their full addresses', async () => {
  const data = `/_next/data/${BUILD}/operators.json`;
  const { ask, settle, cache, pageCalls } = setUp({ '/operators': page(), '/schedule': page(), [data]: page() });
  const urls = ['/operators?rarity=6&settings=profile', '/operators?view=results', '/schedule?view=list', `${data}?rarity=6`];
  for (const url of urls) {
    assert.equal((await ask(url)).headers.get(STATE_HEADER), 'MISS');
    await settle();
    assert.equal((await ask(url)).headers.get(STATE_HEADER), 'HIT');
  }
  const expected = urls.map(url => SITE + url);
  assert.deepEqual(pageCalls().map(call => call.url), expected);
  assert.deepEqual([...cache.entries.keys()], expected);
});

test('protected requests bypass filter sharing even when public HTML is cached', async () => {
  const { ask, settle, site } = setUp({ '/operators': page() });
  await ask('/operators');
  await settle();
  const bypassHeaders: HeadersInit[] = [{ authorization: 'Bearer x' }, { cookie: '__prerender_bypass=1' }, { range: 'bytes=0-10' }];
  for (const headers of bypassHeaders) {
    const request = new Request(`${SITE}/operators?rarity=6`, { headers });
    assert.equal((await ask(request)).headers.has(STATE_HEADER), false);
    assert.equal(site.calls.at(-1), request);
  }
});

test('a stale page is answered at once and refreshed in the background, once for concurrent readers', async () => {
  let version = 1;
  const { ask, settle, clock, pending, pageCalls } = setUp({ '/operators': () => new Response(html(BUILD, `v${version}`), { status: 200, headers: PAGE_HEADERS }) });
  await ask('/operators');
  await settle();
  clock.now += 61_000;
  version = 2;
  const [a, b] = await Promise.all([ask('/operators?rarity=6'), ask('/operators?class=Guard')]);
  assert.equal(a.headers.get(STATE_HEADER), 'STALE');
  assert.equal(b.headers.get(STATE_HEADER), 'STALE');
  assert.equal(pending.length, 1, 'only the request that started the refresh registers waitUntil');
  assert.equal(await a.text(), html(BUILD, 'v1'), 'the reader never waits for the refresh');
  assert.equal(a.headers.get('age'), '61');
  await settle();
  assert.equal(pageCalls().length, 2, 'one refresh for both readers');
  assert.equal(pageCalls()[1].headers.get(STATE_HEADER), 'refresh');
  assert.equal(pageCalls()[1].url, `${SITE}/operators`);
  const after = await ask('/operators');
  assert.equal(after.headers.get(STATE_HEADER), 'HIT');
  assert.equal(await after.text(), html(BUILD, 'v2'));
});

test('a later reader can replace an abandoned refresh without letting the old owner overwrite or release it', async () => {
  const { ask, settle, site, clock, pending } = setUp({ '/operators': page() });
  await ask('/operators');
  await settle();
  clock.now += 61_000;
  const first = Promise.withResolvers<Response>();
  const next = Promise.withResolvers<Response>();
  const fetch = site.fetch;
  let refreshes = 0;
  site.fetch = request => request.headers.get(STATE_HEADER) === 'refresh'
    ? (++refreshes === 1 ? first : next).promise
    : fetch(request);
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'STALE');
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'STALE');
  assert.equal(pending.length, 1);
  clock.now += 10_000;
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'STALE');
  assert.equal(pending.length, 2);
  first.resolve(new Response(html(BUILD, 'old'), { headers: PAGE_HEADERS }));
  await pending.shift();
  const during = await ask('/operators');
  assert.equal(during.headers.get(STATE_HEADER), 'STALE');
  assert.equal(await during.text(), html());
  assert.equal(refreshes, 2);
  assert.equal(pending.length, 1);
  next.resolve(new Response(html(BUILD, 'new'), { headers: PAGE_HEADERS }));
  await settle();
  assert.equal(await (await ask('/operators')).text(), html(BUILD, 'new'));
});

test('a rejected refresh releases its claim immediately and leaves the stale copy usable', async () => {
  const { ask, settle, site, clock, pending } = setUp({ '/operators': page() });
  await ask('/operators');
  await settle();
  clock.now += 61_000;
  const fetch = site.fetch;
  site.fetch = request => request.headers.get(STATE_HEADER) === 'refresh' ? Promise.reject(new Error('offline')) : fetch(request);
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'STALE');
  await settle();
  site.fetch = fetch;
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'STALE');
  assert.equal(pending.length, 1);
  await settle();
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'HIT');
});

test('a refresh that fails keeps the stale copy', async () => {
  let failing = false;
  const { ask, settle, clock } = setUp({ '/enemies': () => (failing ? new Response('Error', { status: 500 }) : page()(new Request(SITE))) });
  await ask('/enemies');
  await settle();
  clock.now += 61_000;
  failing = true;
  await ask('/enemies');
  await settle();
  const again = await ask('/enemies');
  assert.equal(again.headers.get(STATE_HEADER), 'STALE');
  assert.equal(await again.text(), html());
});

const OLD = 'a'.repeat(64), NEW = 'b'.repeat(64);
const released = (release: string) => `${html()}<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"__contentRelease":{"release":"${release}","baseUrl":"x"}}}}</script>`;
const HOUR = { ...PAGE_HEADERS, 'cache-control': 's-maxage=3600, stale-while-revalidate=31532400' };

/* 2026-12-15: the cron had regenerated /stages/browse at 15:25:34, and the release check was
   still answered the old release at 15:27:10, from a copy with most of its hour left. */
test('a copy still fresh gives way to the release the site has regenerated its pages for', async () => {
  const at = { release: OLD };
  const { ask, settle, clock, pageCalls, record } = setUp({ '/stages/browse': () => new Response(released(at.release), { status: 200, headers: HOUR }) });
  record.release = OLD;
  await ask('/stages/browse');
  await settle();
  // The release is out, but the cron has not regenerated the pages: nothing is asked early.
  record.release = null;
  clock.now += RELEASE_CHECK_SECONDS * 1000;
  await ask('/stages/browse');
  await settle();
  assert.equal(pageCalls().length, 1);
  // Regenerated. The first refresh still gets this data centre's old regional copy.
  record.release = NEW;
  clock.now += RELEASE_CHECK_SECONDS * 1000;
  const first = await ask('/stages/browse');
  assert.equal(first.headers.get(STATE_HEADER), 'HIT', 'the reader never waits for the check');
  assert.equal(releaseOf(await first.text()), OLD);
  await settle();
  assert.equal(pageCalls().length, 2);
  at.release = NEW;
  await ask('/stages/browse');
  await settle();
  assert.equal(pageCalls().length, 2, 'not asked again at once');
  clock.now += RELEASE_RETRY_SECONDS * 1000;
  await ask('/stages/browse');
  await settle();
  const adopted = await ask('/stages/browse');
  assert.equal(adopted.headers.get(STATE_HEADER), 'HIT');
  assert.equal(releaseOf(await adopted.text()), NEW, 'minutes after the refresh, not an hour');
  assert.ok(![...adopted.headers.keys()].some((name) => name.startsWith('x-arkpedia-edge-')), 'the release is not shown to the reader as a header');
  clock.now += RELEASE_RETRY_SECONDS * 1000;
  await ask('/stages/browse');
  await settle();
  assert.equal(pageCalls().length, 3, 'a page on the recorded release is left alone');
});

test('the refresh record is read at most once a minute, and an unreadable one changes nothing', async () => {
  const { ask, settle, clock, pageCalls, record } = setUp({ '/stages/browse': () => new Response(released(OLD), { status: 200, headers: HOUR }), '/operators': page({ 'cache-control': HOUR['cache-control'] }) });
  record.fails = true;
  await ask('/stages/browse');
  await ask('/operators');
  await settle();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await ask('/stages/browse')).headers.get(STATE_HEADER), 'HIT');
    await settle();
  }
  assert.equal(record.reads, 1);
  assert.equal(pageCalls().length, 2);
  clock.now += RELEASE_CHECK_SECONDS * 1000;
  await ask('/operators');
  await settle();
  assert.equal(record.reads, 1, 'a page that names no release needs no record');
});

test("the record is the one the site's cron writes, and counts only once the pages are regenerated", async () => {
  assert.equal(RELEASE_STATE_KEY, STATE_KEY);
  const bucket = (value: unknown) => ({ get: async (key: string) => (key === STATE_KEY && value !== undefined ? { json: async () => value } : null) });
  assert.equal(await readRefreshedRelease(bucket({ release: NEW, seenAt: 1, refreshed: true, refreshedAt: 2 })), NEW);
  assert.equal(await readRefreshedRelease(bucket({ release: NEW, seenAt: 1, refreshed: false })), null);
  assert.equal(await readRefreshedRelease(bucket({ release: 'x', refreshed: true })), null);
  assert.equal(await readRefreshedRelease(bucket(undefined)), null);
  assert.deepEqual(jsonc('workers/edge/wrangler.jsonc').r2_buckets, [{ binding: 'PAGE_CACHE', bucket_name: jsonc('wrangler.jsonc').r2_buckets[0].bucket_name }]);
  assert.match(fs.readFileSync(path.join(ROOT, 'workers/edge/worker.mjs'), 'utf8'), /readRefreshedRelease\(env\.PAGE_CACHE\)/);
});

test("a page is gone from the cache once the site's stale-while-revalidate (or a day) is over", async () => {
  const { ask, settle, clock, pageCalls } = setUp({ '/skins': page({ 'cache-control': 'public, max-age=300' }) });
  await ask('/skins');
  await settle();
  clock.now += 301_000;
  assert.equal((await ask('/skins')).headers.get(STATE_HEADER), 'MISS');
  await settle();
  clock.now += KEEP_SECONDS * 1000;
  assert.equal((await ask('/skins')).headers.get(STATE_HEADER), 'MISS');
  assert.equal(pageCalls().length, 3);
});

test('nothing is kept that the site marks private or no-store, sets a cookie on, or answers with anything but 200', async () => {
  const { ask, settle, cache } = setUp({
    '/private': page({ 'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate' }),
    '/none': page({ 'cache-control': '' }),
    '/cookie': page({ 'set-cookie': 'session=1; Path=/; HttpOnly' }),
    '/any': page({ vary: '*' }),
    '/moved': () => new Response(null, { status: 308, headers: { location: '/operators', 'cache-control': 's-maxage=60' } }),
    '/broken': () => new Response('Error', { status: 500, headers: { 'cache-control': 's-maxage=60' } }),
    '/text': () => new Response('plain', { status: 200, headers: { 'content-type': 'text/plain', 'cache-control': 's-maxage=60' } }),
    '/nobuild': page({}, '<html>no manifest</html>'),
  });
  for (const url of ['/private', '/none', '/cookie', '/any', '/moved', '/broken', '/text', '/nobuild', '/missing']) {
    const response = await ask(url);
    assert.equal(response.headers.get(STATE_HEADER), 'PASS', url);
  }
  const moved = await ask('/moved');
  assert.equal(moved.status, 308, 'a redirect goes back to the reader, not followed');
  assert.equal(moved.headers.get('location'), '/operators');
  assert.equal((await ask('/cookie')).headers.get('set-cookie'), 'session=1; Path=/; HttpOnly');
  await settle();
  assert.equal(cache.entries.size, 0);
});

test('requests that never use the cache reach the site Worker as they came', async () => {
  const { ask, site, cache } = setUp({ '/api/release-refresh': (request) => new Response(request.method, { status: 200, headers: { 'cache-control': 's-maxage=60' } }) });
  const request = new Request(SITE + '/api/release-refresh', { method: 'POST', body: 'x', headers: { authorization: 'Bearer t' } });
  const response = await ask(request);
  assert.equal(await response.text(), 'POST');
  assert.equal(response.headers.has(STATE_HEADER), false);
  assert.equal(site.calls[0], request, 'the very request, body and all');
  assert.equal(cache.entries.size, 0);
});

test('a HEAD reads the kept copy without a body, and never fills the cache itself', async () => {
  const { ask, settle, cache, pageCalls } = setUp({ '/operators': page() });
  const missed = await ask('/operators', { method: 'HEAD' });
  assert.equal(missed.headers.get(STATE_HEADER), 'PASS');
  assert.equal(pageCalls()[0].method, 'HEAD');
  await settle();
  assert.equal(cache.entries.size, 0);
  await ask('/operators');
  await settle();
  const hit = await ask('/operators', { method: 'HEAD' });
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get(STATE_HEADER), 'HIT');
  assert.equal(hit.body, null);
  assert.equal(pageCalls().length, 2);
});

test("a conditional request gets a 304 from the kept copy, and the site Worker is asked for the whole page", async () => {
  const etag = '"3e06aba6"';
  const data = `/_next/data/${BUILD}/operators.json`;
  const { ask, settle, pageCalls } = setUp({
    [data]: (request) =>
      request.headers.get('if-none-match') === etag
        ? new Response(null, { status: 304, headers: { etag } })
        : new Response('{"pageProps":{}}', { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300, stale-while-revalidate=86400', etag } }),
  });
  const conditional = { headers: { 'if-none-match': etag } };
  const missed = await ask(data, conditional);
  assert.equal(missed.status, 304);
  assert.equal(missed.headers.get(STATE_HEADER), 'MISS');
  assert.equal(pageCalls()[0].headers.has('if-none-match'), false, 'the cache needs the whole 200');
  await settle();
  const hit = await ask(data, conditional);
  assert.equal(hit.status, 304);
  assert.equal(hit.headers.get(STATE_HEADER), 'HIT');
  assert.equal(hit.headers.get('etag'), etag);
  assert.equal(hit.body, null);
  const changed = await ask(data, { headers: { 'if-none-match': '"old"' } });
  assert.equal(changed.status, 200);
  assert.equal(await changed.text(), '{"pageProps":{}}');
  assert.equal(pageCalls().length, 1);
});

test('a page from a build no longer deployed is never answered: it is fetched again', async () => {
  const { ask, settle, site, clock, pageCalls } = setUp({ '/': () => new Response(html(site.live.build), { status: 200, headers: PAGE_HEADERS }) });
  await ask('/');
  await settle();
  // A deploy: the old build's manifest is gone from the site Worker's static files.
  site.live.build = 'Bld_two-2';
  clock.now += BUILD_CHECK_SECONDS * 1000;
  const after = await ask('/');
  assert.equal(after.headers.get(STATE_HEADER), 'MISS');
  assert.equal(await after.text(), html('Bld_two-2'));
  await settle();
  assert.equal((await ask('/')).headers.get(STATE_HEADER), 'HIT');
  assert.equal(pageCalls().length, 2);
});

test('concurrent readers check an expired build independently and reuse completed checks', async () => {
  let current = BUILD;
  const live: Route = () => new Response(html(current), { status: 200, headers: PAGE_HEADERS });
  const { ask, settle, site, clock } = setUp({ '/': live, '/operators': live });
  const manifestChecks = () => site.calls.filter((call) => call.url.endsWith('/_buildManifest.js')).length;
  await ask('/');
  await ask('/operators');
  await settle();
  await Promise.all([ask('/'), ask('/operators'), ask('/')]);
  assert.equal(manifestChecks(), 0, 'a page the site Worker just served is from the live build');
  clock.now += BUILD_CHECK_SECONDS * 1000;
  await Promise.all([ask('/'), ask('/operators'), ask('/')]);
  assert.equal(manifestChecks(), 3, 'no pending manifest promise shared by different requests');
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'HIT');
  assert.equal(manifestChecks(), 3, 'the completed result is shared');
  const check = site.calls.find((call) => call.url.endsWith('/_buildManifest.js'))!;
  assert.equal(check.method, 'HEAD');
  assert.equal(new URL(check.url).pathname, `/_next/static/${BUILD}/_buildManifest.js`);
  // A deploy: the first page of the old build finds it gone, the next one already knows.
  site.live.build = current = 'Bld_two-2';
  clock.now += BUILD_CHECK_SECONDS * 1000;
  assert.equal((await ask('/')).headers.get(STATE_HEADER), 'MISS');
  assert.equal((await ask('/operators')).headers.get(STATE_HEADER), 'MISS');
  assert.equal(manifestChecks(), 4);
});

test('a stalled build check cannot hold up other pages, bypassed requests or misses', async () => {
  const { ask, settle, site, clock } = setUp({ '/': page(), '/story': page(), '/schedule': page() });
  await ask('/');
  await ask('/story');
  await settle();
  clock.now += BUILD_CHECK_SECONDS * 1000;
  const started = Promise.withResolvers<void>();
  const stalled = Promise.withResolvers<Response>();
  const fetch = site.fetch;
  site.fetch = request => {
    site.fetch = fetch;
    assert.equal(request.method, 'HEAD');
    started.resolve();
    return stalled.promise;
  };
  const first = ask('/');
  await started.promise;
  const story = ask('/story');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(site.calls.filter(call => call.method === 'HEAD').length, 1, 'the next request owns its own check');
  assert.equal((await story).headers.get(STATE_HEADER), 'HIT');
  assert.equal((await ask('/api/ping')).headers.has(STATE_HEADER), false);
  assert.equal((await ask('/schedule')).headers.get(STATE_HEADER), 'MISS');
  stalled.resolve(new Response(null));
  assert.equal((await first).headers.get(STATE_HEADER), 'HIT');
  await settle();
});

test('transient manifest failures fall through to the site without marking the build gone', async () => {
  const { ask, settle, site, clock } = setUp({ '/': page(), '/operators': page(), '/story': page() });
  for (const path of ['/', '/operators', '/story']) await ask(path);
  await settle();
  clock.now += BUILD_CHECK_SECONDS * 1000;
  const fetch = site.fetch;
  let attempts = 0;
  site.fetch = async request => {
    if (request.url.endsWith('/_buildManifest.js')) {
      if (++attempts === 1) throw new Error('offline');
      if (attempts === 2) return new Response(null, { status: 503 });
    }
    return fetch(request);
  };
  // A HEAD miss leaves the build decision to the next reader.
  assert.equal((await ask('/', { method: 'HEAD' })).headers.get(STATE_HEADER), 'PASS');
  assert.equal((await ask('/operators', { method: 'HEAD' })).headers.get(STATE_HEADER), 'PASS');
  assert.equal((await ask('/story')).headers.get(STATE_HEADER), 'HIT');
  assert.equal(attempts, 3);
  await settle();
});

test('the front Worker is set up as the README says: in front of the site Worker, bound to it by name', () => {
  const edge = jsonc('workers/edge/wrangler.jsonc');
  assert.equal(edge.main, 'worker.mjs');
  assert.deepEqual(edge.services, [
    { binding: 'SITE', service: jsonc('wrangler.jsonc').name },
    { binding: 'SHARED_PREVIEW', service: 'arkpedia-shared-preview' },
  ]);
  assert.deepEqual(edge.routes, [
    { pattern: 'www.arkpedia.net/*', zone_name: 'arkpedia.net' },
    { pattern: 'arkpedia.net/*', zone_name: 'arkpedia.net' },
    { pattern: 'preview.arkpedia.net/*', zone_name: 'arkpedia.net' },
  ]);
  assert.equal(edge.workers_dev, false);
  assert.equal(edge.compatibility_date, jsonc('wrangler.jsonc').compatibility_date);
  // Dependabot bumps only the site's wrangler, so the front Worker's own pin may lag behind it,
  // but not by a major version.
  const major = (version: string) => version.replace(/^\D*/, '').split('.')[0];
  const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, 'workers/edge/package.json'), 'utf8')).devDependencies.wrangler;
  const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/wrangler'].version;
  assert.equal(major(pinned), major(site), `workers/edge pins wrangler ${pinned}, the site runs ${site}: bump workers/edge/package.json and its lockfile`);
});


test('legacy discovery backs off, and only a current-build receipt can advance the two planner representations', async () => {
  const key = '/pull-planner';
  const data = `/_next/data/${BUILD}/pull-planner.json`;
  const generation = (n: number) => `${n}.aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`;
  let current = 10;
  const response = (json: boolean) => () => new Response(
    json ? JSON.stringify({ pageProps: { __contentRelease: { release: OLD }, current } }) : released(OLD), {
      headers: { ...HOUR, 'content-type': json ? 'application/json' : 'text/html', 'x-arkpedia-edge-generation': generation(current) },
    });
  const { ask, settle, record, pageCalls, clock } = setUp({ [key]: response(false), [data]: response(true) });
  const visit = async () => {
    for (const path of [key, data]) {
      const answer = await ask(path);
      assert.equal(answer.headers.has('x-arkpedia-edge-generation'), false);
      await settle();
    }
  };
  await visit();
  record.release = NEW;
  for (let i = 0; i < 27; i++) {
    clock.now += RELEASE_RETRY_SECONDS * 1000;
    await visit();
  }
  assert.equal(pageCalls().length, 2 + 4 * 2, 'the older writer has bounded discovery, even on a long-lived copy');
  const update = { [key]: { generation: generation(11), release: OLD } };
  record.release = { pages: { other: update } };
  clock.now += RELEASE_CHECK_SECONDS * 1000;
  await visit();
  assert.equal(pageCalls().length, 10);
  record.release = { pages: { [BUILD]: update } };
  clock.now += RELEASE_CHECK_SECONDS * 1000;
  await visit();
  assert.equal(pageCalls().length, 12);
  assert.equal((await ask(key)).headers.get('age'), '660', 'an old region cannot renew its page by echoing the same release');
  current = 11;
  clock.now += RELEASE_RETRY_SECONDS * 1000;
  await visit();
  const result = await (await ask(data)).json() as { pageProps: { current: number } };
  assert.equal(result.pageProps.current, 11);
  assert.equal((await ask(key)).headers.get('age'), '0');
});

test('a restored build is checked again after a prior negative manifest check', async () => {
  const { ask, settle, site, clock } = setUp({ '/': page(), '/schedule': page(HOUR) });
  await ask('/');
  await ask('/schedule');
  await settle();
  site.live.build = 'other';
  clock.now += BUILD_CHECK_SECONDS * 1000;
  assert.equal((await ask('/', { method: 'HEAD' })).headers.get(STATE_HEADER), 'PASS');
  await settle();
  site.live.build = BUILD;
  clock.now += BUILD_CHECK_SECONDS * 1000;
  assert.equal((await ask('/schedule')).headers.get(STATE_HEADER), 'HIT');
});

test('the Worker tolerates synchronous cache failures for one request and keeps receipts private', async t => {
  // @ts-expect-error Plain Wrangler entry point with the live caches.default getter.
  const { default: worker } = await import('../../workers/edge/worker.mjs');
  const receipt = 'x-arkpedia-edge-generation';
  const headers = { [receipt]: '123.aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' };
  const cache = new StandInCache({ now: 1 });
  const site = standInSite({ '/schedule': page(headers), '/account': page(headers) });
  const pending: Promise<unknown>[] = [];
  let fault = '';
  const unavailable = () => { throw Error('Temporary Cache API fault'); };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    get default() {
      if (fault === 'getter') return unavailable();
      return {
        match: fault === 'match' ? unavailable : cache.match.bind(cache),
        put: fault === 'put' ? unavailable : cache.put.bind(cache),
        delete: fault === 'delete' ? unavailable : cache.delete.bind(cache),
      };
    },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else Reflect.deleteProperty(globalThis, 'caches');
  });
  const ask = async (path = '/schedule') => {
    const response = await worker.fetch(new Request(SITE + path),
      { SITE: site, PAGE_CACHE: { get: async () => null } },
      { waitUntil: (work: Promise<unknown>) => pending.push(work) });
    while (pending.length) await pending.shift();
    assert.equal(response.status, 200);
    assert.equal(response.headers.has(receipt), false);
    assert.equal(await response.text(), html());
    return response.headers.get(STATE_HEADER);
  };
  for (const mode of ['getter', 'match', 'put', 'delete']) {
    cache.entries.clear();
    if (mode === 'delete') {
      const kept = new Response(html('old'), { headers: {
        ...PAGE_HEADERS, 'cache-control': 'max-age=300', 'x-arkpedia-edge-build': 'old',
      } });
      await cache.put(new Request(SITE + '/schedule'), kept);
    }
    fault = mode;
    await ask();
    fault = '';
    if (mode !== 'delete') assert.equal(await ask(), 'MISS', mode);
    assert.equal(await ask(), 'HIT', mode);
  }
  assert.equal(await ask('/account'), null);
});

test('withdrawals require an authoritative 404 while the refresh lease still belongs to this copy', async () => {
  const path = '/operators/Surtr';
  const generation = (at: number) => `${at}.aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`;
  let status = 200;
  const { ask, settle, record, clock, cache } = setUp({ [path]: () => new Response(released(OLD), {
    status, headers: { ...HOUR, 'x-arkpedia-edge-generation': generation(10) },
  }) });
  await ask(path);
  await settle();
  record.release = { pages: { [BUILD]: { [path]: { absent: true, generation: generation(11) } } } };
  status = 503;
  assert.equal((await ask(path)).status, 200);
  await settle();
  assert.equal(cache.entries.size, 1);
  clock.now += 21_000;
  status = 404;
  assert.equal((await ask(path)).status, 200);
  clock.now += 11_000;
  await settle();
  assert.equal(cache.entries.size, 1, 'an expired refresh cannot evict');
  clock.now += 61_000;
  assert.equal((await ask(path)).status, 200);
  await settle();
  assert.equal(cache.entries.size, 0);
  assert.equal((await ask(path)).status, 404);
});
