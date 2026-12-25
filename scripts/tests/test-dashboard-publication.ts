import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { SQLInputValue } from 'node:sqlite';
import r2Cache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import { getRouteCacheKey } from 'next/dist/server/lib/route-cache-key';
import { decodePathParams } from 'next/dist/server/lib/router-utils/decode-path-params';
import type { RouteKind } from 'next/dist/server/route-kind';
import { operatorPageCache } from '../../lib/cloudflare/operatorPageCache';
import { STATE_KEY } from '../../lib/cloudflare/refreshState.mjs';
import { contentFileUrlPath, pageFilePath } from '../../lib/content/pagePaths.mjs';
import { CONTENT_SCHEMA } from '../../lib/content/types';
import { refreshAfterSave } from '../../lib/dashboard/pageMaintenance';
import { operatorHref } from '../../lib/operators/operatorHref';
import events from '../../pages/api/dashboard/offline-events';
import guides from '../../pages/api/dashboard/operator-guides';
import visibility from '../../pages/api/dashboard/page-visibility';
import videos from '../../pages/api/dashboard/videos';
import channels from '../../pages/api/dashboard/youtube-channels';
import { translationContext } from './helpers/translationContext';

const production = { ARKPEDIA_DEPLOYMENT_ROLE: 'production', ARKPEDIA_AUTH_URL: 'https://www.arkpedia.net' };

