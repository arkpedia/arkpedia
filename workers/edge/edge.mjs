// The front cache in front of the site Worker (README.md). It answers a page from the data
// centre's cache, so a reader doesn't wait for the site Worker to start, and calls the site
// Worker only on a miss or, in the background, to refresh a stale copy.
//
// No Cloudflare imports: the site's tests run it in Node with a stand-in cache and site
// (scripts/tests/test-edge-worker.ts). worker.mjs hands it caches.default and the binding.

import aliases from '../../config/pilot-route-aliases.json' with { type: 'json' };

/** The longest a data centre keeps a page: the site Worker's own regional copies last a day
 *  too (lib/cloudflare/regionalPageCache.ts). Past its fresh time a copy is answered stale and
 *  refreshed in the background, for as long as the site's stale-while-revalidate allows. */
export const KEEP_SECONDS = 24 * 60 * 60;

/** How long a build found live is trusted before it is checked again. A page from a build no
 *  longer deployed names script and style files the new deploy doesn't have, so after a deploy
 *  an isolate answers the old build's pages for at most this long. */
export const BUILD_CHECK_SECONDS = 30;

/** How long an isolate trusts the release it last read from the site's refresh record. */
export const RELEASE_CHECK_SECONDS = 60;

/** How long before an isolate asks again for a page that still names another release: its own
 *  data centre's regional copy can answer the first time, and is renewed by that request. */
export const RELEASE_RETRY_SECONDS = 20;

/** Where the site Worker's cron records the content release it has regenerated the pages for
 *  (STATE_KEY in scripts/deploy/content-refresh-cron.mjs), in the page cache's R2 bucket. */
export const RELEASE_STATE_KEY = 'release-refresh/state.json';

// A cancelled request may never run its cleanup. Let another reader refresh soon.
const REFRESH_LEASE_MS = 10_000;

/** Response header saying where a page came from: HIT, STALE (answered, refresh started), MISS
 *  (the site Worker answered and the copy was kept) or PASS (the site Worker answered, nothing
 *  kept). */
export const STATE_HEADER = 'x-arkpedia-edge';

