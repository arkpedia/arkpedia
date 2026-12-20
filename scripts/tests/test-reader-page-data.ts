import assert from 'node:assert/strict';
import test from 'node:test';
import { growthRoom, mediaOverhead, pageBytes, readerPages, readerSize } from '../audits/reader-page-data';
import { pathToTarget } from './browser-graph';

const revision = 'a'.repeat(40);
const image = 'arkpedia-image-assets';
const voice = 'arkpedia-voice-english';
const base = { release: 'b'.repeat(64), baseUrl: 'https://example.org/release', assets: { [image]: revision } };
const map = { version: 1 as const, baseRevision: revision, overrides: {} };

test('page growth counts escaped UTF-8 separately and respects both exact boundaries', () => {
  const fixture = { value: '雪&<>\u2028\u2029' };
  const raw = JSON.stringify(fixture);
  assert.deepEqual(pageBytes(fixture), { next: Buffer.byteLength(raw), inline: Buffer.byteLength(raw) + 21 });
  assert.equal(growthRoom({ inline: 131_071, next: 128_000 }), 0);
  assert.equal(growthRoom({ inline: 131_072, next: 127_999 }), -1);
  assert.equal(growthRoom({ inline: 130_900, next: 128_002 }), -2);
  assert.equal(growthRoom({ inline: 130_071, next: 120_000 }), 1_000);
});

test('a changed image receipt contributes only the unmatched map, including escaped file names', () => {
  const images = { [revision]: { ...map, version: 2 as const, files: { [revision]: { 'material-icons': ['A & B.webp'] } } } };
  const release = { ...base, media: { [image]: images, [voice]: { [revision]: map } } };
  const prior = JSON.stringify(release);
  const sizes = mediaOverhead(release);
  const delta = (value: object) => ({
    inline: pageBytes(value).inline - pageBytes(base).inline, next: pageBytes(value).next - pageBytes(base).next,
  });
  assert.deepEqual(sizes.image, delta({ ...base, media: { [image]: images } }));
  assert.deepEqual(sizes.all, delta(release));
  assert.ok(sizes.image.next < sizes.image.inline && sizes.image.inline < sizes.all.inline);
  assert.equal(JSON.stringify(release), prior);
});

test('the report measures all four catalogue encoders and none reach the browser', () => {
  assert.equal(new Set(readerPages).size, readerPages.length);
  // Even an unused server byte check can bring webpack's Buffer polyfill
  // into a shared reader module, outweighing the saved transfer.
  for (const [route, encoder] of [
    ['/techniques', 'lib/techniques/packTechniquePage.ts'],
    ['/base', 'lib/base/basePageRows.server.ts'],
    ['/skin-planner', 'lib/skins/skinPlannerRows.server.ts'],
    ['/skins', 'lib/skins/skinGalleryRows.server.ts'],
  ] as const) {
    assert.ok(readerPages.includes(route));
    const page = `pages${route}.tsx`;
    assert.ok(pathToTarget(page, [encoder], { clientOnly: false }), encoder);
    assert.equal(pathToTarget(page, [encoder]), null, route);
  }
});

test('reader estimates include dynamic queries, actual campaign growth and the Endfield SSR envelope', () => {
  const large = { campaigns: [{ alt: '長'.repeat(1500) }] };
  const props = { __contentTables: { 'sponsor-campaigns': large }, entries: ['<'] };
  const common = { buildId: 'x'.repeat(21), isFallback: false, isExperimentalCompile: false, scriptLoader: [] };
  const pageProps = { ...props, __contentRelease: base };
  assert.deepEqual(readerSize('/events/Story & more', props, base, false), pageBytes({
    ...common, page: '/events/[slug]', query: { slug: 'Story & more' }, props: { pageProps, __N_SSG: true }, gsp: true,
  }));
  assert.deepEqual(readerSize('/endfield/operator-build', props, base, true), pageBytes({
    ...common, page: '/endfield/operator-build', query: {}, dynamicIds: [12345], props: { pageProps, __N_SSP: true }, gssp: true,
  }));
  const small = { ...props, __contentTables: { 'sponsor-campaigns': { campaigns: [] } } };
  const typical = readerSize('/story', small, base, false);
  const grown = readerSize('/story', props, base, false);
  assert.equal(grown.inline - typical.inline, pageBytes(large).inline - 3020);
});