test('Admin edits acknowledge only verified HTML and data, preserving committed edits when refresh fails', async t => {
  t.mock.method(console, 'info', () => {});
  const { sqlite, env, admin, headers, close } = await translationContext();
  t.after(close);
  const signed = await headers(admin);
  for (const name of ['0026_operator_guides', '0032_page_visibility', '0039_offline_events', '0041_video_placements', '0047_youtube_channels']) {
    sqlite.exec(readFileSync('migrations/accounts/' + name + '.sql', 'utf8'));
  }
  const statement = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => statement(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
  });
  const build = 'dashboard-test', release = 'b'.repeat(64), revision = 'c'.repeat(40);
  const objects = new Map<string, { value: string; version: string; uploaded: Date; etag: string }>();
  let writes = 0, rejectReceipt = false;
  const bucket = {
    head: async (key: string) => objects.get(key) ?? null,
    get: async (key: string) => {
      const entry = objects.get(key);
      return entry ? { ...entry, text: async () => entry.value, json: async () => JSON.parse(entry.value) } : null;
    },
    put: async (key: string, value: string) => {
      if (rejectReceipt && key === STATE_KEY) throw Error('Receipt unavailable');
      const version = String(++writes), entry = { value, version, etag: version, uploaded: new Date() };
      objects.set(key, entry);
      return entry;
    },
  };
  Object.assign(env, production, { ARKPEDIA_ACCOUNTS_DB: { prepare: statement }, NEXT_INC_CACHE_R2_BUCKET: bucket });
  const evicted: string[] = [];
  const before = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    open: async () => ({ put: async () => {} }),
    default: { delete: async (request: Request) => evicted.push(new URL(request.url).pathname) },
  } });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'caches', before); else Reflect.deleteProperty(globalThis, 'caches'); });
  const root = 'https://data.test';
  for (const [key, value] of Object.entries({ NEXT_BUILD_ID: build, OPEN_NEXT_BUILD_ID: 'cache-test',
    ARKPEDIA_CONTENT_URL: root, ARKPEDIA_CONTENT_DISABLED: '0', ARKPEDIA_EXPORT_CONTENT: '0' })) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const name = "Ch'en the Holungday", internalName = 'char_1013_chen2', videoId = 'abcdefghijk';
  const operator = operatorHref(name, null), schema = CONTENT_SCHEMA;
  const eventName = 'Tactical Support #1', event = '/events/' + encodeURIComponent(eventName);
  const documents = new Map<string, string>();
  const record = (route: string, props: object) => {
    const path = pageFilePath(route), body = JSON.stringify({ props });
    documents.set(root + '/' + revision + '/release/' + contentFileUrlPath(path), body);
    return { path, bytes: Buffer.byteLength(body), sha256: hash(body) };
  };
  const manifest = JSON.stringify({ schema, release, assets: { 'arkpedia-image-assets': revision, 'arkpedia-skin-assets': revision },
    files: {}, pages: {
      [operator]: record(operator, { operator: { internalName, name, skills: [], guides: [{ videoId }] } }),
      [event]: record(event, { videos: [] }),
    } });
  const access = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === root + '/live/current.json') return Response.json({ schema, release, revision, manifestSha256: hash(manifest) });
    if (url === root + '/' + revision + '/release/manifest.json') return new Response(manifest);
    if (documents.has(url)) return new Response(documents.get(url));
    return access(input, options);
  };

  const adapter = operatorPageCache(r2Cache);
  const rendered: string[] = [];
  const call = async (handler: typeof visibility, body: object) => {
    const req = { headers: signed, method: handler === visibility ? 'PUT' : 'POST', query: { operator: name }, body };
    let status = 200, result: { refreshed?: boolean; pending?: string[]; revision?: number } = {};
    const res = { setHeader() {}, status(code: number) { status = code; return this; }, json(data: typeof result) { result = data; },
      async revalidate(route: string) {
        assert.deepEqual(req.headers, { host: 'www.arkpedia.net' });
        rendered.push(route);
        if (route === '/world/youtube-live') return; // A successful callback alone proves no write.
        const sourceRoute = route === operator ? '/operators/[name]' : route === event ? '/events/[slug]' : route;
        const key = getRouteCacheKey(decodePathParams(route), { kind: 'PAGES' as RouteKind, sourceRoute });
        const json = { pageProps: { __contentRelease: { release }, revision: rendered.length } };
        const html = '<script id="__NEXT_DATA__">' + JSON.stringify({ props: json, page: sourceRoute, buildId: build }) + '</script>';
        await adapter.set(key, { type: 'page', html, json, revalidate: 60 }, 'cache');
      },
    };
    await handler(req as never, res as never);
    assert.equal(status, 200, JSON.stringify(result));
    assert.equal(req.headers, signed);
    return result;
  };
  const receipts = () => JSON.parse(objects.get(STATE_KEY)!.value).pages[build];
  const ineligible = ['/account', '/dashboard/campaigns', '/api/search-feeds', '/unknown'];
  assert.deepEqual(await refreshAfterSave(ineligible, production, { headers: signed }, async route => {
    rendered.push(route);
  }), ineligible);
  assert.equal(rendered.length, 0, 'private or unowned paths must not use unverified revalidation');
  const setting = { mode: 'listed', revision: 0, showAt: null, hideAt: null };
  for (const id of ['ccb', 'matrix', 'is', 'endfield-operator-build']) await call(visibility, { ...setting, id });
  assert.equal(rendered.length, 0, 'server-rendered managed pages need no regeneration');
  await call(visibility, { ...setting, id: '/schedule' });
  assert.ok(receipts()['/schedule']);
  const id = crypto.randomUUID();
  sqlite.prepare("INSERT INTO offline_events VALUES (?, 'event', '{}', 1, 1, 1, 'editor')").run(id);
  assert.equal((await call(events, { action: 'unpublish', id, revision: 1 })).refreshed, true);
  assert.ok(receipts()['/world']);
  const source = { kind: 'video', label: '', creator: '' };
  const edited = await call(guides, { key: 'video:' + videoId, source, revision: 0, value: { ...source, label: 'Guide' } });
  assert.equal(edited.refreshed, true);
  const guide = receipts()[operator].generation;
  const moved = await call(videos, { action: 'move', target: 'operator:' + internalName, destination: 'event:' + eventName,
    revision: 0, videoId, value: { videoId, title: 'Trailer', creator: 'Fixture', kind: 'trailer', startSeconds: 0 } });
  assert.deepEqual(moved.pending, []);
  assert.notEqual(receipts()[operator].generation, guide);
  assert.ok(receipts()[event]);
  evicted.length = 0;
  const saved = await call(channels, { action: 'save', channelId: 'UC' + 'X'.repeat(22), revision: 0, label: 'Fixture' });
  assert.deepEqual(saved.pending, ['/world/youtube-live']);
  assert.deepEqual(evicted, ['/api/search-feeds', '/world', '/world/videos', '/']);
  assert.deepEqual(Object.keys(receipts()).sort(), ['/', event, operator, '/schedule', '/world', '/world/videos']);
  const schedule = receipts()['/schedule'];
  rejectReceipt = true;
  evicted.length = 0;
  const committed = await call(visibility, { ...setting, id: '/schedule', mode: 'unlisted', revision: 1 });
  assert.equal(committed.revision, 2);
  assert.equal(committed.refreshed, false);
  assert.deepEqual(receipts()['/schedule'], schedule);
  assert.deepEqual(evicted, []);
});

test('a missing public origin or production store leaves edits pending, and Preview stays isolated', async () => {
  const routes = ['/community/videos', '/community', '/'];
  const req = { headers: { host: 'admin.test' } };
  const rendered: string[] = [];
  const run = async (path: string) => { rendered.push(path); };
  assert.deepEqual(await refreshAfterSave(routes, {}, req, run), routes);
  assert.deepEqual(await refreshAfterSave(routes, production, req, run), routes);
  assert.equal(rendered.length, 0);
  const staging = { ARKPEDIA_DEPLOYMENT_ROLE: 'staging', ARKPEDIA_AUTH_URL: 'https://preview.arkpedia.net' };
  assert.deepEqual(await refreshAfterSave(routes, staging, req, async path => {
    assert.deepEqual(req.headers, { host: 'preview.arkpedia.net' });
    rendered.push(path);
    if (path === '/world') throw Error('Render unavailable');
  }), ['/community']);
  assert.deepEqual(rendered, ['/world/videos', '/world', '/']);
  assert.deepEqual(req.headers, { host: 'admin.test' });
});
