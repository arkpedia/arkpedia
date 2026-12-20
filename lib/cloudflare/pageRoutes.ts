import { getCloudflareContext } from '@opennextjs/cloudflare';

// HTML and data for these public Pages routes have the same R2 object and
// revalidation URL. Leave other families on the adapter's original queue IDs.
const fixed = new Set(['/operators', '/schedule', '/dps-calculator', '/base', '/skin-planner', '/pull-planner']);
export function sharedPageFamily(route: string) {
  if (fixed.has(route)) return route.slice(1);
  if (/^\/operators\/[^/?#]+$/.test(route)) return 'operator';
  if (/^\/events\/[^/?#]+$/.test(route)) return 'event';
  if (/^\/stages\/content\/[^/?#]+$/.test(route)) return 'stage';
}

// Middleware and Next run in separate bundles in the same Cloudflare request.
// Remember only a completed page read or an interceptor miss for this request.
const observation = Symbol.for('arkpedia.page-cache-read');
type Observation = { key: string; confirmed?: boolean; lastModified?: number; generation?: string };
type Context = { [observation]?: Observation };

export function pageReadContext() {
  return getCloudflareContext() as Context;
}

export function observedPage(context: Context) { return context[observation]; }

export function recordPageRead(context: Context, key: string, interceptor: boolean, lastModified?: number, generation?: string) {
  if (lastModified !== undefined) context[observation] = { key, lastModified, generation };
  else if (interceptor) context[observation] = { key, confirmed: false };
  else if (context[observation]?.key === key && context[observation]?.confirmed === false) context[observation].confirmed = true;
}

export function pageRoute(key: string) {
  return /^\/route-cache\/PAGES\/[a-f0-9]{64}\/\$(\/.+)$/.exec(key)?.[1];
}

/** OpenNext also queues redirects and can substitute Date.now() for an
 * absent timestamp. Neither is evidence of one stored HTML and JSON page. */
export function samePageRead(url: string, lastModified: number) {
  if (!sharedPageFamily(url) || !Number.isSafeInteger(lastModified) || lastModified <= 1) return false;
  try {
    const read = observedPage(pageReadContext());
    return read?.lastModified === lastModified && pageRoute(read.key) === decodeURIComponent(url);
  } catch {
    return false;
  }
}
