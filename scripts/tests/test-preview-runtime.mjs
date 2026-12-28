import test from 'node:test';
import { PREVIEW_CSP, protectPreviewRequest } from '../deploy/preview-security.mjs';
import { createEdge } from '../../workers/edge/edge.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('requests, explicit revalidation and queued revalidation self-call the same private review Worker', async () => {
  const source = readFileSync('scripts/deploy/preview-worker.mjs', 'utf8').replace(/^import .*;$/gm, '');
  const calls = [];
  const self = { fetch() {} };
  const ctx = { exports: { PreviewSelf: self } };
  const env = { NEXT_INC_CACHE_R2_BUCKET: {}, WORKER_SELF_REFERENCE: { fetch() { throw Error('production called'); } } };
  const prelude = `const protectPreviewRequest=globalThis.__previewProtect;const calls=globalThis.__previewCalls;const app={fetch(...args){calls.push(args);return new Response('ok')}};class WorkerEntrypoint{constructor(ctx,env){this.ctx=ctx;this.env=env}}class OpenNextQueue{constructor(ctx,env){this.ctx=ctx;this.env=env}};`;
  globalThis.__previewCalls = calls;
  globalThis.__previewProtect = protectPreviewRequest;
  try {
    const module = await import('data:text/javascript;base64,' + Buffer.from(prelude + source).toString('base64'));
    await module.default.fetch(new Request('https://review.example/'), env, ctx);
    await new module.PreviewSelf(ctx, env).fetch(new Request('https://review.example/revalidate'));
    for (const [, actual] of calls) {
      assert.equal(actual.WORKER_SELF_REFERENCE, self);
      assert.equal(actual.NEXT_INC_CACHE_R2_BUCKET, env.NEXT_INC_CACHE_R2_BUCKET);
    }
    assert.equal(calls.length, 2);
    const queue = new module.DOQueueHandler(ctx, env);
    assert.equal(queue.env.WORKER_SELF_REFERENCE, self);
    assert.notEqual(env.WORKER_SELF_REFERENCE, self, 'original environment is not mutated');
  } finally { delete globalThis.__previewCalls; delete globalThis.__previewProtect; }
});
test('Production limits account ingress before application work and fails closed without its bindings', async () => {
  let applicationCalls = 0;
  const run = () => { applicationCalls++; return new Response('ok'); };
  const request = new Request('https://www.arkpedia.net/api/cloud-account', { headers: { 'cf-connecting-ip': '192.0.2.1' } });
  const env = { ACCOUNT_TRAFFIC_LIMIT: { limit: async () => ({success:true}) }, ACCOUNT_IP_LIMIT: { limit: async () => ({success:false}) } };
  const denied = await protectPreviewRequest(request,env,run);
  assert.equal(denied.status,429); assert.equal(denied.headers.get('retry-after'),'60'); assert.equal(applicationCalls,0);
  assert.equal((await protectPreviewRequest(request,{},run)).status,503);
  assert.equal((await protectPreviewRequest(new Request('https://www.arkpedia.net/api/account-import/replay-permit'),{},run)).status,503);
  for (const path of ['stats', 'supports', 'sharing', 'availability']) {
    const community = new Request(`https://www.arkpedia.net/api/community/${path}`);
    assert.equal((await protectPreviewRequest(community, {}, run)).status, 503);
    assert.equal(applicationCalls, 0, 'community traffic is bounded before application work');
  }
  for (const action of ['begin', 'start', 'complete', 'redeem']) {
    const native = new Request(`https://www.arkpedia.net/api/native-auth/${action}`, { headers: { 'cf-connecting-ip': '192.0.2.1' } });
    assert.equal((await protectPreviewRequest(native, {}, run)).status, 503);
    assert.equal((await protectPreviewRequest(native, env, run)).status, 429);
    assert.equal(applicationCalls, 0, 'native sign-in is bounded before application work');
  }
  const publicPage = await protectPreviewRequest(new Request('https://www.arkpedia.net/music'),{},run);
  assert.equal(publicPage.status,200); assert.equal(applicationCalls,1);
  assert.match(publicPage.headers.get('content-security-policy'),/object-src 'none'/);
  assert.match(publicPage.headers.get('content-security-policy-report-only'),/script-src/);
  assert.equal(publicPage.headers.get('strict-transport-security'),'max-age=604800');
  // A forwarded Worker IP is shared, but can never skip the aggregate cap.
  const forwarded = new Request(request,{headers:{'cf-connecting-ip':'2a06:98c0:3600::103'}});
  env.ACCOUNT_TRAFFIC_LIMIT.limit=async()=>({success:false});
  assert.equal((await protectPreviewRequest(forwarded,env,run)).status,429);
  assert.equal(applicationCalls,1);
});

test('packaged account routes stay private even when the auth library replaces cache headers', async () => {
  const env = { ACCOUNT_TRAFFIC_LIMIT: { limit: async () => ({success:true}) }, ACCOUNT_IP_LIMIT: { limit: async () => ({success:true}) } };
  for (const host of ['www.arkpedia.net', 'arkpedia.cloudflare-1ff.workers.dev']) {
    for (const path of ['auth/get-session', 'native-auth/redeem']) {
    const response = await protectPreviewRequest(new Request(`https://${host}/api/${path}`), env,
      () => Response.json(null, { headers: { 'cache-control': 'no-store', vary: 'Accept-Encoding' } }));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('vary'), 'Accept-Encoding, Cookie');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    }
  }
});

