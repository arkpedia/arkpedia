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
3. **Fresh copy of an older content release:** answered, and refreshed in the background. After a
   release the site Worker's cron regenerates the pages and records it in the page cache's bucket
   (`release-refresh/state.json`), but it can empty the cache of only the data centre it ran in.
   Each copy here carries the release its page names. An isolate reads that record at most once a
   minute, after answering the reader, and asks for a page naming another release again every 20
   seconds until it has the recorded one. Until the record says the pages are regenerated,
   nothing is asked. Without this a copy stayed on the old release for its whole hour.
4. **No copy:** the site Worker answers, and its response is kept if it may be.
5. **A copy from a build no longer deployed:** treated as missing. Its HTML names script and style
   files the new deploy doesn't have. The front Worker asks the site Worker's static files for
   `/_next/static/<build>/_buildManifest.js`, and trusts a completed 200 for 30 seconds per
   isolate. Concurrent readers check independently until a result is available. Sharing a
   pending promise can leave readers waiting on a request that has ended (Cloudflare 1101).
   - For the live build, the assets answer without starting the site Worker.
   - For a gone build, the request falls through to the site Worker's 404 page. The isolate
     remembers that 404. A failed check or a temporary error bypasses the cached page and
     leaves the next reader free to retry.

It never keeps a response that is not a 200, sets a cookie, or is marked `private`, `no-store` or
`no-cache`. It also never keeps a page whose build it can't tell.

**Filter URLs:** `/operators`, `/community/statistics`, and `/polls/favourite-skins`
reuse the base page's HTML when every query parameter belongs to that page's client-side
filter allowlist. Misses and background refreshes fetch the base page. The browser keeps
the original address and reads the filters after hydration. Other query combinations and
Next page-data requests retain their full cache addresses.

**Straight through, never cached:** every other method; `/api/*` (the account routes among
them); `/account`; `/_next/image`; `/_next/static/*`; `/cdn-cgi/*`; any file (a path ending in an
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
content release reaches a data centre's copy within a minute or two of readers asking for it, once
the site's cron has regenerated the page (point 3). `cache.delete` can only empty one data
centre anyway.
