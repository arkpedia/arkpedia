import type { R2Bucket } from '@cloudflare/workers-types';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { computeCacheKey, type IncrementalCacheEntry } from '@opennextjs/cloudflare/overrides/internal';
import { regionalPageCache } from './regionalPageCache';
import { observedPage, pageReadContext, pageRoute, recordPageRead, sharedPageFamily } from './pageRoutes';

type Cache = Parameters<typeof regionalPageCache>[0];
type PageEntry = IncrementalCacheEntry<'cache'>;
type Regional = { putToCache(input: { key: string; cacheType: 'cache'; entry: PageEntry }): Promise<void> };
type Value = PageEntry['value'] & { pageGeneration?: string };

// A valid response can also redirect. Empty or partial page records cannot
// answer both representations and need the same repair as unreadable JSON.
function readable(value: Value | undefined) {
  return value?.type === 'redirect' || (value?.type === 'page' && typeof value.html === 'string'
    && !!value.json && typeof value.json === 'object' && !Array.isArray(value.json));
}

function publicPage(value: Value): value is Extract<Value, { type: 'page' }> {
  if (value.type !== 'page' || !readable(value) || (value.meta?.status ?? 200) !== 200) return false;
  for (const [key, header] of Object.entries(value.meta?.headers ?? {})) {
    if (key.toLowerCase() === 'set-cookie') return false;
    if (key.toLowerCase() === 'cache-control' && /private|no-cache|no-store/i.test(String(header))) return false;
  }
  return true;
}

/** Only an ordinary cold render competes for creation. An R2 outage or
 * malformed JSON can also look like a miss to OpenNext, so let R2 decide. */
async function writePage(bucket: R2Bucket, key: string, value: Value, cold: boolean, family?: string): Promise<PageEntry | undefined> {
  const start = Date.now();
  let attempts = 1, conflicts = 0, writes = 0;
  try {
    const body = JSON.stringify(value);
    const stored = await bucket.put(key, body, cold ? { onlyIf: { etagDoesNotMatch: '*' } } : undefined);
    if (stored) {
      writes++;
      return { value, lastModified: stored.uploaded.getTime() };
    }
    if (!cold) return;
    conflicts++;

    // A lost race must never promote the losing render into a regional cache.
    const winner = await bucket.get(key);
    if (!winner) return;
    const text = await winner.text();
    try {
      const current = JSON.parse(text);
      if (readable(current)) return { value: current, lastModified: winner.uploaded.getTime() };
      if (current?.type && current.type !== 'page') return;
    } catch {
      // Replace unreadable JSON only if it has not changed since the read.
    }
    attempts++;
    const repaired = await bucket.put(key, body, { onlyIf: { etagMatches: winner.etag } });
    if (repaired) {
      writes++;
      return { value, lastModified: repaired.uploaded.getTime() };
    }
    conflicts++;
  } finally {
    // Workers logs are sampled. No path, query, object key or reader ID.
    if (family) console.info('page-cache', { family, cold, attempts, conflicts, writes,
      status: writes ? 'stored' : conflicts ? 'conflict' : 'failed', durationMs: Date.now() - start });
  }
}

export function operatorPageCache(store: Cache): Cache {
  const regional = regionalPageCache(store);
  const owner = regional as unknown as Regional;
  return {
    name: regional.name,
    delete: key => regional.delete(key),
    async get(key, type) {
      const entry = await regional.get(key, type);
      if (type !== undefined && type !== 'cache') return entry;
      const route = pageRoute(key);
      if (!route) return entry;
      const value = entry?.value as Value | undefined;
      if (sharedPageFamily(route)) {
        // Only ordinary traffic goes through the interceptor (no type)
        // followed by Next's explicit "cache" read in the same request.
        if (!readable(value)) {
          recordPageRead(pageReadContext(), key, type === undefined);
          return null;
        }
        const lastModified = value?.type === 'page' ? entry?.lastModified ?? 0 : 0;
        recordPageRead(pageReadContext(), key, type === undefined, lastModified);
      }
      // Only the interceptor answers directly from a confirmed Pages object.
      // Both representations identify the same write, even for equal bytes.
      if (type === undefined && entry?.lastModified && value?.type === 'page' && value.pageGeneration) {
        const meta = value.meta;
        const headers = { ...meta?.headers, 'x-arkpedia-edge-generation': `${entry.lastModified}.${value.pageGeneration}` };
        return { ...entry, value: { ...entry.value!, meta: { ...meta, headers } } };
      }
      return entry;
    },
    async set(key, value, type) {
      if (type !== 'cache' || !('type' in value) || value.type !== 'page') return regional.set(key, value, type);
      if (!publicPage(value)) return;
      const context = getCloudflareContext();
      const bucket: R2Bucket | undefined = context.env.NEXT_INC_CACHE_R2_BUCKET;
      const buildId = process.env.OPEN_NEXT_BUILD_ID;
      // The default R2 adapter swallows rejected writes. Never let its return
      // value alone promote a render into a day-long regional copy.
      if (!bucket || !buildId) return store.set(key, value, type);
      const objectKey = computeCacheKey(key, { buildId, prefix: context.env.NEXT_INC_CACHE_R2_PREFIX });
      const family = sharedPageFamily(pageRoute(key) ?? '');
      const miss = observedPage(pageReadContext());
      const cold = !!family && miss?.key === key && !!miss.confirmed;
      try {
        const page = 'pageProps' in value.json ? { ...value, pageGeneration: crypto.randomUUID() } : value;
        const entry = await writePage(bucket, objectKey, page, cold, family);
        if (entry && typeof owner.putToCache === 'function') await owner.putToCache({ key, cacheType: 'cache', entry });
      } catch {
        console.error('Failed to cache page', { family: family ?? 'other', cold });
      }
    },
  };
}
