import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import { pageRefreshQueue } from "./lib/cloudflare/pageRefreshQueue";
import { operatorPageCache } from "./lib/cloudflare/operatorPageCache";

// The Worker's page cache (docs/development/cloudflare-workers.md).
// - incrementalCache: rendered pages and their data in the R2 bucket bound as
//   NEXT_INC_CACHE_R2_BUCKET (wrangler.jsonc), shared by every isolate. The staged release
//   leaves each build's R2 entries to fill on demand. Each data centre keeps
//   its own copy of a page for a day (lib/cloudflare/regionalPageCache.ts) and
//   only its first reader waits for R2. Concurrent cold renders of any public page can
//   create one shared object. Forced and timed refreshes can still replace it.
// - queue: a page past its revalidate time is re-rendered once, in the background, by the
//   Durable Object bound as NEXT_CACHE_DO_QUEUE; visitors get the cached copy meanwhile.
//   Deduplicate the same stale page for five seconds in each data centre before calling
//   the object. Their HTML and Next data share one refresh per stored page version.
// - enableCacheInterception: a cached page is answered before the Next server loads, so a
//   cache hit costs a few milliseconds of CPU, not a render.
// The Pages Router's res.revalidate (pages/api/release-refresh.ts) re-renders
// a path directly. It does not need the App Router's tag cache.
// buildCommand: the Next build OpenNext wraps, marked as the Worker's. next.config.js inlines
// ARKPEDIA_WORKER, and code the Worker never runs (the source-data fallbacks of local
// development) drops out of its bundle, which every cold start loads.
const cloudflare = defineCloudflareConfig({
  incrementalCache: operatorPageCache(r2IncrementalCache),
  queue: pageRefreshQueue(doQueue),
  enableCacheInterception: true,
});
const config = {
  ...cloudflare,
  // OpenNext also bundles this adapter for the edge. Workers' nodejs_compat
  // provides the same AsyncLocalStorage used by the Next refresh handler.
  edgeExternals: [...(cloudflare.edgeExternals ?? []), "node:async_hooks"],
  buildCommand: "ARKPEDIA_WORKER=1 npm run build",
};
export default config;
