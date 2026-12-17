import type { IncomingHttpHeaders } from 'node:http';
import { publishedContentPointer } from '../content/release';
import { RELEASE_REFRESH_ROUTES } from '../content/releaseRefresh';
import { canonicalPublicHref } from '../nav/publicRoutes';
import {
  REFRESH_PAGES,
  VERSION_CHECK_PAGES,
  type BatchRefreshSummary,
  type MaintenanceStatus,
  type RefreshPage,
} from './refreshPages';

const prefix = 'dashboard/page-refresh/';
const historyKey = (route: string) => prefix + (route.slice(1) || 'home');
const VERSION_CHECK_SET = new Set<string>(VERSION_CHECK_PAGES);

export const RELEASE_SWEEP_ROUTES: readonly string[] = [
  ...new Set([...RELEASE_REFRESH_ROUTES, '/polls/tier-list', '/polls/chart-maker', '/endfield/tier-list', '/endfield/chart-maker']),
];

interface RefreshHistory {
  list(options: { prefix: string }): Promise<{ objects: { key: string; uploaded: Date }[] }>;
  put(key: string, value: string): Promise<unknown>;
}

export function publicPageOrigin(role?: string, configured?: string) {
  const expected = role === 'production' ? 'https://www.arkpedia.net'
    : role === 'staging' ? 'https://preview.arkpedia.net' : null;
  return expected && expected === configured ? expected : null;
}

/** The content release a public page serves to an ordinary visitor, or null. */
export async function servedRelease(href: string, route: RefreshPage) {
  // Inspect an ordinary public page load, including its normal cache behavior.
  const response = await fetch(href, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  if (!response.ok) return null;
  const html = await response.text();
  const script = /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!script) return null;
  const data = JSON.parse(script[1]);
  const release = data.props?.pageProps?.__contentRelease?.release;
  return data.page === route && typeof release === 'string' && /^[a-f0-9]{64}$/.test(release) ? release : null;
}

export async function maintenanceStatus(origin: string, bucket?: Pick<RefreshHistory, 'list'>): Promise<MaintenanceStatus> {
  const [release, history, checked] = await Promise.all([
    publishedContentPointer().catch(() => undefined),
    bucket?.list({ prefix }).catch(() => undefined),
    Promise.all(VERSION_CHECK_PAGES.map(async route => {
      const href = new URL(canonicalPublicHref(route), origin).href;
      return [route, await servedRelease(href, route).catch(() => null)] as const;
    })),
  ]);
  const servedByRoute = new Map<string, string | null>(checked);
  const refreshed = new Map(history?.objects.map(item => [item.key, item.uploaded.toISOString()]));
  return {
    published: release?.release ?? null,
    checkedAt: new Date().toISOString(),
    historyAvailable: !!history,
    pages: REFRESH_PAGES.map(route => ({
      route,
      href: new URL(canonicalPublicHref(route), origin).href,
      served: servedByRoute.get(route) ?? null,
      lastRefresh: refreshed.get(historyKey(route)) ?? null,
      versionChecked: VERSION_CHECK_SET.has(route),
    })),
  };
}

export async function revalidatePublicPath(
  route: string, origin: string, req: { headers: IncomingHttpHeaders }, revalidate: (path: string) => Promise<void>,
) {
  // OpenNext's res.revalidate targets req.headers.host and may forward cookies.
  // The private admin root redirects to the editor. Regenerate the public route
  // using only its configured host for this internal call, then restore the request.
  const adminHeaders = req.headers;
  try {
    req.headers = { host: new URL(origin).host };
    await revalidate(canonicalPublicHref(route));
  } finally {
    req.headers = adminHeaders;
  }
}

export interface EdgeCache {
  match?(request: RequestInfo | URL): Promise<Response | undefined>;
  delete(request: RequestInfo | URL): Promise<boolean>;
}

export async function evictEdgePageCache(route: string, origin: string, cache?: EdgeCache) {
  const target = cache ?? (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  if (!target) return;
  const canonical = canonicalPublicHref(route);
  const href = new URL(canonical, origin).href;
  try {
    const cached = await target.match?.(new Request(href));
    const html = cached ? await cached.text() : '';
    const build = /\/_next\/static\/([A-Za-z0-9_-]{1,64})\/_buildManifest\.js/.exec(html)?.[1];
    if (build) {
      const dataHref = new URL(`/_next/data/${build}${canonical === '/' ? '/index' : canonical}.json`, origin).href;
      await target.delete(new Request(dataHref)).catch(() => false);
    }
  } catch {
    // Best-effort data-route eviction; continue evicting the HTML entry.
  }
  try {
    await target.delete(new Request(href));
  } catch {
    // Best-effort edge cache eviction.
  }
}

export async function refreshPublicPage(
  route: string, origin: string, req: { headers: IncomingHttpHeaders },
  revalidate: (path: string) => Promise<void>, bucket: Pick<RefreshHistory, 'put'>,
  edgeCache?: EdgeCache,
) {
  await revalidatePublicPath(route, origin, req, revalidate);
  await evictEdgePageCache(route, origin, edgeCache);
  try {
    await bucket.put(historyKey(route), '');
    return { refreshed: route };
  } catch {
    return { refreshed: route, warning: 'Page refreshed. Its refresh time could not be saved.' };
  }
}

export async function refreshRouteBatch(
  routes: readonly string[],
  origin: string,
  req: { headers: IncomingHttpHeaders },
  revalidate: (path: string) => Promise<void>,
  bucket: Pick<RefreshHistory, 'put'>,
  edgeCache?: EdgeCache,
  batchSize = 3,
): Promise<BatchRefreshSummary> {
  const succeeded: string[] = [];
  const failed: { route: string; error: string }[] = [];
  for (let i = 0; i < routes.length; i += batchSize) {
    const slice = routes.slice(i, i + batchSize);
    // Run each route sequentially inside a small controlled batch because revalidatePublicPath
    // temporarily swaps req.headers on the shared request object.
    for (const route of slice) {
      try {
        await refreshPublicPage(route, origin, req, revalidate, bucket, edgeCache);
        succeeded.push(route);
      } catch (error) {
        failed.push({ route, error: error instanceof Error ? error.message : 'Refresh failed' });
      }
    }
  }
  return { succeeded, failed };
}
