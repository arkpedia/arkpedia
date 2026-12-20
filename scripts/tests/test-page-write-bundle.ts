import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { computeCacheKey } from '@opennextjs/cloudflare/overrides/internal';
import { activeRender, renderPage } from '../../lib/cloudflare/pageWrite';
import config from '../../open-next.config';

test('the separately bundled OpenNext edge adapter isolates overlapping renders of the same page', async t => {
  // Match OpenNext's edge config target. A Node bundle implicitly resolves
  // builtins and would overlook an undeclared external in the Worker build.
  const bundle = await build({
    entryPoints: ['open-next.config.ts'], bundle: true, write: false, format: 'esm',
    platform: 'browser', target: 'es2020', conditions: ['worker', 'browser'],
    external: config.edgeExternals, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const edge = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const adapter = await edge.default.middleware.override.incrementalCache();
  const symbol = Symbol.for('__cloudflare-context__');
  const previous = Object.getOwnPropertyDescriptor(globalThis, symbol);
  const oldBuild = process.env.OPEN_NEXT_BUILD_ID;
  const buildId = 'bundle-test';
  process.env.OPEN_NEXT_BUILD_ID = buildId;
  const put = t.mock.fn();
  Object.defineProperty(globalThis, symbol, { configurable: true, value: { env: { NEXT_INC_CACHE_R2_BUCKET: { put } } } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, symbol, previous);
    else Reflect.deleteProperty(globalThis, symbol);
    if (oldBuild === undefined) delete process.env.OPEN_NEXT_BUILD_ID;
    else process.env.OPEN_NEXT_BUILD_ID = oldBuild;
  });
  const key = '/operators';
  const objectKey = computeCacheKey(key, { buildId, prefix: undefined });
  const markers = ['first', 'second'];
  const candidates = await Promise.all(markers.map(html => renderPage(objectKey, async () => {
    await Promise.resolve();
    await adapter.set(key, { type: 'page', html, json: { pageProps: {} } }, 'cache');
  })));
  assert.deepEqual(candidates.map(candidate => (candidate.value as { html: string }).html), markers);
  assert.equal(put.mock.callCount(), 0, 'a render must wait for an explicit commit');
  assert.equal(activeRender(), undefined);
});
