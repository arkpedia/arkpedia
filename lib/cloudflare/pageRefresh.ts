import type { R2Bucket } from '@cloudflare/workers-types';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { computeCacheKey } from '@opennextjs/cloudflare/overrides/internal';
import { decodePathParams } from 'next/dist/server/lib/router-utils/decode-path-params';
import { getRouteCacheKey } from 'next/dist/server/lib/route-cache-key';
import type { RouteKind } from 'next/dist/server/route-kind';
import { canonicalPublicHref } from '../nav/publicRoutes';
import { pageCatalogue } from '../routes/catalogue.cjs';
import type { BatchRefreshSummary } from '../dashboard/refreshPages';
import { renderPage } from './pageWrite';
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
  if (PRIVATE.test(path) || /[?#\\]|%(?:2f|5c)/i.test(path)) return;
  // Next decodes spaces and Unicode but retains path delimiters such as %23.
  const decoded = decodePathParams(path);
  if (PRIVATE.test(decoded) || decoded.split('/').some(part => part === '.' || part === '..')) return;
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
  pageAbsent?: true;
  meta?: { status?: number };
};

function checkPage(value: StoredPage, build: string, template: string, expected?: string, allowRemoval = false) {
  const { html, json, pageGeneration } = value;
  if (allowRemoval && value.type === 'page' && value.pageAbsent && pageGeneration && GENERATION.test(pageGeneration)) {
    return { release: null, pageGeneration };
  }
  const script = typeof html === 'string' && /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  const data = script && JSON.parse(script[1]);
  const release = json?.pageProps?.__contentRelease?.release;
  if (value.type !== 'page' || (value.meta?.status ?? 200) !== 200 || !pageGeneration || !GENERATION.test(pageGeneration)
    || !release || !RELEASE.test(release) || (expected && release !== expected)
    || !data || data.buildId !== build || data.page !== template
    || JSON.stringify(data.props?.pageProps) !== JSON.stringify(json?.pageProps)) {
    throw Error('Stored page does not match the requested refresh');
  }
  return { release, pageGeneration };
}

type Sweep = { release: string; seenAt: number };
type Options = { store?: PageStore; sweep?: Sweep; planner?: string; concurrency?: number; verify?: boolean };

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
  { store, sweep, planner, concurrency = 1, verify = false }: Options = {},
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
      if ((sweep || planner || (store && verify)) && !page) throw Error('Missing public page owner');
      if (store && page) {
        const before = await store.bucket.head(page.key);
        const candidate = await renderPage(page.key, () => regenerate(path));
        // A manual detail refresh may confirm its record no longer exists.
        // Scheduled pages and planners always require a complete replacement.
        const allowRemoval = !!before?.etag && !verify && !sweep && !planner && page.template.endsWith(']');
        const { release, pageGeneration } = checkPage(candidate.value as StoredPage, store.build, page.template, sweep?.release, allowRemoval);
        // The job can be superseded while rendering or before this route's
        // turn in a batch. The conditional put closes the race after this read.
        const { state } = await readRefreshState(store.bucket);
        if (!matches(state, store.build, sweep, planner) ||
            state.pages?.[store.build]?.[path]?.generation !== previous?.[path]?.generation) {
          throw Error('Refresh superseded');
        }
        if (!await candidate.commit(before?.etag)) throw Error('Regenerated page is not yet in shared storage');
        const object = await store.bucket.get(page.key);
        if (!object) throw Error('Missing regenerated page');
        const stored = checkPage(await object.json<StoredPage>(), store.build, page.template, release ?? undefined, release === null);
        const at = object.uploaded.getTime();
        if (!Number.isSafeInteger(at) || at <= 1 || !object.version || object.version === before?.version ||
            stored.release !== release || stored.pageGeneration !== pageGeneration) throw Error('Refresh superseded');
        const generation = `${at}.${pageGeneration}`;
        completed[path] = release ? { generation, release, sweep: sweep?.seenAt } : { generation, absent: true };
      } else {
        await regenerate(path);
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
