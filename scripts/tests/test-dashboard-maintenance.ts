import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenanceStatus, publicPageOrigin, refreshPublicPage, refreshRouteBatch } from '../../lib/dashboard/pageMaintenance';
import { normalizeRefreshPath, PAGE_NAMES, REFRESH_PAGE_GROUPS, REFRESH_PAGES } from '../../lib/dashboard/refreshPages';
import { CONTENT_SCHEMA } from '../../lib/content/types';

const origin = 'https://www.arkpedia.net';
const published = 'a'.repeat(64);
const previous = 'b'.repeat(64);

test('page checks use the published pointer, public page identity and recorded refresh independently', async t => {
  const recorded = new Date('2026-11-22T12:34:56Z');
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/current.json')) {
      return Response.json({ schema: CONTENT_SCHEMA, release: published, revision: 'c'.repeat(40), manifestSha256: published });
    }
    if (url.pathname === '/about') return new Response('temporarily unavailable', { status: 503 });
    const page = url.pathname === '/support' ? '/404' : url.pathname;
    const release = url.pathname === '/' ? previous : published;
    return new Response('<script id="__NEXT_DATA__" type="application/json">' +
      JSON.stringify({ page, props: { pageProps: { __contentRelease: { release } } } }) + '</script>');
  });
  const bucket = { list: async () => ({ objects: [{ key: 'dashboard/page-refresh/home', uploaded: recorded }] }) };
  const data = await maintenanceStatus(origin, bucket);
  assert.equal(data.published, published);
  assert.equal(data.historyAvailable, true);
  assert.deepEqual(data.pages.filter(p => p.versionChecked).map(p => [p.route, p.served, p.lastRefresh]), [
    ['/', previous, recorded.toISOString()], ['/about', null, null], ['/support', null, null], ['/schedule', published, null],
    ['/skins', published, null], ['/stages/browse', published, null], ['/story', published, null],
  ]);
  assert.equal(data.pages.length, REFRESH_PAGES.length);
  assert.equal((await maintenanceStatus(origin)).historyAvailable, false);
});

test('normalizeRefreshPath accepts valid public routes and rejects unsafe or internal paths', () => {
  assert.equal(normalizeRefreshPath('/'), '/');
  assert.equal(normalizeRefreshPath('/operators/Texas%20the%20Omertosa'), '/operators/Texas%20the%20Omertosa');
  assert.equal(normalizeRefreshPath('/events/lone-trail/'), '/events/lone-trail');
  assert.equal(normalizeRefreshPath('  /polls/tier-list/  '), '/polls/tier-list');
  assert.equal(normalizeRefreshPath('/music/album-id'), '/music/album-id');

  for (const bad of [
    '',
    'operators',
    'https://www.arkpedia.net/operators',
    '//evil.example/foo',
    '/operators//Surtr',
    '/operators/../secret',
    '/operators/%2e%2e/secret',
    '/operators/Surtr?tab=skills',
    '/operators/Surtr#skills',
    '/api/dashboard/maintenance',
    '/dashboard/campaigns',
    '/admin-preview',
    '/_next/static/chunk.js',
    '/API/health',
    '/%61pi/dashboard/maintenance',
    '/%64ashboard/videos',
    '/%61dmin-preview',
    '/%5fnext/data/foo',
    '/operators/%00test',
    '/operators/bad%ZZ',
    '/operators/has space',
  ]) {
    assert.equal(normalizeRefreshPath(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
});

test('REFRESH_PAGE_GROUPS partitions REFRESH_PAGES cleanly with names for every route', () => {
  const grouped = REFRESH_PAGE_GROUPS.flatMap(g => g.routes);
  assert.deepEqual(grouped, [...REFRESH_PAGES]);
  assert.equal(new Set(grouped).size, REFRESH_PAGES.length);
  for (const route of REFRESH_PAGES) {
    assert.ok(PAGE_NAMES[route]?.trim(), `missing PAGE_NAMES for ${route}`);
    assert.equal(normalizeRefreshPath(route), route);
  }
});

test('refreshRouteBatch sweeps routes in batches and reports succeeded and failed routes', async () => {
  const req = { headers: { host: 'admin.arkpedia.net' } };
  const bucket = { put: async () => {} };
  const result = await refreshRouteBatch(
    ['/', '/polls/tier-list', '/polls/chart-maker', '/music'],
    origin,
    req,
    async path => { if (path === '/music') throw new Error('boom'); },
    bucket,
    undefined,
    2,
  );
  assert.deepEqual(result.succeeded, ['/', '/polls/tier-list', '/polls/chart-maker']);
  assert.deepEqual(result.failed, [{ route: '/music', error: 'boom' }]);
});

test('a refresh targets the public host, restores admin headers and only records completed regeneration', async () => {
  const headers = { host: 'admin.arkpedia.net', cookie: 'fixture' };
  const req = { headers };
  const keys: string[] = [];
  const bucket = { put: async (key: string) => { keys.push(key); } };
  const run = async (path: string) => {
    assert.equal(path, '/');
    assert.deepEqual(req.headers, { host: 'www.arkpedia.net' });
  };
  assert.deepEqual(await refreshPublicPage('/', origin, req, run, bucket), { refreshed: '/' });
  assert.equal(req.headers, headers);
  await assert.rejects(refreshPublicPage('/about', origin, req, async () => { throw Error('failed'); }, bucket));
  assert.equal(req.headers, headers);
  assert.deepEqual(keys, ['dashboard/page-refresh/home']);
  assert.ok((await refreshPublicPage('/', origin, req, run, { put: async () => { throw Error('storage'); } })).warning);
  assert.equal(publicPageOrigin('staging', origin), null);
  assert.equal(publicPageOrigin('production', origin), origin);
});

test('refreshPublicPage evicts both front-edge HTML and matching _next/data cache entries only after revalidate succeeds', async () => {
  const req = { headers: { host: 'admin.arkpedia.net' } };
  const bucket = { put: async () => {} };
  const deleted: string[] = [];
  const edgeCache = {
    match: async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === `${origin}/` || url === `${origin}/skins`) {
        return new Response('<script src="/_next/static/build_abc123/_buildManifest.js"></script>');
      }
      return undefined;
    },
    delete: async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      deleted.push(url);
      return true;
    },
  };

  await refreshPublicPage('/', origin, req, async () => {}, bucket, edgeCache);
  await refreshPublicPage('/skins', origin, req, async () => {}, bucket, edgeCache);
  assert.deepEqual(deleted, [
    `${origin}/_next/data/build_abc123/index.json`,
    `${origin}/`,
    `${origin}/_next/data/build_abc123/skins.json`,
    `${origin}/skins`,
  ]);

  deleted.length = 0;
  await assert.rejects(
    refreshPublicPage('/skins', origin, req, async () => { throw new Error('revalidate failed'); }, bucket, edgeCache),
    /revalidate failed/,
  );
  assert.deepEqual(deleted, []);
});

test('a failing default Cache getter cannot undo a successful Admin refresh', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    get default() { throw Error('Cache unavailable'); },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'caches', previous);
    else Reflect.deleteProperty(globalThis, 'caches');
  });
  const result = await refreshPublicPage('/schedule', 'https://www.arkpedia.net',
    { headers: {} }, async () => {}, { put: async () => {} });
  assert.deepEqual(result, { refreshed: '/schedule' });
});
