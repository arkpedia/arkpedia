import type { R2Bucket } from '@cloudflare/workers-types';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { computeCacheKey } from '@opennextjs/cloudflare/overrides/internal';
import { getRouteCacheKey } from 'next/dist/server/lib/route-cache-key';
import type { RouteKind } from 'next/dist/server/route-kind';
import { canonicalPublicHref } from '../nav/publicRoutes';
import { pageCatalogue } from '../routes/catalogue.cjs';
import type { BatchRefreshSummary } from '../dashboard/refreshPages';
import { readRefreshState, updateRefreshState, type PageGeneration, type RefreshState } from './refreshState.mjs';

export const PLANNERS = ['/skin-planner', '/pull-planner'];
const BUILD = /^[A-Za-z0-9_-]{1,64}$/;
const RELEASE = /^[a-f0-9]{64}$/;
const GENERATION = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const PRIVATE = /^\/(?:account|admin-preview|dashboard|dev|friends|endfield\/account|release-queue-preview)(?:\/|$)/;
const MAX_PAGES = 128;

interface PageStore {
  bucket: R2Bucket;
  build: string;
  cacheBuild: string;
  prefix?: string;
}

export function refreshStorage(origin: string | null): PageStore | undefined {
  let env;
  try { env = getCloudflareContext().env; } catch {
    if (process.env.ARKPEDIA_WORKER === '1' && process.env.ARKPEDIA_DEPLOYMENT_ROLE === 'production') throw Error('Missing refresh context');
    return;
  }
  if ((env as { ARKPEDIA_DEPLOYMENT_ROLE?: string }).ARKPEDIA_DEPLOYMENT_ROLE !== 'production') return;
  const { NEXT_INC_CACHE_R2_BUCKET: bucket, NEXT_INC_CACHE_R2_PREFIX: prefix } = env;
  const { NEXT_BUILD_ID: build, OPEN_NEXT_BUILD_ID: cacheBuild } = process.env;
  if (origin !== 'https://www.arkpedia.net' || !bucket || !build || !cacheBuild || !BUILD.test(build) || !BUILD.test(cacheBuild)) {
    throw Error('Missing production refresh storage or build');
  }
  return { bucket, build, cacheBuild, prefix };
}