// What the kept copy carries for the front cache alone; a reader never sees these.
const KEPT = 'x-arkpedia-edge-';
const KEPT_CACHE_CONTROL = `${KEPT}cache-control`;
const KEPT_VARY = `${KEPT}vary`;
const KEPT_AT = `${KEPT}stored`;
const KEPT_FRESH = `${KEPT}fresh`;
const KEPT_BUILD = `${KEPT}build`;
const KEPT_RELEASE = `${KEPT}release`;
const KEPT_GENERATION = `${KEPT}generation`;
const GENERATION = /^([1-9]\d{0,15})\.[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

// Never answered from the cache: API routes (the account routes among them), the image
// optimiser, Cloudflare's own paths and the static files the site Worker's assets serve.
const PASS_PREFIXES = ['/api/', '/_next/image', '/_next/static/', '/cdn-cgi/'];
const PRIVATE = /^\/(?:account|endfield\/account|dashboard|admin-preview)(?:\/|$)/;
// Next's preview mode renders a page per request for whoever holds these cookies.
const BYPASS_COOKIES = /(?:^|;\s*)(__prerender_bypass|__next_preview_data)=/;
const DATA = /^\/_next\/data\/([^/]+)(\/.+)\.json$/;
const FILE = /\.[A-Za-z0-9]{1,8}$/;
const BUILD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MANIFEST = /\/_next\/static\/([A-Za-z0-9_-]{1,64})\/_buildManifest\.js/;
const RELEASE_ID = /^[a-f0-9]{64}$/;
// The props withContentPage adds (lib/content/server.ts), in a page's payload or its data file.
const CONTENT_RELEASE = /"__contentRelease":\{"release":"([a-f0-9]{64})"/;
// Stripped from the site Worker's request on a miss or refresh, so it answers a whole 200
// the cache can keep; the reader's own condition is then answered here.
const CONDITIONS = ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range', 'range'];

// These static HTML pages read the listed UI state from the browser after hydration.
// Keep the full address if it includes any other parameter.
const FILTER_PARAMS = new Map([
  ['/operators', new Set(['q', 'rarity', 'class', 'branch', 'faction', 'gender', 'obtain', 'obtain-type', 'owned', 'dir', 'sort', 'cn'])],
  ['/community/statistics', new Set(['q', 'metric', 'section', 'mode', 'order', 'class', 'rarity', 'server', 'stage'])],
  ['/polls/favourite-skins', new Set(['q', 'view', 'rated', 'ratedOrder', 'tierSize', 'skin', 'group', 'display', 'resultsQ', 'sort', 'order', 'weighted', 'detail'])],
]);

function cacheKey(request) {
  const url = new URL(request.url);
  const filters = FILTER_PARAMS.get(url.pathname);
  if (url.search && filters && [...url.searchParams.keys()].every(key => filters.has(key))) url.search = '';
  return new Request(url);
}

/** Whether a request is for a page or its data, which the front cache answers. Everything
 *  else goes straight to the site Worker. */
export function fromCache(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const { pathname } = new URL(request.url);
  const data = DATA.exec(pathname);
  if (PASS_PREFIXES.some((prefix) => pathname.startsWith(prefix)) || PRIVATE.test(data?.[2] ?? pathname)) return false;
  const { headers } = request;
  if (headers.has('authorization') || headers.has('range') || headers.has('upgrade')) return false;
  if (BYPASS_COOKIES.test(headers.get('cookie') ?? '')) return false;
  if (data) return true;
  return !FILE.test(pathname.slice(pathname.lastIndexOf('/') + 1));
}

function directives(value) {
  const found = new Map();
  for (const part of (value ?? '').split(',')) {
    const [name, argument] = part.trim().split('=');
    if (name) found.set(name.toLowerCase(), argument === undefined ? true : argument.replace(/^"|"$/g, ''));
  }
  return found;
}

function seconds(value) {
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : undefined;
}

/** How long the site's Cache-Control lets a response be kept, in seconds: `fresh` (answered
 *  as it is), `keep` (answered stale meanwhile, refreshed in the background). Null when it may
 *  not be kept: private, no-store, no-cache, or no lifetime at all. */
export function lifetime(headers) {
  const cc = directives(headers.get('cache-control'));
  if (cc.has('private') || cc.has('no-store') || cc.has('no-cache')) return null;
  const fresh = seconds(cc.get('s-maxage')) ?? seconds(cc.get('max-age'));
  if (fresh === undefined) return null;
  const stale = cc.has('must-revalidate') || cc.has('proxy-revalidate') ? 0 : (seconds(cc.get('stale-while-revalidate')) ?? 0);
  const keep = Math.min(fresh + stale, KEEP_SECONDS);
  return keep > 0 ? { fresh: Math.min(fresh, keep), keep } : null;
}

/** The build a page belongs to: a data file's from its address, a page's from the build
 *  manifest its HTML loads. Null when it can't be told, and such a page isn't kept. */
export function buildOf(url, html) {
  const data = DATA.exec(new URL(url).pathname);
  if (data) return BUILD_ID.test(data[1]) ? data[1] : null;
  return html === undefined ? null : (MANIFEST.exec(html)?.[1] ?? null);
}

/** The content release a page or its data was rendered from; null when it names none. */
export function releaseOf(text) {
  return CONTENT_RELEASE.exec(text)?.[1] ?? null;
}

/** V2 includes individual, verified pages even during a partial sweep.
 * An older writer signals only a complete global release. */
export async function readRefreshedRelease(bucket) {
  const record = await (await bucket.get(RELEASE_STATE_KEY))?.json();
  if (record?.version === 2) return { pages: record.pages ?? {} };
  return !record?.version && record?.refreshed === true && RELEASE_ID.test(record.release ?? '') ? record.release : null;
}

function refreshTarget(record, key, kept) {
  if (!record) return null;
  const release = kept.get(KEPT_RELEASE);
  const build = kept.get(KEPT_BUILD);
  if (typeof record === 'string') return release && record !== release ? { release: record, build } : null;
  const { pathname } = new URL(key.url);
  const data = DATA.exec(pathname);
  const path = data?.[2] === '/index' ? '/' : (data?.[2] ?? pathname);
  const target = record.pages?.[build]?.[aliases.routes[path] ?? path];
  if (!target || !GENERATION.test(target.generation)) return null;
  const absent = target.absent === true && target.release === undefined;
  if (!absent && !RELEASE_ID.test(target.release)) return null;
  const current = kept.get(KEPT_GENERATION);
  // A later ordinary ISR render may already have superseded the receipt.
  if (current === target.generation || parseInt(current, 10) > parseInt(target.generation, 10)) return null;
  return { build, release: target.release, generation: target.generation, absent };
}

/** Whether the reader's own copy is still current (If-None-Match, else If-Modified-Since). */
export function notModified(request, headers) {
  const tags = request.headers.get('if-none-match');
  if (tags !== null) {
    const etag = headers.get('etag');
    const opaque = (tag) => tag.trim().replace(/^W\//, '');
    return Boolean(etag) && (tags.trim() === '*' || tags.split(',').some((tag) => opaque(tag) === opaque(etag)));
  }
  const since = Date.parse(request.headers.get('if-modified-since') ?? '');
  const modified = Date.parse(headers.get('last-modified') ?? '');
  return !Number.isNaN(since) && !Number.isNaN(modified) && modified <= since;
}

/** The copy the Cache API keeps. Its Cache-Control becomes the time to keep it, because the
 *  Cache API honours neither s-maxage's meaning here nor stale-while-revalidate; the site's own
 *  header, Vary and the time kept ride along for the answer. Vary goes: the Cache API can't
 *  ignore it, and the pages router never varies on the RSC headers Next lists. */
export function keptCopy(response, body, { fresh, keep }, build, now, release = null) {
  const headers = new Headers(response.headers);
  headers.set(KEPT_CACHE_CONTROL, headers.get('cache-control') ?? '');
  if (headers.has('vary')) headers.set(KEPT_VARY, headers.get('vary'));
  headers.delete('vary');
  headers.delete('age');
  headers.set('cache-control', `max-age=${keep}`);
  headers.set(KEPT_AT, String(now));
  headers.set(KEPT_FRESH, String(fresh));
  headers.set(KEPT_BUILD, build);
  if (release) headers.set(KEPT_RELEASE, release);
  return new Response(body, { status: 200, headers });
}

/** Whether a kept copy is still within its fresh time. */
export function isFresh(kept, now) {
  return (now - Number(kept.headers.get(KEPT_AT))) / 1000 < Number(kept.headers.get(KEPT_FRESH));
}

/** A kept copy as the reader gets it: the site's own headers back, its age, and where it came
 *  from. A HEAD gets the headers alone; a reader whose copy is current gets a 304. */
export function answerFrom(kept, request, state, now) {
  const headers = new Headers(kept.headers);
  headers.set('cache-control', headers.get(KEPT_CACHE_CONTROL) ?? '');
  if (headers.has(KEPT_VARY)) headers.set('vary', headers.get(KEPT_VARY));
  headers.set('age', String(Math.max(0, Math.floor((now - Number(headers.get(KEPT_AT))) / 1000))));
  for (const name of [...headers.keys()].filter((name) => name.startsWith(KEPT))) headers.delete(name);
  headers.set(STATE_HEADER, state);
  if (notModified(request, headers)) {
    headers.delete('content-length');
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : kept.body, { status: 200, headers });
}

function marked(response, state) {
  const headers = new Headers(response.headers);
  headers.delete(KEPT_GENERATION);
  headers.set(STATE_HEADER, state);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** The request the site Worker gets on a miss or refresh: a GET without the reader's
 *  conditions, redirects handed back rather than followed. */
function siteRequest(request, address, purpose) {
  const headers = new Headers(request.headers);
  for (const name of CONDITIONS) headers.delete(name);
  headers.delete(KEPT_GENERATION);
  headers.set('x-arkpedia-edge-receipts', '2');
  // Lets wrangler tail tell the front cache's calls apart.
  headers.set(STATE_HEADER, purpose);
  return new Request(address, { method: 'GET', headers, redirect: 'manual' });
}

// A binding can reject asynchronously or throw before returning a promise.
async function bestEffort(operation) {
  try { await operation(); } catch { /* A later request can try again. */ }
}

/**
 * The front cache's request handler. `now` is injectable for the tests. Only completed
 * build results and refresh deadlines can be shared across requests. Cloudflare may
 * drop a pending promise when its request ends, leaving any other reader stuck.
 */
export function createEdge({ now = Date.now } = {}) {
  const builds = new Map();
  const refreshing = new Map();
  const askedForRelease = new Map();
  let refreshed = { record: null, until: 0 };

  /** Whether `build` is the deployed one: its build manifest is one of the site Worker's
   *  static files, which its assets answer without starting the Worker. A 404 also
   *  expires so a restored version becomes live again after rollback. */
  async function isLive(build, origin, site) {
    if (!build || !BUILD_ID.test(build)) return false;
    const known = builds.get(build);
    if (known && known.until > now()) return known.live;
    try {
      const { status } = await site.fetch(new Request(`${origin}/_next/static/${build}/_buildManifest.js`, { method: 'HEAD', redirect: 'manual' }));
      if (status === 200) builds.set(build, { until: now() + BUILD_CHECK_SECONDS * 1000, live: true });
      if (status === 404) builds.set(build, { until: now() + BUILD_CHECK_SECONDS * 1000, live: false });
      return status === 200;
    } catch {
      return false;
    }
  }

  /** Asks the site Worker for `key`'s page and keeps the answer if it may be kept. Returns the
   *  response for the reader and the pending put, or null when nothing is kept. */
  async function fetchAndKeep(key, request, purpose, { cache, site, refreshedRelease }, ownsRefresh, target, previous) {
    const response = await site.fetch(siteRequest(request, key.url, purpose));
    // Confirm a withdrawal against the site. An old regional 200 may arrive
    // first. A failing upstream or an expired lease must leave the copy alone.
    if (response.status === 404 && ownsRefresh?.() && (!target || target.absent) && !response.headers.has('set-cookie')) {
      const current = await cache.match(key);
      if (current && current.headers.get(KEPT_GENERATION) === previous) {
        const latest = refreshTarget(await refreshedRelease(), key, current.headers);
        const withdrawn = target ? latest?.absent && latest.generation === target.generation
          : !latest || latest.absent;
        if (withdrawn && ownsRefresh()) await cache.delete(key);
      }
    }
    const plan = response.status === 200 && !response.headers.has('set-cookie') && !/\*/.test(response.headers.get('vary') ?? '') && lifetime(response.headers);
    if (!plan) return { response, put: null };
    const body = await response.arrayBuffer();
    const text = new TextDecoder().decode(body);
    const html = /text\/html/i.test(response.headers.get('content-type') ?? '') ? text : undefined;
    const build = buildOf(key.url, html);
    const headers = new Headers(response.headers);
    const generation = headers.get(KEPT_GENERATION);
    headers.delete(KEPT_GENERATION);
    const answer = new Response(body, { status: response.status, statusText: response.statusText, headers });
    const release = releaseOf(text);
    // The first read in this location can still be the old regional copy.
    // Never reset its freshness or stamp it with a requested generation.
    if (!build || (ownsRefresh && !ownsRefresh())
      || (target && (target.build !== build || target.release !== release))
      || (target?.generation && target.generation !== generation
        && !(GENERATION.test(generation) && parseInt(generation, 10) > parseInt(target.generation, 10)))
      || (previous && (!GENERATION.test(generation) || parseInt(generation, 10) < parseInt(previous, 10)))) return { response: answer, put: null };
    // A page the site Worker just served is from the live build.
    builds.set(build, { until: now() + BUILD_CHECK_SECONDS * 1000, live: true });
    return { response: answer, put: bestEffort(() => cache.put(key, keptCopy(response, body.slice(0), plan, build, now(), release))) };
  }

  /** Starts a background refresh of `key` and returns it, or null when one is running here. */
  function refresh(key, request, bindings, at, kept, target) {
    // Deadlines are in insertion order. Reclaim abandoned URLs even if never revisited.
    for (const [url, until] of refreshing) {
      if (until > at) break;
      refreshing.delete(url);
    }
    if (refreshing.has(key.url)) return null;
    const until = at + REFRESH_LEASE_MS;
    refreshing.set(key.url, until);
    const ownsRefresh = () => refreshing.get(key.url) === until && now() < until;
    return fetchAndKeep(key, request, 'refresh', bindings, ownsRefresh, target, kept.get(KEPT_GENERATION))
      .then(({ put }) => put)
      .catch(() => {})
      .finally(() => {
        if (ownsRefresh()) refreshing.delete(key.url);
      });
  }

  /** No shared pending work. A failed adoption backs off per URL, and a
   * newer receipt can be tried immediately. Legacy writers cannot identify
   * untouched routes, so discovery against their markers is bounded too. */
  function adopt(key, request, bindings, kept, target) {
    if (!target) return null;
    const at = now();
    const id = target.generation ?? target.release;
    const prior = askedForRelease.get(key.url);
    if (prior?.id === id && prior.until > at) return null;
    const work = refresh(key, request, bindings, at, kept, target);
    if (!work) return null;
    const attempt = prior?.id === id ? Math.min(3, prior.attempt + 1) : 0;
    const seconds = [RELEASE_RETRY_SECONDS, 60, 300, 900][attempt];
    askedForRelease.delete(key.url);
    if (askedForRelease.size >= 512) askedForRelease.delete(askedForRelease.keys().next().value);
    askedForRelease.set(key.url, { id, attempt, until: at + seconds * 1000 });
    return work;
  }

  function checkRelease(key, request, bindings, kept) {
    const check = () => adopt(key, request, bindings, kept, refreshTarget(refreshed.record, key, kept));
    const at = now();
    if (refreshed.until > at) return check();
    return bindings.refreshedRelease().catch(() => null).then(record => {
      if (refreshed.until <= at) refreshed = { record, until: now() + RELEASE_CHECK_SECONDS * 1000 };
      return check();
    });
  }

  return async function answer(request, { cache, site, waitUntil, refreshedRelease }) {
    if (!fromCache(request)) {
      const response = await site.fetch(request);
      if (!response.headers.has(KEPT_GENERATION)) return response;
      const headers = new Headers(response.headers);
      headers.delete(KEPT_GENERATION);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    // A HEAD reads the GET's copy. For known filters we also fetch the canonical HTML.
    const key = cacheKey(request);
    const bindings = { cache, site, refreshedRelease };

    if (!cache) return marked(await site.fetch(request), 'PASS');
    let kept;
    try { kept = await cache.match(key); }
    catch { return marked(await site.fetch(request), 'PASS'); }
    if (kept) {
      if (await isLive(kept.headers.get(KEPT_BUILD), new URL(request.url).origin, site)) {
        const at = now();
        const fresh = isFresh(kept, at);
        const started = !fresh ? refresh(key, request, bindings, at, kept.headers)
          : kept.headers.has(KEPT_RELEASE) || kept.headers.has(KEPT_GENERATION)
            ? checkRelease(key, request, bindings, kept.headers) : null;
        if (started) waitUntil(started);
        return answerFrom(kept, request, fresh ? 'HIT' : 'STALE', at);
      }
      waitUntil(bestEffort(() => cache.delete(key)));
    }

    // A HEAD doesn't fill the cache: the site Worker answers it as it would without one.
    if (request.method === 'HEAD') return marked(await site.fetch(request), 'PASS');
    const { response, put } = await fetchAndKeep(key, request, 'miss', bindings);
    if (!put) return marked(response, 'PASS');
    waitUntil(put);
    const headers = new Headers(response.headers);
    headers.set(STATE_HEADER, 'MISS');
    if (notModified(request, headers)) {
      headers.delete('content-length');
      return new Response(null, { status: 304, headers });
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
