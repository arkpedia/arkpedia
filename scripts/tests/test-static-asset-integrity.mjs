import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { recordStaticAssets, retainedDigests, verifiedDigest, verifyStaticUpload } from '../deploy/static-asset-integrity.mjs';
import { scheduleRule } from '../deploy/schedule-static-rule.mjs';

const commit = 'a'.repeat(40);
const script = '/_next/static/chunks/pages/schedule-ffe66fcc1060a904.js';
const style = '/_next/static/css/eae3469912eb1b03.css';
const bodies = { [script]: 'window.test=true', [style]: 'body{margin:0}' };

test('OpenNext checks the copied set and catches post-build changes before upload', t => {
  const root = mkdtempSync(join(tmpdir(), 'static-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (key, value) => {
    mkdirSync(dirname(join(root, key)), { recursive: true });
    writeFileSync(join(root, key), value);
  };
  const assets = '.open-next/assets';
  for (const dir of ['.next', assets]) {
    put(dir + '/BUILD_ID', 'fixture');
    const prefix = dir === assets ? assets + '/_next' : '.next';
    put(prefix + '/static/fixture/_buildManifest.js', 'manifest');
    put(prefix + '/static/media/font.12345678.woff2', 'font');
    for (const [key, body] of Object.entries(bodies)) put(prefix + key.slice('/_next'.length), body);
  }
  assert.equal(recordStaticAssets(commit, root), 2);
  assert.equal(existsSync(join(root, assets, 'static-checksums.json')), false);
  verifyStaticUpload(commit, root);
  assert.throws(() => verifyStaticUpload('b'.repeat(40), root), /changed after assembly/);
  put(assets + script, 'rewritten');
  assert.throws(() => verifyStaticUpload(commit, root), /does not match bytes/);
  put(assets + script, bodies[script]);
  put(assets + '/_next/static/chunks/123.eaafaeaa50ef4e33.js', 'alert()');
  assert.throws(() => verifyStaticUpload(commit, root), /changed after assembly/);
  assert.throws(() => recordStaticAssets(commit, root), /differ from the Next build/);
  put('public' + script, bodies[script]);
  assert.throws(() => recordStaticAssets(commit, root), /shadows/);
});

test('only canonical, full fingerprints can enter the retained SHA-256 ledger', () => {
  const digest = verifiedDigest(script, bodies[script]);
  assert.equal(digest, '1a94fb22861d54fc4fe32513435ff41c0a870817a27fbce790639f501c937a6f');
  const entry = [script, digest];
  assert.deepEqual(retainedDigests([entry], [entry]), [entry]);
  assert.throws(() => retainedDigests([entry, entry], []), /Duplicate/);
  assert.throws(() => retainedDigests([entry], [[script, 'd'.repeat(64)]]), /conflict/);
  assert.equal(verifiedDigest(script.replace('schedule', '%5Bslug%5D'), bodies[script]), digest);
  for (const invalid of ['schedule.js', 'schedule-ffe66fcc.js', 'pages//schedule-ffe66fcc1060a904.js',
    'pages/%2fschedule-ffe66fcc1060a904.js', 'pages/../schedule-ffe66fcc1060a904.js', 'pages/[slug]-ffe66fcc1060a904.js']) {
    assert.throws(() => verifiedDigest('/_next/static/chunks/' + invalid, bodies[script]), /Unrecognized/);
  }
});

const identity = { version: 1, commit, codeFingerprint: 'a'.repeat(64), dirty: false,
  contentSchema: 2, deploymentRole: 'production', contentChannel: 'live' };
const page = `<script id="__NEXT_DATA__">{"page":"/schedule","buildId":"fixture"}</script>
  <link rel="preload" href="${style}" as="style"><link href="${style}" rel="stylesheet">
  <link rel="preload" href="/_next/static/media/font.12345678.woff2" as="font"><script src="${script}"></script>
  <script src="/_next/static/fixture/_buildManifest.js"></script><script src="/_next/static/fixture/_ssgManifest.js"></script>`;
const tag = '"' + 'f'.repeat(32) + '"';
const request = (pilot = false, override = {}) => async (url, init) => {
  const { origin, pathname } = new URL(url);
  assert.equal(origin, 'https://www.arkpedia.net');
  assert.equal(init.redirect, 'error');
  if (pathname === '/build-info.json') return Response.json(identity);
  if (pathname === '/schedule') return new Response(page, { headers: { 'content-type': 'text/html' } });
  const conditional = init.headers?.['if-none-match'] === 'W/' + tag;
  const ttl = pilot && bodies[pathname] ? 3600 : 0;
  return new Response(init.method === 'HEAD' || conditional ? null : bodies[pathname], {
    status: conditional ? 304 : 200,
    headers: { 'cache-control': `public, max-age=${ttl}, must-revalidate`, etag: conditional ? tag : 'W/' + tag,
      'content-type': pathname === style ? 'text/css' : 'text/javascript', ...(conditional ? override : {}) },
  });
};

test('the live rule pairs each current path with its MIME and tag, excluding retained paths and manifests', async () => {
  const { plan, ledger } = await scheduleRule(commit, { request: request() });
  assert.equal(plan.value, 'public, max-age=3600, must-revalidate');
  assert.equal(plan.files.length, 2);
  assert.ok(plan.expression.length <= 4096);
  assert.doesNotMatch(plan.expression, /Manifest|woff|immutable|wildcard|matches/);
  for (const [path] of ledger) assert.equal(plan.expression.includes(path), Object.hasOwn(bodies, path));
  for (const { path, type } of plan.files) assert.ok(plan.expression.includes(JSON.stringify([path, type, tag].join('|'))));
  for (const guard of ['ssl', 'www.arkpedia.net', 'raw.http.request.uri.path eq http.request.uri.path',
    'in {"GET" "HEAD"}', 'code eq 200', 'code eq 304', 'if-none-match', 'authorization', 'range', 'set-cookie']) {
    assert.ok(plan.expression.includes(guard), guard);
  }
  await scheduleRule(commit, { request: request(true), planned: plan });
  await assert.rejects(scheduleRule(commit, { request: request(), planned: plan }));
  await assert.rejects(scheduleRule('b'.repeat(40), { request: request() }), /not serving/);
  for (const override of [{ etag: '"' + 'b'.repeat(32) + '"' }, { 'content-type': 'text/html' },
    { 'set-cookie': 'sample=1' }, { 'cache-control': 'private, no-store' }]) {
    await assert.rejects(scheduleRule(commit, { request: request(false, override) }));
  }
});
