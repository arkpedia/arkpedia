import type { R2Bucket } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { computeCacheKey, type IncrementalCacheEntry } from "@opennextjs/cloudflare/overrides/internal";
import { regionalPageCache } from "./regionalPageCache";

type Cache = Parameters<typeof regionalPageCache>[0];
type PageEntry = IncrementalCacheEntry<"cache">;
type Regional = { putToCache(input: { key: string; cacheType: "cache"; entry: PageEntry }): Promise<void> };
const operator = /^\/route-cache\/PAGES\/[a-f0-9]{64}\/\$\/operators\/[^/]+$/;
// Middleware and Next are separate bundles in a single Cloudflare request.
const missing = Symbol.for("arkpedia.operator-cache-miss");
type RequestContext = { [missing]?: { key: string; confirmed: boolean } };

// A valid operator response can also redirect. Empty or partial page records
// cannot answer both requests and need the same repair as unreadable JSON.
function readable(value: PageEntry["value"] | undefined) {
  return value?.type === "redirect" || (value?.type === "page" && typeof value.html === "string"
    && !!value.json && typeof value.json === "object" && !Array.isArray(value.json));
}

/** Only an ordinary cold render competes for creation. An R2 outage or
 * malformed JSON can also look like a miss to OpenNext, so let R2 decide. */
async function writePage(bucket: R2Bucket, key: string, value: PageEntry["value"], cold: boolean): Promise<PageEntry | undefined> {
  const body = JSON.stringify(value);
  const stored = await bucket.put(key, body, cold ? { onlyIf: { etagDoesNotMatch: "*" } } : undefined);
  if (stored) return { value, lastModified: stored.uploaded.getTime() };
  if (!cold) return;

  // A lost race must never promote the losing render into a regional cache.
  const winner = await bucket.get(key);
  if (!winner) return;
  const text = await winner.text();
  try {
    const current = JSON.parse(text);
    if (readable(current)) return { value: current, lastModified: winner.uploaded.getTime() };
  } catch {
    // Replace unreadable JSON only if it has not changed since the read.
  }
  const repaired = await bucket.put(key, body, { onlyIf: { etagMatches: winner.etag } });
  if (repaired) return { value, lastModified: repaired.uploaded.getTime() };
}

export function operatorPageCache(store: Cache): Cache {
  const regional = regionalPageCache(store);
  const owner = regional as unknown as Regional;
  if (typeof owner.putToCache !== "function") return regional;
  return {
    name: regional.name,
    delete: key => regional.delete(key),
    async get(key, type) {
      const entry = await regional.get(key, type);
      // The interceptor omits type. Forced HEADs and res.revalidate bypass
      // it and use only Next's explicit "cache" read. Never throttle those.
      if ((type !== undefined && type !== "cache") || !operator.test(key)) return entry;
      const context = getCloudflareContext() as RequestContext;
      if (readable(entry?.value as PageEntry["value"])) {
        if (context[missing]?.key === key) delete context[missing];
        return entry;
      }
      const prior = context[missing];
      if (type === undefined) context[missing] = { key, confirmed: false };
      else if (prior?.key === key) prior.confirmed = true;
      return null;
    },
    async set(key, value, type) {
      if (type !== "cache" || !operator.test(key) || !("type" in value) || value.type !== "page") {
        return regional.set(key, value, type);
      }
      const context = getCloudflareContext();
      const bucket: R2Bucket | undefined = context.env.NEXT_INC_CACHE_R2_BUCKET;
      const buildId = process.env.OPEN_NEXT_BUILD_ID;
      if (!bucket || !buildId) return regional.set(key, value, type);
      const objectKey = computeCacheKey(key, { buildId, prefix: context.env.NEXT_INC_CACHE_R2_PREFIX });
      try {
        // Use R2's timestamp in every region, including the one doing the
        // render. Date.now() after the write would create a second queue ID.
        const miss = (context as RequestContext)[missing];
        const entry = await writePage(bucket, objectKey, value, miss?.key === key && miss.confirmed);
        if (entry) await owner.putToCache({ key, cacheType: "cache", entry });
      } catch (error) {
        console.error("Failed to cache operator page", error);
      }
    },
  };
}
