import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { checkedWorkersBuild, deployWorkersBuild, githubReader, stageWorkersBuild, workersBuildSource } from '../deploy/workers-build-release.mjs';
import { appReviewConfig, uploadAppReview } from '../deploy/app-review-upload.mjs';
import { REVIEW_COOKIE, reviewKey, signReview, verifyReview } from '../deploy/app-review-session.mjs';

const source = 'a'.repeat(40);
const prefix = 'repos/arkpedia/arkpedia';
const runs = `${prefix}/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${source}&per_page=1`;
const environment = { CI: 'true', WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: source,
  WORKERS_CI_BUILD_UUID: '11111111-2222-3333-4444-555555555555', ARKPEDIA_DEPLOYMENT_OWNER: 'cloudflare-builds' };
function fixture() {
  const data = {
    [prefix]: { id: 1455377998, full_name: 'arkpedia/arkpedia', default_branch: 'main' },
    [runs]: { workflow_runs: [{ id: 123, head_sha: source }] },
    [`${prefix}/actions/workflows/check.yml`]: { id: 7, path: '.github/workflows/check.yml', name: 'Check', state: 'active' },
    [`${prefix}/actions/runs/123`]: { id: 123, workflow_id: 7, path: '.github/workflows/check.yml',
      repository: { full_name: 'arkpedia/arkpedia' }, head_repository: { full_name: 'arkpedia/arkpedia' },
      event: 'push', head_branch: 'main', head_sha: source, status: 'completed', conclusion: 'success' },
    [`${prefix}/actions/runs/123/jobs?per_page=100`]: { total_count: 1, jobs: [
      { id: 10, name: 'check', status: 'completed', conclusion: 'success', steps: [
        { name: 'Validate browser execution evidence', conclusion: 'success' },
      ] },
    ] },
    [`${prefix}/branches/main`]: { commit: { sha: source } },
  };
  const github = async path => { assert.ok(Object.hasOwn(data, path), path); return data[path]; };
  const calls = [];
  let current = 'previous';
  const provider = {
    observe: () => ({ id: current }),
    activeVersionId: () => current,
    health: async () => { calls.push('health'); },
    deploy: () => { calls.push('deploy'); current = 'new'; return { id: current }; },
    recover: async () => { calls.push('recover'); current = 'previous'; return { action: 'rolled-back' }; },
  };
  const build = { version: 1, commit: source, codeFingerprint: 'b'.repeat(64), contentSchema: 2,
    contentChannel: 'live', deploymentRole: 'production', dirty: false };
  return { data, github, calls, provider, build };
}

test('only the exact main Workers Build with explicitly enabled ownership may publish', () => {
  assert.equal(workersBuildSource(environment, source), source);
  for (const patch of [{ WORKERS_CI: '' }, { CI: '' }, { WORKERS_CI_BRANCH: 'feature' },
    { WORKERS_CI_COMMIT_SHA: 'b'.repeat(40) }, { WORKERS_CI_BUILD_UUID: '' },
    { ARKPEDIA_DEPLOYMENT_OWNER: 'github-actions' }, { ARKPEDIA_DEPLOYMENT_OWNER: '' }]) {
    assert.throws(() => workersBuildSource({ ...environment, ...patch }, source), /Workers build release refused/);
  }
});

test('release requires the replacement repository and a fully checked current main commit', async () => {
  const f = fixture();
  assert.equal((await checkedWorkersBuild(source, f.github)).checkRun, 123);
  assert.equal((await deployWorkersBuild({ source, ...f })).action, 'published');
  assert.deepEqual(f.calls, ['health', 'deploy', 'health']);
});

test('a checked main build uploads a private review and an inactive version without deploying', async () => {
  const f = fixture();
  const reviewOrigin = 'https://immutable-arkpedia.cloudflare-1ff.workers.dev';
  f.provider.stage = owner => {
    assert.deepEqual(owner, { source, checkRun: 123, previousVersion: 'previous', reviewOrigin, fingerprint: f.build.codeFingerprint });
    f.calls.push('stage');
    return { id: 'new' };
  };
  const review = async sha => { assert.equal(sha, source); f.calls.push('review'); return reviewOrigin; };
  const staged = await stageWorkersBuild({ source, ...f, review });
  assert.deepEqual([staged.action, staged.version, f.provider.activeVersionId()], ['staged', 'new', 'previous']);
  assert.deepEqual(f.calls, ['health', 'review', 'stage']);
});

