import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { checkServedStages, verifyServedStages, publicationExamples } from '../audits/check-served-stages.mjs';
import { POINTER_CACHE_MS, SERVER_REFRESH_MS } from '../content/refresh-pages.mjs';
import { RELEASE_CHECK_SECONDS, RELEASE_RETRY_SECONDS } from '../../workers/edge/edge.mjs';
const bytes = Buffer.from(JSON.stringify([{ slug: '17-2' }]));
const release = 'a'.repeat(64);
const manifest = { release, files: { 'stages-index.json': { path: 'public/stages-index.json', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } } };
const page = value => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { __contentRelease: value } } })}</script>`;
const context = { release, baseUrl: `https://raw.githubusercontent.com/arkpedia/arkpedia-data/${'b'.repeat(40)}/release` };
const fake = (context, index = bytes) => async url => new Response(url.endsWith('/stages/browse') ? page(context) : index);

test('served stages match the prepared release and its exact index bytes', async () => {
  const result = await checkServedStages({ origin: 'https://dev.example', manifest, fetch: fake(context) });
  assert.equal(result.stages, 1);
  const r2 = { ...context, baseUrl: context.baseUrl.replace('raw.githubusercontent.com', 'assets.arkpedia.net') };
  assert.equal((await checkServedStages({ origin: 'https://dev.example', manifest, fetch: fake(r2) })).stages, 1);
});
test('stale page, bundled fallback, corrupt index, missing file and HTTP errors fail explicitly', async () => {
  for (const value of [undefined, { ...context, release: 'old' }]) await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest, fetch: fake(value) }), /stale stage page/);
  await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest, fetch: fake(context, Buffer.from('[]')) }), /differs/);
  await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest: { ...manifest, files: {} }, fetch: fake(context) }), /no stages-index/);
  await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest, fetch: async () => new Response('', { status: 503 }) }), /HTTP 503/);
});
test('bounded cache retries recover but exhausted publication checks remain failures', async () => {
  let calls = 0;
  const fetch = async url => { if (++calls === 1) return new Response(page({ ...context, release: 'old' })); return fake(context)(url); };
  assert.equal((await verifyServedStages({ manifest, deployments: [{ url: 'https://dev.example' }], fetch, sleep: async () => {}, log: () => {} })).length, 1);
  await assert.rejects(verifyServedStages({ manifest, deployments: [{ url: 'https://dev.example' }], fetch: fake(undefined), attempts: 2, sleep: async () => {}, log: () => {} }), /stale stage page/);
  await assert.rejects(verifyServedStages({ manifest, deployments: [] }), /No live deployment/);
});
test('publication examples skip excluded modes and check newest real content pages and dates', async () => {
  const contents = [{ id: 'episode17', kind: 'story', release_date: '2026-10-14' },
    { id: 'excluded-mode', kind: 'event', release_date: '2026-09-23' },
    { id: 'people', kind: 'event', release_date: '2026-09-16' }];
  const prepared = { ...manifest, pages: { '/stages/content/episode17': {}, '/stages/content/people': {} } };
  const examples = publicationExamples(contents, prepared);
  assert.deepEqual(examples.map(row => row.id), ['episode17', 'people']);
  const fetch = async url => {
    const content = examples.find(row => url.endsWith(`/stages/content/${row.id}`));
    return content ? new Response(page(context).replace('"__contentRelease":', `"release":"${content.release_date}","__contentRelease":`)) : fake(context)(url);
  };
  await checkServedStages({ origin: 'https://dev.example', manifest, examples, fetch });
  await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest, examples, fetch: async url => url.includes('/stages/content/') ? new Response('', { status: 404 }) : fake(context)(url) }), /HTTP 404/);
  await assert.rejects(checkServedStages({ origin: 'https://dev.example', manifest, examples, fetch: async url => url.includes('/stages/content/') ? new Response(page(context)) : fake(context)(url) }), /stale stage content\/date/);
});

// A published pointer does not invalidate the public page caches. Their 300 s ISR
// interval can outlast the old two-minute verification window.
test('public pages warm together and a full ISR cache interval can pass before adoption', async () => {
  let elapsed = 0;
  const asked = [];
  const examples = [{ id: 'episode17', release_date: '2026-10-14' }];
  const fetch = async url => {
    asked.push({ url, elapsed });
    if (url.endsWith('/stages-index.json')) return new Response(bytes);
    const body = { __contentRelease: elapsed < 300000 ? { ...context, release: 'old' } : context };
    if (url.includes('/stages/content/')) body.release = examples[0].release_date;
    return new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: body } })}</script>`);
  };
  const results = await verifyServedStages({ manifest, examples, deployments: [{ url: 'https://dev.example' }], fetch,
    sleep: async ms => { elapsed += ms; }, log: () => {} });
  assert.equal(results.length, 1);
  assert.equal(elapsed, 300000);
  assert.ok(asked.some(call => call.url.endsWith('/stages/content/episode17') && call.elapsed === 0), 'detail regeneration starts while browse is still stale');
});

/** Runs the check against a page that stays on the old release: its failure, and how long it asked. */
async function neverAdopted() {
  let waited = 0;
  const fetch = async () => new Response(page({ ...context, release: 'old' }), { headers: { 'x-arkpedia-edge': 'HIT', age: '469', 'cf-ray': 'abc-ORD' } });
  const error = await verifyServedStages({ manifest, deployments: [{ url: 'https://site.example' }], fetch, sleep: async ms => { waited += ms; }, log: () => {} }).catch(e => e);
  return { error, waited };
}

test('a stale answer names the cache it came from', async () => {
  assert.match((await neverAdopted()).error.message, /served old \(x-arkpedia-edge HIT, age 469, cf-ray abc-ORD\)/);
});

/* Production's pages are regenerated by the Worker's cron. On 2026-12-15 it finished 10.6 minutes
   after the pointer moved, and this stopped asking at 12.2. */
test("the check outlasts the cron and the content pages' own interval, and its step outlasts the check", async () => {
  const { waited } = await neverAdopted();
  const crons = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')).triggers.crons;
  assert.ok(crons.includes('*/5 * * * *'), 'the tick this counts on');
  const tick = 5 * 60_000, render = 60_000;
  const interval = Number(/DEFAULT_CONTENT_REVALIDATE = (\d+)/.exec(fs.readFileSync('lib/content/revalidation.ts', 'utf8'))[1]) * 1000;
  const startsAfter = POINTER_CACHE_MS + SERVER_REFRESH_MS;
  const regenerated = Math.max(POINTER_CACHE_MS + tick + tick, startsAfter + interval) + render;
  const adopted = regenerated + (RELEASE_CHECK_SECONDS + 2 * RELEASE_RETRY_SECONDS) * 1000;
  assert.ok(startsAfter + waited >= adopted, `asks until ${(startsAfter + waited) / 60_000} min after the pointer moved; a page may take ${adopted / 60_000}`);
  const step = fs.readFileSync('.github/workflows/prepare-content.yml', 'utf8').split('- name: Verify served stage catalogue')[1];
  assert.ok(Number(/timeout-minutes: (\d+)/.exec(step)[1]) * 60_000 >= waited + 3 * 60_000);
});
