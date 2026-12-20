#!/usr/bin/env node
// Read-only. Build one exact response-header rule from the serving Schedule page.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import html from 'next/dist/compiled/node-html-parser/index.js';
import { PILOT, readPilotIdentity } from './pilot-release-provider.mjs';
import { retainedDigests, verifiedDigest } from './static-asset-integrity.mjs';

const native = 'public, max-age=0, must-revalidate';
const pilot = 'public, max-age=3600, must-revalidate';
const mime = path => path.endsWith('.css') ? 'text/css' : 'text/javascript';

// Pin each path to its own MIME type and ETag. Compression can add W/ to the
// 34-byte quoted ETag, so accept exactly those two representations.
function expressionFor(files) {
  const etag = 'http.response.headers["etag"][0]';
  const tag = `substring(${etag},-34)`;
  const match = 'http.request.headers["if-none-match"][0]';
  const allowed = files.map(({ path, type, tag }) => JSON.stringify([path, type, tag].join('|')));
  // Keep the sole concat and substring for the path/type/tag tuple. Once the
  // response tag is pinned there, a strong validator must equal its last 34
  // bytes. A weak validator must add exactly W/ to the same quoted value.
  const conditions = [
    'ssl', 'cf.edge.server_port eq 443', 'http.host eq "www.arkpedia.net"',
    'http.request.method in {"GET" "HEAD"}', 'raw.http.request.uri.path eq http.request.uri.path',
    'not (http.request.uri.path contains "|")', 'not http.request.headers.truncated',
    ...['authorization', 'range', 'if-range'].map(k => `not has_key(http.request.headers,"${k}")`),
    ...['set-cookie', 'location', 'content-range'].map(k => `not has_key(http.response.headers,"${k}")`),
    ...['cache-control', 'content-type', 'etag'].map(k => `len(http.response.headers["${k}"]) eq 1`),
    `http.response.headers["cache-control"][0] eq "${native}"`,
    `(len(${etag}) eq 34 or (len(${etag}) eq 36 and starts_with(${etag},"W/")))`,
    '(http.response.code eq 200 or (http.response.code eq 304 and len(http.request.headers["if-none-match"]) eq 1'
      + ` and ((len(${match}) eq 34 and ends_with(${etag},${match}))`
      + ` or (len(${match}) eq 36 and starts_with(${match},"W/") and ends_with(${match},${etag})))))`,
    `concat(http.request.uri.path,"|",http.response.headers["content-type"][0],"|",${tag}) in {${allowed.join(' ')}}`,
  ];
  const expression = conditions.join(' and ');
  assert.ok(expression.length <= 4096, 'Schedule exceeds the single-rule limit');
  return expression;
}

export async function scheduleRule(commit, { request = fetch, planned } = {}) {
  const identity = await readPilotIdentity(request);
  assert.equal(identity.commit, commit, 'Expected release is not serving');
  assert.equal(identity.contentChannel, 'live');
  const get = (path, init = {}) => request(PILOT.origin + path, {
    redirect: 'error', signal: AbortSignal.timeout(30_000), ...init,
  });
  const page = await get('/schedule');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html\b/);
  const dom = html.parse(await page.text());
  const { page: route, buildId } = JSON.parse(dom.querySelector('script#__NEXT_DATA__').textContent);
  assert.equal(route, '/schedule');
  assert.match(buildId, /^[A-Za-z0-9_-]{1,64}$/);
  const referenced = dom.querySelectorAll('script[src],link[rel=stylesheet][href]')
    .map(el => el.getAttribute(el.tagName === 'SCRIPT' ? 'src' : 'href'))
    .filter(path => path.startsWith('/_next/static/'));
  const paths = new Set(referenced);
  assert.equal(paths.size, referenced.length, 'Duplicate Schedule asset');
  for (const key of ['_buildManifest.js', '_ssgManifest.js']) {
    const path = '/_next/static/' + buildId + '/' + key;
    assert.ok(paths.delete(path), 'Missing current manifest ' + path);
    const response = await get(path, { method: 'HEAD' });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type'), mime(path), path);
    assert.equal(response.headers.get('cache-control'), native, path);
  }
  assert.ok([...paths].some(p => p.startsWith('/_next/static/chunks/pages/schedule-'))
    && [...paths].some(p => p.endsWith('.css')), 'Missing Schedule script or CSS');

  const files = [];
  const policy = planned ? pilot : native;
  for (const path of paths) {
    assert.match(path, /^\/_next\/static\/(?:chunks\/(?:[\w-]+\/)*[\w.-]+\.js|css\/[a-f0-9]{16}\.css)$/);
    const type = mime(path);
    const probe = async (init, status) => {
      const response = await get(path, init);
      assert.equal(response.status, status, path);
      const h = response.headers;
      assert.equal(h.get('content-type'), type, path);
      assert.equal(h.get('cache-control'), policy, path);
      for (const key of ['set-cookie', 'location', 'content-range']) assert.ok(!h.has(key), key + ' on ' + path);
      const tag = h.get('etag')?.replace(/^W\//, '');
      assert.match(tag, /^"[a-f0-9]{32}"$/, path);
      return { response, tag };
    };
    const { response, tag } = await probe({}, 200);
    const digest = verifiedDigest(path, Buffer.from(await response.arrayBuffer()));
    assert.equal((await probe({ method: 'HEAD' }, 200)).tag, tag, path);
    assert.equal((await probe({ headers: { 'if-none-match': response.headers.get('etag') } }, 304)).tag, tag, path);
    files.push({ path, type, tag, digest });
  }
  assert.deepEqual(await readPilotIdentity(request), identity, 'Serving build changed during checks');
  const ledger = retainedDigests(files.map(({ path, digest }) => [path, digest]));
  const plan = { commit, buildId, files, expression: expressionFor(files), header: 'Cache-Control', value: pilot };
  if (planned) assert.deepEqual(plan, planned, 'Served assets differ from approved rule');
  return { plan, ledger };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, commit] = process.argv.slice(2);
  assert.ok(process.argv.length === 4 && ['plan', 'verify'].includes(action) && /^[a-f0-9]{40}$/.test(commit),
    'Use plan or verify followed by the full production commit');
  const directory = '.cache/schedule-static/' + commit + '/';
  const planned = action === 'verify' ? JSON.parse(readFileSync(directory + 'plan.json', 'utf8')) : undefined;
  assert.ok(action === 'plan' || planned?.commit === commit, 'Missing matching Schedule plan');
  const { plan, ledger } = await scheduleRule(commit, { planned });
  mkdirSync(directory, { recursive: true });
  if (!planned) {
    writeFileSync(directory + 'ledger.json', '[\n' + ledger.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n');
    writeFileSync(directory + 'plan.json', JSON.stringify(plan, null, 2) + '\n');
    writeFileSync(directory + 'expression.txt', plan.expression + '\n');
  }
  const result = { action, directory, buildId: plan.buildId, files: plan.files.length,
    checks: 'GET bytes, HEAD, conditional 304, both manifests', characters: plan.expression.length,
    setStatic: { [plan.header]: plan.value } };
  if (planned) writeFileSync(directory + 'verified.json', JSON.stringify({ ...result, checkedAt: new Date().toISOString() }, null, 2) + '\n');
  console.log(result);
}