test('only a compatible canonical edge request receives the internal page generation', async () => {
  const header = 'x-arkpedia-edge-generation';
  const run = async () => new Response('ok', { headers: { [header]: 'receipt' } });
  for (const host of ['cde91234-release-review-arkpedia.cloudflare-1ff.workers.dev', 'admin.arkpedia.net', 'app.workers.dev', 'www.arkpedia.net']) {
    for (const protocol of ['1', '2']) {
      const request = new Request(`https://${host}/schedule`, { headers: { 'x-arkpedia-edge-receipts': protocol } });
      const response = await protectPreviewRequest(request, {}, run);
      assert.equal(response.headers.has(header), host === 'www.arkpedia.net' && protocol === '2');
    }
  }
});

const production = 'https://www.arkpedia.net';
const review = 'https://cde91234-release-review-arkpedia.cloudflare-1ff.workers.dev';
const frameHeaders = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate' };
const csp = 'content-security-policy';
const inRoom = PREVIEW_CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
const htmlPage = () => new Response('<script src="/_next/static/testBuild/_buildManifest.js"></script>', {
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 's-maxage=60' },
});

test('the lobby can frame an explicitly marked public reader page on the site and its private review copy', async () => {
  assert.match(PREVIEW_CSP, /frame-ancestors 'none'/);
  for (const origin of [production, review, 'https://immutable-release-review-arkpedia.cloudflare-1ff.workers.dev']) {
    // Review strips the referrer. A deeper full navigation can originate on the reader itself.
    for (const source of [null, '/landship?scene=lobby', '/operators?wall=landship']) {
      const headers = source ? { ...frameHeaders, referer: origin + source } : frameHeaders;
      for (const path of ['/schedule', '/operators/M%C5%82ynar', '/events/Act%20or%20Die', '/story/read', '/gacha-simulator']) {
        const request = new Request(origin + path + '?view=calendar&wall=landship', { headers });
        const response = await protectPreviewRequest(request, {}, htmlPage);
        assert.equal(response.headers.get(csp), inRoom);
        assert.equal(response.headers.get('cache-control'), 'private, no-store');
      }
    }
  }
});

test('a marker alone cannot allow framing private pages, other hosts, non-documents or foreign navigations', async () => {
  const denied = async (address, headers = frameHeaders, run = htmlPage, method = 'GET') => {
    const response = await protectPreviewRequest(new Request(address, { method, headers }), {}, run);
    assert.equal(response.headers.get(csp), PREVIEW_CSP, address);
    if (address.includes('wall=landship')) assert.equal(response.headers.get('cache-control'), 'private, no-store');
  };
  for (const path of ['/landship', '/', '/account', '/account/profile', '/endfield/account', '/admin-preview',
    '/dashboard/campaigns', '/release-queue-preview', '/__release-review', '/dev', '/api/auth/get-session',
    '/api/cloud-account', '/api/community/stats', '/api/dashboard/release-review', '/_next/data/build/operators.json',
    '/operators/bad%2Fslug', '/operators/name/extra', '/events/bad%5Cslug', '/events/bad%252Fslug', '/events/%zz']) {
    await denied(production + path + '?wall=landship');
  }
  for (const origin of ['https://admin.arkpedia.net', 'https://example.org', 'https://abc-arkpedia.cloudflare-1ff.workers.dev', review + '.example.org']) {
    await denied(origin + '/operators?wall=landship');
  }
  const page = production + '/operators';
  await denied(page);
  await denied(page + '?wall=other');
  const marked = page + '?wall=landship';
  await denied(marked + '&wall=landship');
  await denied(marked, {});
  for (const fields of [
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-dest': 'document' },
    { 'sec-fetch-mode': 'cors' }, { referer: 'https://example.org/landship' }, { referer: production + '/account' },
  ]) await denied(marked, { ...frameHeaders, ...fields });
  await denied(marked, frameHeaders, htmlPage, 'POST');
  await denied(marked, frameHeaders, () => Response.json({}));
  await denied(marked, frameHeaders, () => new Response(null, { status: 404, headers: { 'content-type': 'text/html' } }));
});

test('the front cache keeps ordinary operator filters and never shares either response for the wall URL', async () => {
  const edge = createEdge();
  const kept = new Map();
  const bindings = {
    cache: { match: async key => kept.get(key.url)?.clone(), put: async (key, value) => kept.set(key.url, value) },
    site: { fetch: request => protectPreviewRequest(request, {}, htmlPage) },
    waitUntil() {},
  };
  const ordinary = production + '/operators?q=amiya';
  const wall = ordinary + '&wall=landship';
  for (const [address, headers, policy, state] of [
    [ordinary, {}, PREVIEW_CSP, 'MISS'],
    [wall, {}, PREVIEW_CSP, 'PASS'],
    [wall, frameHeaders, inRoom, 'PASS'],
    [wall, {}, PREVIEW_CSP, 'PASS'],
    [ordinary, {}, PREVIEW_CSP, 'HIT'],
  ]) {
    const response = await edge(new Request(address, { headers }), bindings);
    assert.equal(response.headers.get(csp), policy);
    assert.equal(response.headers.get('x-arkpedia-edge'), state);
  }
  assert.deepEqual([...kept.keys()], [production + '/operators']);
});
