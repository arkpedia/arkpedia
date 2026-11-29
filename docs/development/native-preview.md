# Shared Preview

Current retirement decision: [Vercel retirement and Cloudflare recovery](vercel-retirement.md)
supersedes the historical Vercel-retention instructions below.

Shared Preview is available at `https://preview.arkpedia.net`. The front Worker
routes that hostname to `arkpedia-shared-preview` through a Cloudflare service
binding. The Preview Worker has no other public address. Google/Discord sign-in,
Arkpedia profiles and cloud saves use isolated Preview storage. The base optimizer
remains Preview-only. Private reviews for staged app releases open from Admin Releases.

Use `npm run release:preview -- HEAD` after committing and pushing the review source.
It resolves the immutable SHA before dispatch. Publication succeeds only after the
public Preview serves that exact clean build. Follow the handoffs in
[release execution](release-execution.md).

`wrangler.preview.jsonc` configures the build and describes the isolated Preview
bindings. The publisher generates a deployment config for `arkpedia-shared-preview`
from those bindings. It uses `arkpedia-preview-cache`, its own Durable Object
namespace, and the separately approved
`arkpedia-preview-accounts` database (`7d9cdfb2-2203-4708-bad5-f357d2c105b2`).
Dedicated Preview rate-limit bindings protect account ingress before database work.
There is no production database or service binding. The database is configured
only under `previews.d1_databases`. The publication workflow verifies a recovery
bookmark before applying pending additive account migrations to this exact database.
The wrapper in `scripts/deploy/preview-worker.mjs` injects `ctx.exports.PreviewSelf`
for both normal requests and queued revalidation.

The existing internal `staging` build role means noindex and analytics disabled;
it is retained for build compatibility. The user-facing environment is Preview.
Twitch/YouTube credentials are Preview secrets, maintained separately from live.
Account credentials are configured separately for Preview.

Google/Discord accounts, profiles and cloud saves have separate Preview and production storage.
The isolated database, new session secret and Google/Discord client IDs are
configured on Preview. The Preview-only provider clients use these callbacks:

- `https://preview.arkpedia.net/api/auth/callback/google`
- `https://preview.arkpedia.net/api/auth/callback/discord`

Set `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET` directly on the shared Preview
Worker. Verify provider sign-in through the canonical hostname. Do not
paste secret values into issues or copy live account data. Do not proxy Preview
account APIs into the live Worker or database.

The workflow builds on Linux without provider credentials, packages the exact
source, verifies its checksum and clean build identity, and publishes from a
separate job using the dedicated Preview publisher. That publisher uses
`ARKPEDIA_PREVIEW_API_TOKEN` and deploys only `arkpedia-shared-preview`.
The final check requires a direct response from `https://preview.arkpedia.net`
with the exact clean staging identity and rejects redirects.

### Preview database publication credential

The recovery/migration step requires the separate GitHub Actions secret
`ARKPEDIA_PREVIEW_D1_API_TOKEN`. It never falls back to the production/pilot
Worker token, and the database token is not passed to installation, building or
Worker publication. The Worker token keeps its existing permissions.

The database token needs D1 access for recovery bookmarks and schema migrations
(D1 Write for migrations) in account `1ff51c10571eaa9934bc451e1bfdb361`.
Cloudflare lists D1 permissions under account scope; do not describe a token as
database-restricted unless the provider actually enforces that restriction.
Review the exact available resource scope and obtain explicit approval before
creating persistent access. Prefer a dedicated token with a bounded expiry and
no Worker, DNS, R2 or token-management permissions. Never put a developer's
Wrangler OAuth session into GitHub secrets.

The migration configuration still validates the exact isolated Preview database
before sending any authorized request. These code checks do not narrow a token's
provider-side permissions. Missing authorization or HTTP 401/403 stops publication;
do not bypass the recovery check. After configuring the secret, rerun the workflow
for checked immutable Preview source and verify both recovery and publication.

References: [Cloudflare API permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/),
[D1 recovery bookmark](https://developers.cloudflare.com/api/resources/d1/subresources/database/subresources/time_travel/methods/get_bookmark/).

The old controller, staging workflow/config/helpers and their dedicated tests are
removed. Live release validation uses shared provider utilities instead of
importing the retired staging adapter. Keep unreleased source on the redesign
branch when pruning superseded branches.

The application Worker is `arkpedia`, serving canonical `www.arkpedia.net`.
The old `arkpedia-cf.mocchibird.com` hostname and Vercel hosting/rollback role are
retired. Historical release-recovery origins do not represent active domains.
