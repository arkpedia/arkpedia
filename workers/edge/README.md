# The site's front Worker

A small front Worker on `www.arkpedia.net`, with `SITE` bound to the production application `arkpedia`.
It also redirects the apex and sends `preview.arkpedia.net` requests through the
`SHARED_PREVIEW` binding to the isolated `arkpedia-shared-preview` Worker.
Preview pages, OAuth callbacks and deploy checks keep the same public hostname.
The canonical `/_next/static/*` route goes directly to the application's native asset handler;
it does not invoke this front Worker. See [static routing](../../docs/development/static-asset-routing.md).
It answers pages from Cloudflare's cache in the data centre the reader reached. The site Worker
runs only on a miss, or in the background to refresh a stale copy.

**Why:** the site Worker's script is about 20 MB, and a new isolate loads all of it before it
answers. At this site's traffic most machines in a data centre have no warm copy, so 30–40% of
loads met a start-up of 0.4–0.9 s, at random (measured 2026-10-23, see
docs/development/cloudflare-workers.md). Cloudflare starts a Worker this small during the TLS
handshake, so a cached page costs no start-up at all.

## What it does

For a GET or HEAD of a page, or of a page's data (`/_next/data/<build>/….json`):

1. **Fresh copy:** answered. A copy is fresh for the `s-maxage` the site Worker sent with it, or
   `max-age` when there is none. OpenNext sends the time left before the page's revalidate, and
   `s-maxage=1` for a page it is already re-rendering.
2. **Stale copy:** answered, and refreshed in the background through the binding. A copy is kept
   while the site's `stale-while-revalidate` allows, for a day at most. The first reader in an
   isolate starts a refresh with its own `waitUntil`. Other readers see only a deadline. If
   that request disappears without finishing, another reader can retry after 10 seconds.
   Other machines in the data centre start their own refreshes.
3. A **fresh page with a completed refresh** is answered immediately. A warm isolate
   checks `release-refresh/state.json` in the background about once a minute. Version 2
   identifies the canonical page and Next build. HTML, navigation data and query variants
   adopt the same verified R2 generation independently, even on the same content release.
   Unannounced paths keep their normal ISR interval. A regional response still carrying
   the previous generation cannot reset the front copy's age. Retries on reader visits
   back off for 20, 60, 300 and then 900 seconds per URL and isolate. A new generation
   resets the backoff. Older single-release records use the same bounded retry schedule.
   A confirmed manual detail withdrawal carries an absence marker for its build and
   route. The edge checks each cached HTML and data URL against the site and evicts
   on a 404 while the lease and current generation still match. An old regional 200
   or an upstream 5xx leaves the previous copy available for another attempt.
4. **No copy:** the site Worker answers, and its response is kept if it may be.
5. **A copy from a build no longer deployed:** treated as missing. Its HTML names script and style
   files the new deploy doesn't have. The front Worker asks the site Worker's static files for
   `/_next/static/<build>/_buildManifest.js`, and trusts a completed 200 for 30 seconds per
   isolate. Concurrent readers check independently until a result is available. Sharing a
   pending promise can leave readers waiting on a request that has ended (Cloudflare 1101).
   - For the live build, the assets answer without starting the site Worker.
   - For a gone build, the request falls through to the site Worker's 404 page. The isolate
     remembers that 404 for 30 seconds so a restored build can recover. A failed check or a temporary error bypasses the cached page and
     leaves the next reader free to retry.

A temporary Cache API failure lets the site answer. The next request can use the cache again.
It never keeps a response that is not a 200, sets a cookie, or is marked `private`, `no-store` or
`no-cache`. It also never keeps a page whose build it can't tell.

**Filter URLs:** `/operators`, `/community/statistics`, and `/polls/favourite-skins`
reuse the base page's HTML when every query parameter belongs to that page's client-side
filter allowlist. Misses and background refreshes fetch the base page. The browser keeps
the original address and reads the filters after hydration. Other query combinations and
Next page-data requests retain their full cache addresses.

**Straight through, never cached:** every other method; `/api/*` (the account routes among
them); account, Endfield account, dashboard and Admin preview pages and their data; `/_next/image`; `/_next/static/*`; `/cdn-cgi/*`; any file (a path ending in an
extension); and requests with `Authorization`, `Range`, `Upgrade` or Next's preview-mode cookies.

**HEAD** reads the GET's copy and gets the headers alone. A HEAD that misses goes to the site
Worker and fills nothing.

