import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { getSharp } from 'next/dist/server/image-optimizer/transform';
import { getContentType } from 'next/dist/server/serve-static';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { modifyRouteRegex } from 'next/dist/lib/redirect-status';
import type { MediaDeliveryMaps } from '../../lib/assets/mediaDelivery.mjs';
import { pageCatalogue } from '../../lib/routes/catalogue.cjs';

/*
 * Asset folders are 307s to the asset commit of the last deploy. Vercel applies header
 * rules to a redirect response as well (next dev and next start send none on one), so
 * the broad image rule in next.config.js matched those redirects by extension and sent
 * them as immutable for a year: a returning browser never followed a later deploy's pin
 * and art published since then 404'd for it. The redirect may only be kept briefly;
 * the commit-pinned target and versioned static files keep their year.
 */
type Rule = { source: string; headers: { key: string; value: string }[]; has?: unknown; missing?: unknown };
type Redirect = { source: string; destination: string };
const require = createRequire(import.meta.url);
// Any phase but build or dev: the factory then skips the public asset index it writes.
const config = require('../../next.config.js')('phase-test') as {
  env: { ARKPEDIA_BUNDLED_MEDIA_DELIVERY: string };
  headers(): Promise<Rule[]>;
  redirects(): Promise<Redirect[]>;
};

/** The matcher Next's own router builds for a custom route (router-utils/filesystem.js). */
const matcher = (source: string, type: 'header' | 'redirect') => getPathMatch(source, {
  strict: true,
  removeUnnamedParams: true,
  regexModifier: regex => modifyRouteRegex(regex, type === 'redirect' ? ['/_next'] : undefined),
});

/** What a response carries: every matching rule applies in order, the last one winning. */
function cacheControl(rules: Rule[], pathname: string): string | undefined {
  let value: string | undefined;
  for (const rule of rules) {
    if (rule.has || rule.missing || matcher(rule.source, 'header')(pathname) === false) continue;
    for (const header of rule.headers) if (header.key.toLowerCase() === 'cache-control') value = header.value;
  }
  return value;
}

/** A concrete, already-encoded request path for a redirect source: a whole folder's :path*, a
 *  page-section folder's files-only :path(...), or one directory's :file / :file(...)
 *  (scripts/build/asset-redirect-source.cjs). */
function sample(source: string, extension: string): string {
  const file = `Wi%C5%A1%27adel%20-%20Base.${extension}`;
  return source.replace(':format', 'webp').replace(':width', '320')
    .replace(/:path(?:\*|\([^)]*\))/, `Some%20Folder/${file}`)
    .replace(/:file(?:\([^)]*\))?/, file);
}

const maxAge = (value = '') => Number(/max-age=(\d+)/.exec(value)?.[1] ?? NaN);

