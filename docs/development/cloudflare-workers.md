# Arkpedia on Cloudflare Workers

[OpenNext](https://opennext.js.org/cloudflare) builds the application for Workers.
Production uses [staged Admin Releases](admin-release-queue.md#staged-app-builds).
[Private review](native-preview.md#private-review-dependencies) uses an isolated cache and queue.

## What the Worker build needs

- Node.js 26 LTS (`.nvmrc`, `engines.node: ">=26"`) for local development, CI, and builds
  (older Node versions are no longer supported; this build-tooling version is separate from
  the Cloudflare Workers runtime `compatibility_date` and `nodejs_compat` flags below).
- Next 16 and React 19 (this repo's versions), built with webpack: `npm run build` is
  `next build --webpack`, because the ClientDataGuard plugin in `next.config.js` is a webpack
  plugin and Next 16 builds with Turbopack by default.
- `output: 'standalone'` in `next.config.js`, which OpenNext reads.
- No code generated from strings at runtime: a Workers isolate refuses `new Function`/`eval`
  (lib/assets/githubRetry.mjs once compiled its retry rule that way;
  scripts/tests/test-asset-retry.ts now proves the written-out rule instead).
- `wrangler.jsonc`: the Worker `arkpedia`, `nodejs_compat`, and the static assets from
  `.open-next/assets`.

## Check locally

After [setup](setup.md), run `npm run cf:check` to validate the Worker
configuration. From a clean commit, `npm run cf:build` produces the OpenNext
bundle and checks its identity and size without deploying. Use `npm run dev`
for local page interactions.

## Deployment ownership

Workers Builds verifies the successful Check for the exact `main` push before
staging an inactive `arkpedia` version. The maintainer reviews and activates it
in Admin Releases. Follow [release execution](release-execution.md) and keep a
single publisher. Public routing and credentials have separate owners.

## The page cache

The Worker caches Pages Router HTML and data together in R2
(`open-next.config.ts`, `wrangler.jsonc`).

- **Incremental cache:** the R2 bucket `arkpedia-opennext-cache`, bound as
  `NEXT_INC_CACHE_R2_BUCKET`. OpenNext builds local prerendered entries. Staging uploads
  a Worker version, and publication activates it without running OpenNext's cache
  population command. Requests fill the new build's R2 entries on demand.
  `lib/cloudflare/operatorPageCache.ts` guards every public page write. Ordinary
  renders without a confirmed prior object use conditional creation, including
  HTML and data misses, queue HEAD requests that bypass interception, and temporary
  read failures. The first fill needs no extra read. A losing render reads the
  winner and its upload time. It can repair a broken entry only if the ETag still
  matches. Before a timed replacement, one R2 read checks the observed upload
  time and generation, including old entries that lack a UUID. The write requires
  the same ETag. A slow render cannot overwrite a concurrent publication.
  A confirmed `notFound` conditionally replaces the page or redirect with a
  small marker. The R2 delete API has no version condition. A missing read cannot
  remove a valid page, and only a render that observes the marker can restore it.
  Next's path decoder preserves escaped delimiters such as `%23` in event names.
  The regional fallback cache tag uses ASCII encoding for Unicode route keys.
  Check the regional cache hook and both read signatures on OpenNext upgrades
  with `node --import tsx --test scripts/tests/test-regional-page-cache.ts`.
  Create the bucket once, before the first deploy:
  `npx wrangler r2 bucket create arkpedia-opennext-cache`, or R2 > Create bucket in the dashboard.
- **Regional copies:** the bucket is in western North America (`WNAM`), so a page read from
  Europe crossed the Atlantic on every hit (0.3-1.7 s to the first byte, against www's
  0.06-0.25 s). Each Cloudflare data centre now keeps its own copy of a page for a day
  (`lib/cloudflare/regionalPageCache.ts`, OpenNext's regional cache). Only the first reader there
  waits for R2, and every hit refreshes the copy from R2 in the background. Cloudflare's cache
  works only on a custom domain (`www.arkpedia.net`); on workers.dev every hit still
  reads R2. A failed Cache API open or match falls through to R2. A failed
  shared write cannot promote an uncommitted page into the regional cache.
- **Revalidation queue:** the Durable Object `DOQueueHandler`, bound as `NEXT_CACHE_DO_QUEUE`. A
  page past its revalidate time is re-rendered once, in the background. `queueCache` suppresses
  repeat requests for the same page version for five seconds per data centre, after the
  queue acknowledges the first request. A failed acknowledgement remains retryable.
  Queue coalescing and sampled per-family logs remain limited to the paths in
  `lib/cloudflare/pageRoutes.ts`. These include operators, event and stage details,
  schedule, base, DPS and both planners. `lib/cloudflare/pageRefreshQueue.ts` groups stale HTML and Next
  data requests by build, host, queue shard, exact path and stored modification time.
  Their response ETags differ, but one HEAD renews both in the same R2 object.
  Forced revalidation bypasses this queue.
  `npm ci` applies the version-checked OpenNext 1.20.16 patch in
  `scripts/build/patch-opennext-queue.mjs`. It clears each ten-second timeout when the
  refresh finishes, checks the message ID after waiting for capacity and retires each
  completed or exhausted retry in both memory and SQLite. A successful HEAD can
  precede a failed R2 write. Its SQLite success suppresses the same stale version
  for at most a minute, so the next eligible visit can retry. A different version already
  queued for the same route still refreshes. A cold start can then restore
  the remaining retries without rendering the same pages again. Production and private review
  keep their existing freshness intervals, concurrency and retry limits. Check
  `node --test scripts/tests/test-queue-duration.mjs` when upgrading OpenNext and
  remove each fix once the upstream queue handles it.
- **Video feed outages:** a clean prerender can use the verified published video archive
  when every live feed is unavailable. Runtime ISR still rejects a total feed outage,
  keeping its previous valid page. Builds without feeds or a published archive fail;
  archived uploads are never treated as live streams.
- **Cache interception:** a cached page is answered before the Next server loads.
- **Release refresh:** `res.revalidate` (`pages/api/release-refresh.ts`) re-renders
  pages in the same function directly. The background queue uses `WORKER_SELF_REFERENCE`.
  The five-minute cron queues each changed release or Next build, waits at least
  290 seconds and retries failed pages on subsequent ticks. For each path,
  `lib/cloudflare/pageRefresh.ts` saves the R2 ETag before rendering. The adapter
  stages each candidate in an isolated async context until `res.revalidate` succeeds.
  It verifies the template, build, release and matching HTML and data props, checks
  the job still owns the path and commits only against the original ETag. An absent
  object requires a conditional create. A delayed attempt cannot replace a completed
  regeneration. The receipt must match the exact UUID read back from R2. This uses
  one R2 head and two gets per path, including the state check. Timed ISR checks its
  observed generation before replacing an existing page. The object key
  uses the OpenNext build, while the receipt uses the Next build from the data URL.
  The Zurich noon job and Admin approval reserve both planner paths before publication.
  The next cron can recover an interrupted job after two minutes. A failed shop read
  during revalidation preserves the prior page. Hold still controls the approved snapshot.
  Manual Admin refreshes publish verified paths too. A confirmed manual detail
  withdrawal records the specific removal generation for the edge. A failed
  scheduled or planner render leaves the prior copy available. Offline events,
  operator guides, page visibility, videos and YouTube channels use `refreshAfterSave`
  on public ISR paths. The response retains the saved D1 edit and reports pending
  paths or `refreshed: false` after partial failures. Server-rendered visibility
  paths and stage video edits stay outside ISR. The version 2 record at
  `release-refresh/state.json` keeps up to 128 paths per build for two builds.
  [Conditional R2 writes](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
  merge simultaneous completions and retry [same-key throttling](https://developers.cloudflare.com/r2/platform/limits/).
  The global completion flag is set only after the full content sweep succeeds.
- **Front cache:** a second Worker, `arkpedia-edge` (`workers/edge/README.md`), sits on a route in
  front of this one and answers pages from the data centre's cache. A cached page then costs no
  start-up of this Worker's script. This Worker runs only on the front cache's misses and, in the
  background, its refreshes; the `x-arkpedia-edge` response header says which. The regional
  copies stay, and so does their refresh from R2 on every hit: a refresh reads them, and that is
  what brings a re-render made in another data centre (by the queue or a release refresh) to this
  one. Without it, a refresh could bring back a copy up to a day old. The front Worker
  checks completed paths for its own build. Follow the
  [reader-first rollout and rollback](../../workers/edge/README.md#page-refresh-rollout-and-rollback).

Workers Free allows 10 ms of CPU per request, and a page render takes far more (Error 1102,
2026-10-22). The Worker needs Workers Paid, where the default is 30 s.

## The bundle a cold start loads

OpenNext compiles every page, API route and the tables they import into one file,
`.open-next/server-functions/default/handler.mjs`, and wrangler uploads it as one script. A new
isolate loads all of it before it answers. On 2026-10-23 it was 36.6 MB (6.5 MB gzipped), and
26.7 MB of that was data tables compiled into the server code:

- **API routes.** Next builds them in a layer of their own, so a table they reach is in the bundle
  twice. Three routes reached 9 MB of tables only through their local-development fallbacks.
  Those fallbacks now sit behind `process.env.ARKPEDIA_WORKER`, which `next.config.js` inlines as
  `'1'` in the Worker's build: `open-next.config.ts` runs the Next build with `ARKPEDIA_WORKER=1`,
  and a build on Workers Builds (`WORKERS_CI_BRANCH`) counts too. Webpack drops code behind a
  constant that is false, and the imports in it. The routes read the release through
  `lib/content/release.ts`, not `lib/content/server.ts`, whose `withContentPage` loads tables.
- **libcurl.js**, the account import's 2 MB WebAssembly transport. Only the browser runs it, and the
  server build ignores it (`next.config.js`).
- **Story Reader playback.** The server renders the reader shell and retains the episode index.
  After hydration, the browser loads a selected episode's effects, particle schedules and
  animated panel renderer. The server rules in `next.config.js` exclude the dynamic
  `./storyEffectData` directory while preserving the separate `./storyEffectData.json` index.
  The Integrated Strategies page likewise renders its header and prepares its props on the
  server, then mounts its planner in the browser. Run
  `node --test scripts/tests/test-story-worker-bundle.mjs` to check both webpack graphs
  when changing these imports.
- **data/operator-voice-lines.json** (4.2 MB) is read from `data/` when first asked for
  (`lib/operators/operatorVoices.ts`). Only code that has already read an operator's record from
  `data/` asks for it.

- **`/operators/[name]`'s tables** (3.5 MB: chibi-art, skill-timings, operator-summons) are read
  from `data/` in the Worker's build (`lib/content/dataTable.ts`). The builder starts from operator
  records read from `data/`, so on the Worker it only runs while Next prerenders, and `finalize`
  loads them only for a release that lacks chibis or summons, which no release the Worker reads
  does. `scripts/tests/test-worker-data-tables.ts` runs the page both ways and expects the same
  props.

- **Shipped tables** (`lib/content/shippedTable.ts`): `data/regional-schedules.json` (3.45 MB on
  2026-10-30, the largest part) is copied to `public/_tables/` by `scripts/build/ship-tables.mjs` and
  read from the Worker's static files through its `ASSETS` binding. Unlike `readDataTable`, that
  works at request time too, so the fallbacks below still get it. A table moves here by adding it to
  both lists (`test-shipped-tables.ts` holds them equal) and reading it through `readShippedTable`
  behind `process.env.ARKPEDIA_WORKER` when a local static import is also needed.
  Event rewards use this path in every environment (1.67 MB on 2026-11-17), preserving
  the full CN/Global offers table for prerendering and request-time fallbacks without
  compiling it into each Worker cold start.
  `data/free-rewards.json` (read through `lib/pulls/freeRewardCatalogue.ts`) and
  `data/dps-enemy-presets.json` moved here on 2026-12-15, when `handler.mjs` was 10 KB under its
  budget: 0.79 MB and 0.45 MB of it.

`npm run cf:build` ends with `scripts/audits/check-worker-bundle.mjs`. It fails over a size
budget, or when a browser-only package is in the bundle, and lists the largest parts.

The bundle was 17.4 MB on 2026-10-23, and most of what is left is other page builders' tables. A builder runs
while Next prerenders. On the Worker it also runs when a static route is missing from the release,
or when the release can't be read, so a table such a builder uses stays compiled in. So does a
table a backfill uses for a release older than the code, such as `data/regional-schedules.json` in
`withContentPage`. Moving those would change what the Worker does when that fallback runs. They
could reach the Worker as static files read from the `ASSETS` binding instead, for about 0.05 s
less per cold start.

## Which content it reads

Production reads the `live` content channel. The
[content workflow](runtime-content.md) compiles records with the app commit
serving www, even while a newer version awaits publication.

## The account-import relay

The `arkpedia-relay` Worker gates access to the Wisp relay in a Cloudflare container.
The code, settings and deployment scripts live in arkpedia/arkpedia-relay (`cloudflare/`).
The container handles outbound connections because Worker `connect()` sockets cannot connect to
Cloudflare addresses, and the game's Global and JP servers are behind Cloudflare.

`config/relay.json` sets one [relay hostname](relay-domains.md).
The relay's `cloudflare.siteOrigins` allowlist must include each exact site origin.
The browser has no alternate host or query override.

## Analytics

The production Worker counts visits with Cloudflare Web Analytics
(`components/layout/SiteAnalytics.tsx`). The Worker build flag selects the provider. The existing public beacon identifier is in
`config/web-analytics.json`. Verify its allowed hostname and actual ingestion when
changing hostnames.

## Known limits

- **Images** go through Next's default loader; Cloudflare Images is not set up.
