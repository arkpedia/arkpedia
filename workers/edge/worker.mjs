// The site's front Worker (README.md): pages from the data centre's cache, everything else
// and every miss from the site Worker through the SITE service binding (wrangler.jsonc).
import { createEdge, readRefreshedRelease } from './edge.mjs';
import { domainResponse } from './domains.mjs';

const answer = createEdge();

const worker = {
  async fetch(request, env, ctx) {
    const domain = await domainResponse(request, env.SHARED_PREVIEW);
    if (domain) return domain;
    // The Cache API may be unavailable for just this request.
    let cache;
    try { cache = caches.default; } catch { /* Use the site directly. */ }
    return answer(request, {
      cache,
      site: env.SITE,
      waitUntil: (promise) => ctx.waitUntil(promise),
      refreshedRelease: () => readRefreshedRelease(env.PAGE_CACHE),
    });
  },
};

export default worker;