**Conditional requests:** a miss or refresh asks the site Worker without the reader's
`If-None-Match`/`If-Modified-Since`, so the cache gets a whole 200. The reader's condition is
answered here: a 304 when the copy's `ETag` (page data has one, HTML doesn't) or `Last-Modified`
still matches.

**What the reader gets** is the site Worker's response as it sent it. Its headers come back
unchanged: `Cache-Control`, `Vary`, `X-Robots-Tag` and the security headers. On top come an `Age`
and `x-arkpedia-edge`: `HIT`, `STALE`, `MISS` (kept) or `PASS` (not kept). What the cache keeps
differs in two ways:
- `Vary` is left out. The Cache API can't ignore it, and the pages router never varies on the RSC
  headers Next lists.
- `Cache-Control` becomes the time to keep the copy. The Cache API honours neither
  `stale-while-revalidate` nor `s-maxage`'s meaning here.

The site Worker's own requests from here carry `x-arkpedia-edge: miss` or `refresh`, so
`wrangler tail arkpedia` tells them apart.

## Page refresh rollout and rollback

1. Record the current edge and app versions. Deploy the compatible `arkpedia-edge`
   reader first using this directory's existing Wrangler configuration. Keep the
   catch-all routes, static exception, bindings, Preview isolation and credentials intact.
   Check a canonical page and its data on the old app before activating the new writer.
2. Publish the checked app through Admin Releases. The next five-minute tick queues
   the deployed Next build and content release. After the propagation wait, verify
   the receipt and active build against the HTML and `/build-info.json`. At two locations
   revisit the public page and navigate to it through Next. Compare decoded props,
   release, age and planner values. A first visit can return the previous generation.
   Verify untouched pages stay on normal ISR and failed routes retry at the next tick.
   Check the internal `x-arkpedia-edge-generation` header is absent on public responses.
3. For a rollback, restore the app version first and leave the compatible reader active.
   It accepts old global records and checks the restored build again within 30 seconds
   of the next manifest check. The writer retains receipts for two builds. A content
   rollback queues a new sweep even when that release was seen before. The original edge
   version can also be restored, with global discovery only and ordinary ISR for
   same-release planner changes. Keep the R2 state and routes intact.

Run `node --import tsx --test scripts/tests/test-page-generations.ts scripts/tests/test-edge-worker.ts`
for the two-location simulation and compatibility checks. See the
[app cache notes](../../docs/development/cloudflare-workers.md#the-page-cache) for the writer.

## Files

| File | What it does |
|---|---|
| `edge.mjs` | Every decision above, with no Cloudflare imports, so the site's tests run it in Node (`scripts/tests/test-edge-worker.ts`). |
| `worker.mjs` | The Worker: hands `edge.mjs` `caches.default`, the `SITE` binding and the refresh record in `PAGE_CACHE`. |
| `wrangler.jsonc` | The Worker `arkpedia-edge`: canonical, apex and Preview catch-all routes, with separate `SITE` and `SHARED_PREVIEW` bindings. The more-specific static route is managed separately. It has no workers.dev address. |

## Deployment ownership and routing

[Staged Admin Releases](../../docs/development/admin-release-queue.md#staged-app-builds)
own application publication. The edge Worker and the more-specific static route have
separate infrastructure procedures.
Do not add a second build owner or change the production source branch.

The production static route is `www.arkpedia.net/_next/static/*` → `arkpedia`.
Matching files use native asset-first serving. Missing files fall through to the application,
so missing-file responses can still invoke it. Other paths keep the catch-all `arkpedia-edge`
route. Preview retains its isolated upstream and must not receive this production route.

Keep the static route out of this edge Worker's Wrangler routes: those entries all point to
`arkpedia-edge`. It is managed with `scripts/deploy/static-asset-routes.mjs`; see the linked
runbook for preflight, verification and rollback. Application Wrangler has no routes field;
normal application deploys preserve this separately managed route. If that changes, review
routing ownership before deployment.

Do **not** install a no-script exclusion: the live inventory on 2026-11-03 showed no application
Custom Domain beneath the front router. Do not remove the canonical catch-all as a rollback.
Rollback of this optimization removes only the recorded static route, restoring the previous
front-router → SITE path without changing application versions, DNS or stored data.

**Cost evidence:** native matching assets avoid the front Worker invocation; caching inside
that Worker still invokes it. This does not establish a percentage reduction in the total
bill. Compare Worker requests and charges over comparable traffic windows. R2 custom-domain
delivery remains a separate migration.

**Emptying the cache:** nothing needs to. A deploy turns the old build's pages into misses. A
verified refresh reaches each data centre as readers visit that page (point 3). `cache.delete` can only empty one data
centre anyway.
