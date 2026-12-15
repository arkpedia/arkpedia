# Arkpedia project guidance

## Releases

Production runs **staged Admin Releases** (`ARKPEDIA_APP_RELEASE_MODE=staged`). The
authoritative steps are the **Staged app builds** section of
`docs/development/admin-release-queue.md`; where another doc disagrees, that section wins.

- New work branches from `main` as a short-lived feature PR into `main`. Develop locally.
- Before merging, the full **Check** must pass on the PR's exact merge tree against current
  `main`. Merge only on an explicit pass. Never use a permanent branch as a disposable PR head.
- A merge is never live. Workers Builds stages an inactive production version plus a
  private review copy; the owner queues it with **Queue checked build** in Admin Releases
  and presses **Publish release**. Say "staged", not "live", after a merge.
- Do not run `npm run release:preview` or wait for `https://preview.arkpedia.net` as a
  release step. Shared Preview is only for a demo or isolated sign-in test the maintainer
  asks for (`docs/development/native-preview.md`).
- Before declaring a release live, check `https://www.arkpedia.net/build-info.json` and
  `npm run release:status` (only the first hash in "Served commit / branch tip" is what www
  serves), and replay the affected deployed browser journey. A merged PR or a passing HTTP
  check alone does not prove the new behavior shipped.
- Follow identified runs with `gh run watch RUN_ID --exit-status` instead of manual
  sleep/status loops. Inspect a concrete failure before retrying; keep passing evidence for
  unchanged source.
- Content releases compile with the app commit already serving production: if a data
  change needs new app code, publish that app release first.

## UI work

For any UI change, read `docs/development/design-system.md` and the relevant sections of
`docs/development/ui-primitives.md`; consult them for every new or updated page and
feature. Reuse shared primitives; put reusable paint in `styles/core/` and keep feature
styles focused on layout. Style standalone source/action links with the shared link/button
primitives and an external-link indicator.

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