test('review isolates resources and refuses a public or mutable deployment URL', async () => {
  const environment = { ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN: 'test-credential' };
  const config = appReviewConfig();
  assert.equal(config.name, 'release-review-arkpedia');
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, true);
  assert.equal(config.assets.run_worker_first, true);
  assert.equal(config.previews.d1_databases, undefined);
  assert.equal(config.previews.services, undefined);
  assert.equal(config.previews.vars.ARKPEDIA_ACCOUNTS_ENABLED, undefined);
  assert.equal(config.previews.r2_buckets[0].bucket_name, 'arkpedia-preview-cache');
  const origin = 'https://immutable-release-review-arkpedia.cloudflare-1ff.workers.dev';
  const run = (_command, _args, { env }) => {
    writeFileSync(env.WRANGLER_OUTPUT_FILE_PATH, JSON.stringify({
      type: 'preview', version: 1, worker_name: 'release-review-arkpedia', preview_name: 'release-' + source.slice(0, 12),
      preview_urls: ['https://mutable-release-review-arkpedia.cloudflare-1ff.workers.dev'],
      deployment_id: '11111111-2222-3333-4444-555555555555', deployment_urls: [origin],
    }) + '\n');
    return '🌀 Building list of assets…\n';
  };
  const options = { environment, run };
  await assert.rejects(uploadAppReview(source, { ...options, request: async () => new Response('public', { status: 200 }) }), /did not block anonymous/);
  const key = reviewKey(environment.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN, source);
  const request = async (url, init) => {
    assert.equal(url, origin + '/build-info.json');
    assert.equal(init.redirect, 'manual');
    if (!init.headers) return new Response(null, { status: 403 });
    assert.equal(await verifyReview(init.headers.cookie.slice(REVIEW_COOKIE.length + 1), key, origin, 'session'), '/');
    return Response.json({ commit: source, dirty: false });
  };
  assert.equal(await uploadAppReview(source, { ...options, request }), origin);
  await assert.rejects(uploadAppReview(source, { ...options, request: async () => new Response(null, { status: 403 }) }), /could not serve the checked build assets/);
  const ticket = await signReview(key, origin, 'ticket', '/schedule', 60);
  assert.equal(await verifyReview(ticket, key, origin, 'ticket'), '/schedule');
  assert.equal(await verifyReview(ticket, key, 'https://somewhere-else.invalid', 'ticket'), null);
  assert.equal(await verifyReview(ticket, key, origin, 'session'), null);
  assert.equal(await verifyReview(ticket, reviewKey(environment.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN, 'other'), origin, 'ticket'), null);
});

test('private review serves static assets only after authenticating and keeps dynamic routes working', async () => {
  const { outputFiles } = await build({
    entryPoints: ['scripts/deploy/app-review-worker.mjs'],
    bundle: true, platform: 'node', format: 'esm', write: false,
    plugins: [{ name: 'isolated-next-server-fixture', setup(builder) {
      builder.onResolve({ filter: /^\.\/preview-worker\.mjs$/ }, () => ({ path: 'next-server', namespace: 'review-fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'review-fixture' }, () => ({ contents: `
        export class DOQueueHandler {}
        export class PreviewSelf {}
        export default { fetch: request => new Response('Next page: ' + new URL(request.url).pathname) };` }));
    } }],
  });
  const origin = 'http://localhost';
  const key = reviewKey('fixture-token', source);
  const assetPath = '/_next/static/chunks/fixture.js';
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: '2026-10-19', compatibilityFlags: ['nodejs_compat'], script: outputFiles[0].text,
    bindings: { ARKPEDIA_APP_REVIEW_KEY: key },
    serviceBindings: { ASSETS: async request => new URL(request.url).pathname === assetPath
      ? new Response('/* browser script */', { headers: { 'content-type': 'application/javascript' } })
      : new Response(null, { status: 404 }) },
  }));
  try {
    assert.equal((await mf.dispatchFetch(origin + assetPath)).status, 403);
    const cookie = REVIEW_COOKIE + '=' + await signReview(key, origin, 'session', '/', 60);
    const options = { headers: { cookie } };
    const asset = await mf.dispatchFetch(origin + assetPath, options);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('content-type'), 'application/javascript');
    assert.equal(asset.headers.get('cache-control'), 'private, no-store');
    assert.equal(await asset.text(), '/* browser script */');
    const page = await mf.dispatchFetch(origin + '/skin-planner', options);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), 'Next page: /skin-planner');
  } finally { await mf.dispose(); }
});

for (const [name, mutate] of [
  ['the old repository', d => { d[prefix].id = 1343972021; }],
  ['the temporary name', d => { d[prefix].full_name = 'arkpedia/arkpedia-clean'; }],
  ['no Check', d => { d[runs].workflow_runs = []; }],
  ['a failed Check', d => { d[`${prefix}/actions/runs/123`].conclusion = 'failure'; }],
  ['a still-running Check', d => { d[`${prefix}/actions/runs/123`].status = 'in_progress'; }],
  ['a newer main commit', d => { d[`${prefix}/branches/main`].commit.sha = 'c'.repeat(40); }],
  ['a draft-only check', d => { d[`${prefix}/actions/runs/123/jobs?per_page=100`].jobs[0].steps = []; }],
]) test(`Workers Builds refuses ${name} before provider access`, async () => {
  const f = fixture(); mutate(f.data);
  await assert.rejects(() => deployWorkersBuild({ source, ...f }), /release refused/);
  assert.deepEqual(f.calls, []);
});

test('main moving during preflight prevents deployment', async () => {
  const f = fixture();
  f.provider.health = async () => { f.data[`${prefix}/branches/main`].commit.sha = 'c'.repeat(40); };
  await assert.rejects(() => deployWorkersBuild({ source, ...f }), /main moved/);
  assert.deepEqual(f.calls, []);
});

test('an unhealthy deployed version uses the existing ownership-aware recovery', async () => {
  const f = fixture(); let checks = 0;
  f.provider.health = async () => { if (++checks === 2) throw new Error('unhealthy'); };
  await assert.rejects(() => deployWorkersBuild({ source, ...f }), e => e.recovery?.action === 'rolled-back');
  assert.deepEqual(f.calls, ['deploy', 'recover']);
});

test('GitHub requests never forward credentials through redirects or arbitrary paths', async () => {
  const request = async (url, options) => {
    assert.equal(url, `https://api.github.com/${prefix}`);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.authorization, 'Bearer private-test-value');
    return Response.json({ id: 1455377998 });
  };
  const github = githubReader({ request, token: 'private-test-value' });
  assert.equal((await github(prefix)).id, 1455377998);
  await assert.rejects(() => github('https://elsewhere.example'), /unexpected GitHub resource/);
  const denied = githubReader({ request: async () => new Response('private content', { status: 403 }), token: '' });
  await assert.rejects(() => denied(prefix), e => e.message.includes('HTTP 403') && !e.message.includes('private content'));
});
