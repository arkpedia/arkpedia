# Arkpedia project guidance

## Releases

[Staged app builds](docs/development/admin-release-queue.md#staged-app-builds)
is the authoritative production procedure. Follow the
[release checklist](docs/development/release-execution.md).

- Work locally on a short-lived branch from `main` and open a PR into `main`.
  Never use a permanent branch as a disposable PR head.
- For app changes, require a successful ready PR **Check** on the exact merge tree
  against current `main`. Recheck if the head or base changes. Respect the
  [browser coverage policy](docs/development/ci-impact-planning.md) for `full`,
  `targeted` and `none`. Draft feedback and manual runs cannot authorize a release.
  Changes only to `docs/**` or Markdown skip Check and have nothing to stage.
- After merge, verify the exact `main` push Check and Workers Builds success before
  reporting the build staged. The maintainer uses **Queue checked build** and
  **Publish release** in Admin Releases to activate the exact inactive version.
  Never bypass the gate. Shared [Preview](docs/development/native-preview.md)
  is only for a requested demo or isolated sign-in test.
- Follow identified runs with `gh run watch RUN_ID --exit-status`. Inspect failures
  before retrying and retain valid evidence for unchanged inputs.
- Before reporting a release live, verify `https://www.arkpedia.net/build-info.json`,
  the served commit in `npm run release:status` and the affected production journey.
- Content compiles with the app commit serving production. Publish any required
  app code before a dependent content release.

## UI work

For any UI change, read `docs/development/design-system.md` and the relevant sections of
`docs/development/ui-primitives.md`; consult them for every new or updated page and
feature. Reuse shared primitives; put reusable paint in `styles/core/` and keep feature
styles focused on layout. Import private CSS modules from the component that uses them.
Style standalone source/action links with the shared link/button primitives and an
external-link indicator.

Content updates count as UI work. When official posts provide useful images, use them in
an image-led layout with concise accessible summaries and full-size viewing; do not
replace them with a wall of prose.

Event-reward infographic previews must show the entire image within the viewport, with no
cropping or scrolling and with Copy link and Save image visible. Keep the full-resolution
saved image unchanged; these overviews support at-a-glance reading and video presentation.

Verify desktop/mobile and dark/light themes, including the populated and interactive
states the change affects, then inspect the actual result. Follow
`docs/development/ux-review.md` for the complete affected journey and report the checks
actually run in the PR.

## Preserved history and hosting

- The retired `dev` work is preserved in `archive/legacy-dev-2026-10-26`; extract its base
  simulator and other unreleased features individually.
- Preserve unreleased `cloudflare` branch work; do not merge or retire that branch wholesale.
- Cloudflare serves public production. Vercel hosting and its rollback role were retired on
  2026-10-27 (`docs/development/vercel-retirement.md`); use Cloudflare version recovery,
  preserving stored data. Older instructions requiring Vercel retention are superseded.
- The retired `arkpedia-cf.mocchibird.com` hostname is not a release or reader target.

## Accounts

Google/Discord accounts, profiles and cloud saves are approved for production as of
2026-11-02. Canonical production uses only `arkpedia-prod-accounts`; native Preview uses
only `arkpedia-preview-accounts`. Keep both identities, data, credentials and sessions
isolated. The base optimizer remains Preview-only. Preserve retained account data and
secrets; a code rollback must not restore an old database over newer writes.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
