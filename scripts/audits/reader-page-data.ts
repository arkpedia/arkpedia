/** Offline, advisory page growth report. Only imported by the payload budget CLI. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { htmlEscapeJsonString } from 'next/dist/shared/lib/htmlescape';
import { assetUrl } from '../../lib/assets/assetUrl';
import { validateMediaDelivery, type MediaDeliveryMaps } from '../../lib/assets/mediaDelivery.mjs';
import { pageReleaseContext } from '../../lib/assets/pageReleaseContext';
import type { ContentRelease } from '../../lib/content/types';
import { pageCatalogue } from '../../lib/routes/catalogue.cjs';

export const readerPages = [
  '/music/discover', '/endfield/music/discover', '/account', '/friends/profile', '/reward-tracker', '/gacha-simulator',
  '/story', '/game-modes/stronghold-protocol', '/techniques', '/base', '/skin-planner', '/skins',
  '/events/[Celebration] Critical Phase Transition', '/events/[Side Story – Carnival] Till the Lands Become an Orange',
  '/polls/chart-maker', '/polls/tier-list', '/endfield/chart-maker', '/endfield/tier-list', '/endfield/operator-build',
] as const;

// 2026-12-20, published data 05ca74f59. D1 can add public campaigns to the
// bundled table. Reserve at least the observed five-campaign footprint.
// A fresh content build precedes its media receipt. The two fallback sizes
// include the JSON property name and separators, measured in the same response.
const SPONSOR_FLOOR = 3_020;
const IMAGE_MAP = 11_279;
const ALL_MAPS = 67_027;

interface Bytes { inline: number; next: number }
export function pageBytes(value: object): Bytes {
  const json = JSON.stringify(value);
  return { inline: Buffer.byteLength(htmlEscapeJsonString(json)), next: Buffer.byteLength(json) };
}

// Next warns strictly above 128,000 bytes before escaping. The inline target
// is strictly below 128 KiB. Report signed growth room against the tighter one.
export const growthRoom = ({ inline, next }: Bytes) => Math.min(131_071 - inline, 128_000 - next);
const plus = (a: Bytes, b: Bytes): Bytes => ({ inline: a.inline + b.inline, next: a.next + b.next });

export function mediaOverhead(release: ContentRelease) {
  const media = release.media;
  if (!media) return { image: { inline: IMAGE_MAP, next: IMAGE_MAP }, all: { inline: ALL_MAPS, next: ALL_MAPS } };
  const aligned = pageBytes(pageReleaseContext(release, media));
  const delta = (bundle: MediaDeliveryMaps) => {
    const size = pageBytes(pageReleaseContext(release, bundle));
    return { inline: size.inline - aligned.inline, next: size.next - aligned.next };
  };
  const { 'arkpedia-image-assets': _image, ...other } = media;
  return { image: delta(other), all: delta({}) };
}

function pageRequest(route: string) {
  if (!route.startsWith('/events/')) return { template: route, query: {} };
  return { template: '/events/[slug]', query: { slug: route.slice('/events/'.length) } };
}

type Props = Record<string, unknown> & { __contentTables?: { 'sponsor-campaigns'?: object } };

export function readerSize(route: string, props: Props, release: ContentRelease, serverRendered: boolean) {
  const { template, query } = pageRequest(route);
  // Model the public ISR/SSR envelope, including the build ID and Endfield
  // dynamic chunk identifier widths. Navigation JSON has a smaller envelope.
  const envelope = {
    props: { pageProps: { ...props, __contentRelease: props.__contentRelease ?? pageReleaseContext(release, release.media) },
      ...(serverRendered ? { __N_SSP: true } : { __N_SSG: true }) },
    page: template, query, buildId: '0'.repeat(21), isFallback: false, isExperimentalCompile: false,
    ...(route.startsWith('/endfield/') && { dynamicIds: [10000] }),
    ...(serverRendered ? { gssp: true } : { gsp: true }), scriptLoader: [],
  };
  const sponsor = props.__contentTables?.['sponsor-campaigns'];
  const current = sponsor ? pageBytes(sponsor) : { inline: 0, next: 0 };
  return plus(pageBytes(envelope), {
    inline: Math.max(0, SPONSOR_FLOOR - current.inline), next: Math.max(0, SPONSOR_FLOOR - current.next),
  });
}

function readReceipt(path: string) {
  const ready = JSON.parse(readFileSync(path, 'utf8'));
  if (ready?.version !== 1 || ready.repository !== 'arkpedia-data' || !/^[a-f0-9]{40}$/.test(ready.revision)) {
    throw Error('Expected a public arkpedia-data readiness receipt');
  }
  return { revision: ready.revision as string, media: validateMediaDelivery(ready.media) };
}

function modelRelease(ready?: ReturnType<typeof readReceipt>): ContentRelease {
  return {
    release: '0'.repeat(64), baseUrl: assetUrl('arkpedia-data', ready?.revision ?? '0'.repeat(40), 'release'),
    assets: JSON.parse(readFileSync('data/assets/revisions.json', 'utf8')),
    ...(ready && { media: ready.media }),
  };
}

type Reader = (context: object) => Promise<{ props?: Props | Promise<Props> }>;
const requirePage = createRequire(import.meta.url);

async function loadPage(route: string) {
  const { template, query } = pageRequest(route);
  const file = pageCatalogue.find(page => page.route === template)?.file;
  if (!file) throw Error('Missing route');
  const page = requirePage(resolve(file)) as { getStaticProps?: Reader; getServerSideProps?: Reader };
  const data = page.getStaticProps ? await page.getStaticProps({ params: query, revalidateReason: 'build' })
    : await page.getServerSideProps?.({ query, resolvedUrl: route, req: { headers: {} }, res: { setHeader() {} } });
  if (!data?.props) throw Error('No page props returned');
  return { props: await data.props, serverRendered: !page.getStaticProps };
}

function format(size: Bytes) {
  return `${size.inline}/${size.next} (${growthRoom(size)})`;
}

export async function reportReaderPages(receiptPath?: string) {
  const warn = (message: string) => console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}[reader-pages] ${message}`);
  let receipt;
  if (receiptPath) {
    try { receipt = readReceipt(receiptPath); }
    catch { warn('Unreadable or invalid ARKPEDIA_READER_RECEIPT. Using the sample media sizes.'); }
  }
  const release = modelRelease(receipt);
  const overhead = mediaOverhead(release);
  const previous = new Map(['ARKPEDIA_CONTENT_DISABLED', 'ARKPEDIA_EXPORT_CONTENT'].map(key => [key, process.env[key]]));
  const fetch = globalThis.fetch;
  try {
    process.env.ARKPEDIA_CONTENT_DISABLED = '1';
    process.env.ARKPEDIA_EXPORT_CONTENT = '0';
    globalThis.fetch = async () => { throw Error('Reader page audit is offline'); };
    await import('../tests/css-modules');
    console.log(`[reader-pages] Advisory estimates with local records and at least ${SPONSOR_FLOOR} bytes of campaigns. Media overhead from ${receipt ? 'receipt ' + receipt.revision.slice(0, 9) : '05ca74f59 sample'}.`);
    console.log('[reader-pages] inline/Next bytes (room) for matching maps | image map extra | all maps extra | route');
    for (const route of readerPages) {
      try {
        const { props, serverRendered } = await loadPage(route);
        const base = readerSize(route, props, release, serverRendered);
        const line = `${format(base)} | ${format(plus(base, overhead.image))} | ${format(plus(base, overhead.all))} | ${route}`;
        if (growthRoom(base) < 0) warn(`Over target with matching maps. ${line}`);
        else console.log(`[reader-pages] ${line}`);
      } catch (error) {
        warn(`Unmeasured ${route} (${error instanceof Error ? error.message.split('\n')[0] : 'reader failed'})`);
      }
    }
  } finally {
    globalThis.fetch = fetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
