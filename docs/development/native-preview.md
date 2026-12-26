# Retired Shared Preview

Shared Preview and its publication workflow are retired. Production reviews use
[staged Admin Releases](admin-release-queue.md#staged-app-builds).

The public edge no longer routes a shared demo or binds a second site Worker.
The account import relay at `preview-relay.arkpedia.net` is a separate production
service. Keep its hostname and routing intact.

## Private review dependencies

Workers Builds still uses Cloudflare Native Preview URLs for immutable copies
on `release-review-arkpedia`. Open **Review build** from Admin Releases.
The review copy has no account database, provider credentials or production routes.

- `scripts/deploy/app-review-upload.mjs` derives the review configuration from
  `wrangler.preview.jsonc`. It keeps the isolated R2 cache and Durable Object
  queue and sets the staging role with the `live` content channel.
- `scripts/deploy/app-review-worker.mjs` requires a review session for pages and
  static assets. It blocks API access and delegates asset misses to
  `preview-worker.mjs`, which keeps OpenNext self-calls and revalidation local
  to the review copy. Keep `preview-security.mjs` for the request protections
  used by review and production.