// The data URL uses Next's build. The actual R2 key uses the OpenNext build,
// the canonical decoded path and the page template, including on detail pages.
function pageObject(store: PageStore, path: string) {
  if (PRIVATE.test(path)) return;
  const decoded = decodeURIComponent(path);
  if (/[?#\\]/.test(decoded) || decoded.split('/').length !== path.split('/').length) return;
  const owner = pageCatalogue.find(page => page.route === decoded)
    ?? pageCatalogue.find(page => page.route.endsWith(']') &&
      page.route.slice(0, page.route.lastIndexOf('/')) === decoded.slice(0, decoded.lastIndexOf('/')));
  if (!owner || (!owner.key && !owner.outsideRelease) || PRIVATE.test(owner.route)) return;
  const key = getRouteCacheKey(decoded, { kind: 'PAGES' as RouteKind, sourceRoute: owner.route });
  return { key: computeCacheKey(key, { buildId: store.cacheBuild, prefix: store.prefix }), template: owner.route };
}

type StoredPage = {
  type?: string;
  html?: string;
  json?: { pageProps?: { __contentRelease?: { release: string } } };
  pageGeneration?: string;
  meta?: { status?: number };
};

/** res.revalidate can return while OpenNext's pending R2 write is in flight.
 * Require a different stored version and matching, readable HTML and JSON. */
async function verifiedPage(store: PageStore, page: { key: string; template: string }, previous?: string, expected?: string) {
  for (const delay of [0, 100, 300, 900]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const object = await store.bucket.get(page.key);
    if (!object || !object.version || object.version === previous) {
      await object?.body.cancel();
      continue;
    }
    const value = await object.json<StoredPage>();
    const { html, json, pageGeneration } = value;
    const script = typeof html === 'string' && /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    const data = script && JSON.parse(script[1]);
    const release = json?.pageProps?.__contentRelease?.release;
    const at = object.uploaded.getTime();
    if (value.type !== 'page' || (value.meta?.status ?? 200) !== 200 || !pageGeneration || !GENERATION.test(pageGeneration)
      || !Number.isSafeInteger(at) || at <= 1 || !release || !RELEASE.test(release) || (expected && release !== expected)
      || !data || data.buildId !== store.build || data.page !== page.template
      || JSON.stringify(data.props?.pageProps) !== JSON.stringify(json?.pageProps)) {
      throw Error('Stored page does not match the requested refresh');
    }
    return { generation: `${at}.${pageGeneration}`, release };
  }
  throw Error('Regenerated page is not yet in shared storage');
}

type Sweep = { release: string; seenAt: number };
type Options = { store?: PageStore; sweep?: Sweep; planner?: string; concurrency?: number };

export async function queuePlannerRefresh(store: PageStore) {
  const planner = { id: crypto.randomUUID(), at: Date.now(), remaining: PLANNERS };
  await updateRefreshState(store.bucket, state => ({ ...state, planner }));
  return planner.id;
}

function matches(state: RefreshState, build: string, sweep?: Sweep, planner?: string) {
  if (planner) return state.planner?.id === planner;
  return !sweep || (state.build === build && state.release === sweep.release && state.seenAt === sweep.seenAt);
}

/** Publish one compact receipt per batch. Concurrent jobs merge by build and
 * route. A late job cannot erase another completion or acknowledge a retry
 * belonging to a newer publication, including a rollback to the same SHA. */
export async function regeneratePages(
  routes: readonly string[], regenerate: (path: string) => Promise<void>,
  { store, sweep, planner, concurrency = 1 }: Options = {},
): Promise<BatchRefreshSummary> {
  const succeeded: string[] = [], failed: BatchRefreshSummary['failed'] = [];
  const completed: Record<string, PageGeneration> = {};
  const initial = store ? (await readRefreshState(store.bucket)).state : {};
  if (store && !matches(initial, store.build, sweep, planner)) throw Error('Refresh superseded');
  const previous = store && initial.pages?.[store.build];

  const run = async (route: string) => {
    const path = canonicalPublicHref(route);
    if (planner && !initial.planner?.remaining.includes(path)) return;
    if (sweep && previous?.[path]?.sweep === sweep.seenAt && previous[path].release === sweep.release) return;
    try {
      const page = store && pageObject(store, path);
      if ((sweep || planner) && !page) throw Error('Missing public page owner');
      const before = page && await store!.bucket.head(page.key);
      await regenerate(path);
      if (page) {
        const receipt = await verifiedPage(store!, page, before?.version, sweep?.release);
        completed[path] = sweep ? { ...receipt, sweep: sweep.seenAt } : receipt;
      }
      succeeded.push(route);
    } catch (error) {
      failed.push({ route, error: error instanceof Error ? error.message : 'Refresh failed' });
    }
  };
  for (let i = 0; i < routes.length; i += concurrency) await Promise.all(routes.slice(i, i + concurrency).map(run));

  if (store && (Object.keys(completed).length || sweep || planner)) {
    await updateRefreshState(store.bucket, current => {
      if (!matches(current, store.build, sweep, planner)) throw Error('Refresh superseded');
      const pages = { ...current.pages?.[store.build] };
      for (const [path, receipt] of Object.entries(completed)) {
        const old = pages[path];
        if (old && generationTime(old) > generationTime(receipt)) continue;
        pages[path] = receipt;
      }
      // Keep the current and preceding build for a code rollback. Bound the
      // long tail of individual Admin refreshes without keeping arbitrary URLs.
      const prior = Object.keys(current.pages ?? {}).find(key => key !== store.build);
      const recent = Object.entries(pages).sort((a, b) => generationTime(b[1]) - generationTime(a[1])).slice(0, MAX_PAGES);
      const next: RefreshState = { ...current, pages: { [store.build]: Object.fromEntries(recent) } };
      if (prior) next.pages![prior] = current.pages![prior];
      if (planner && current.planner) next.planner = failed.length
        ? { ...current.planner, remaining: failed.map(item => canonicalPublicHref(item.route)) } : undefined;
      if (sweep && !failed.length && routes.every(route => pages[canonicalPublicHref(route)]?.release === sweep.release)) {
        next.refreshed = true;
        next.refreshedAt = Date.now();
      }
      return next;
    });
  }
  return { succeeded, failed };
}

function generationTime(receipt: PageGeneration) { return parseInt(receipt.generation, 10); }