test('asset redirects are cacheable only briefly, whatever the image extension', async () => {
  const rules = await config.headers();
  const redirects = (await config.redirects()).filter(redirect => /^https:\/\//.test(redirect.destination));
  const maps: MediaDeliveryMaps = JSON.parse(config.env.ARKPEDIA_BUNDLED_MEDIA_DELIVERY);
  const pins = require('../../data/assets/revisions.json') as Record<string, string>;
  // The external index omits some originals and variants. Include file overrides
  // from the same pinned delivery maps Next used to generate the redirects.
  const groups = ['arkpedia-image-assets', 'arkpedia-skin-assets'].flatMap(repository =>
    Object.values(maps[repository]?.[pins[repository]]?.files ?? {}));
  // Every skin and image folder, plus the originals and responsive variants.
  assert.ok(redirects.length >= 40, `found ${redirects.length} asset redirects`);
  for (const redirect of redirects) {
    const match = matcher(redirect.source, 'redirect');
    const matches = (pathname: string) => match(pathname) !== false;
    let paths = ['png', 'webp', 'jpg', 'jpeg', 'svg', 'gif', 'avif'].map(ext => sample(redirect.source, ext));
    // A native media map can also redirect a specific set of file names.
    // Exercise those real paths when the generic filenames cannot match.
    if (redirect.source.includes('/:file(') && !paths.some(matches)) {
      const { files } = require('../../data/assets/external-asset-index.json') as { files: string[] };
      const folder = redirect.source.split('/:file(')[0].replace(/\\(.)/g, '$1');
      const group = folder.slice(1).replace(/^skin-(originals|variants)\b/, '$1');
      const prefix = group + '/';
      const names = new Set(files.filter(file => file.startsWith(prefix)).map(file => file.slice(prefix.length)));
      for (const filesByGroup of groups) for (const name of filesByGroup[group] ?? []) names.add(name);
      paths = [...names].map(name => folder + '/' + encodeURIComponent(name)).filter(matches);
      assert.ok(paths.length, redirect.source);
    }
    for (const pathname of paths) {
      assert.ok(matches(pathname), `${pathname} is not redirected`);
      const value = cacheControl(rules, pathname);
      assert.ok(value && !/immutable/.test(value) && maxAge(value) <= 3600, `${pathname}: ${value}`);
    }
  }
});

test('versioned artwork keeps its year and data indexes their short window', async () => {
  const rules = await config.headers();
  const redirects = await config.redirects();
  for (const pathname of ['/brand/logo.webp', '/social-card.png']) {
    assert.ok(redirects.every(redirect => matcher(redirect.source, 'redirect')(pathname) === false), pathname);
    assert.equal(cacheControl(rules, pathname), 'public, max-age=31536000, immutable', pathname);
  }
  assert.equal(cacheControl(rules, '/stages-index.json'), 'public, max-age=300, stale-while-revalidate=86400');
  assert.equal(cacheControl(rules, '/operators/Amiya'), undefined);
});

test('server-rendered pages that forbid storage also protect their navigation data', async () => {
  const rules = await config.headers();
  const pages = pageCatalogue.filter(({ file }) => {
    const source = readFileSync(file, 'utf8');
    return /\bgetServerSideProps\b/.test(source) && /setHeader\(['"]Cache-Control['"],\s*['"][^'"]*no-store/i.test(source);
  });
  assert.ok(pages.some(page => page.route === '/endfield/operator-build'));
  for (const { route } of pages) {
    const path = `/_next/data/_AbC-123${route}.json`;
    // The page owns Cache-Control for both the initial document and navigation.
    assert.equal(cacheControl(rules, route), undefined, route);
    assert.equal(cacheControl(rules, path), undefined, path);
  }
});

test('public navigation data and static JSON keep the short public cache window', async () => {
  const rules = await config.headers();
  for (const path of [
    '/_next/data/_AbC-123/schedule.json',
    '/_next/data/_AbC-123/game-modes.json',
    '/_next/data/_AbC-123/endfield/operators/Wi%C5%A1%27adel.json',
    '/_next/data/_AbC-123/endfield/operator-build-extra.json',
    '/other/dashboard/campaigns.json',
  ]) assert.equal(cacheControl(rules, path), 'public, max-age=300, stale-while-revalidate=86400', path);
  // Without the Next data prefix this is an asset redirect.
  assert.equal(cacheControl(rules, '/endfield/operator-build.json'), 'public, max-age=300');
});

const icons = ['favicon.ico', 'apple-touch-icon.png', 'apple-touch-icon-precomposed.png'];
const revalidate = 'public, max-age=0, must-revalidate';

test('fixed browser icons revalidate in Next, without redirecting to the art host', async () => {
  const rules = await config.headers();
  const redirects = await config.redirects();
  for (const name of icons) {
    assert.ok(redirects.every(rule => matcher(rule.source, 'redirect')('/' + name) === false), name);
    assert.equal(cacheControl(rules, '/' + name), revalidate, name);
    assert.equal(getContentType(name.split('.').at(-1)!), name.endsWith('.ico') ? 'image/x-icon' : 'image/png');
  }
  assert.equal(cacheControl(rules, '/other/favicon.ico'), undefined);
  assert.equal(cacheControl(rules, '/other/apple-touch-icon.png'), 'public, max-age=31536000, immutable');
});

test('Cloudflare serves native, decodable icons and leaves unrelated misses alone', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'browser-icons-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const name of [...icons, '_headers', '_redirects']) {
    if (existsSync('public/' + name)) copyFileSync('public/' + name, join(directory, name));
  }
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: '2026-10-19', assets: { directory, binding: 'ASSETS' },
    script: 'export default { fetch() { return new Response(null, { status: 404 }); } }',
  }));
  const sharp = getSharp(1, false);
  async function decode(bytes: Buffer, size: number) {
    const image = sharp(bytes);
    assert.equal((await image.metadata()).format, 'png');
    const { info } = await image.raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [size, size, 4]);
  }
  try {
    for (const name of icons) {
      const url = 'http://localhost/' + name;
      const response = await mf.dispatchFetch(url, { redirect: 'manual' });
      assert.equal(response.status, 200, name);
      assert.equal(response.headers.get('cache-control'), revalidate);
      assert.equal(response.headers.get('content-type'), name.endsWith('.ico') ? 'image/vnd.microsoft.icon' : 'image/png');
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(bytes, readFileSync('public/' + name));
      if (name.endsWith('.ico')) {
        assert.deepEqual([...bytes.subarray(0, 6)], [0, 0, 1, 0, 3, 0]);
        for (const [i, size] of [16, 32, 48].entries()) {
          const entry = 6 + 16 * i;
          assert.deepEqual([...bytes.subarray(entry, entry + 2)], [size, size]);
          const start = bytes.readUInt32LE(entry + 12);
          await decode(bytes.subarray(start, start + bytes.readUInt32LE(entry + 8)), size);
        }
      } else {
        assert.deepEqual(bytes, readFileSync('public/apple-touch-icon.png'));
        await decode(bytes, 180);
      }
      const head = await mf.dispatchFetch(url, { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get('content-type'), response.headers.get('content-type'));
      assert.equal((await head.arrayBuffer()).byteLength, 0);
      const etag = response.headers.get('etag');
      assert.ok(etag);
      assert.equal((await mf.dispatchFetch(url, { headers: { 'if-none-match': etag } })).status, 304);
      const post = await mf.dispatchFetch(url, { method: 'POST' });
      assert.equal(post.status, 405);
      assert.equal(post.headers.get('cache-control'), null);
    }
    assert.equal((await mf.dispatchFetch('http://localhost/other-icon.png')).status, 404);
  } finally { await mf.dispose(); }
});

// The content release job reads /build-info.json to learn which code production runs
// (scripts/content/deploy-gate.mjs); a cached copy would answer for an older deploy.
test('build-info is never cached', async () => {
  const rules = await config.headers();
  assert.equal(cacheControl(rules, '/build-info.json'), 'no-store');
  assert.equal(cacheControl(rules, '/build-info.json.bak'), undefined);
});
