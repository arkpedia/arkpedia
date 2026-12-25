# Arkpedia

Arknights reference pages, operator, skin and pull planners, account imports for Global, Japan and Korea, recruitment, music, and guessing games. Built with Next.js (Pages Router), React and TypeScript.

[www.arkpedia.net](https://www.arkpedia.net) runs on Cloudflare Workers. The apex
redirects to www. [Shared Preview](docs/development/native-preview.md) is available
for a requested demo or isolated sign-in test. Production recovery uses
[retained Cloudflare versions](docs/development/vercel-retirement.md).

Google/Discord accounts and cloud saves are available on the live site. Local
imports and planner data also work without signing in. Preview uses separate
accounts and storage.

## Start here

- [Repository map](docs/repository-map.md): where each feature lives and which public repository owns its data and media.
- [Development guide](docs/development/setup.md): setup, validation and deployment.
- [Design system](docs/development/design-system.md): the visual language and page patterns every UI change follows.
- [Runtime content](docs/development/runtime-content.md): how game data reaches the site without a redeploy.
- [Data pipelines](docs/development/data-pipelines.md) and [automation](docs/development/automation.md): the nightly refresh, asset syncs and CI.
- [Data catalogue](https://github.com/arkpedia/arkpedia-data/blob/main/docs/catalogue.md), [tooling guide](scripts/README.md), [documentation index](docs/README.md).

## How a change ships

1. Branch from `main`, work locally and [test the change](CONTRIBUTING.md). Open a focused PR into `main`.
2. Mark the PR ready. Merge after review and a successful **Check** on the exact merge tree against current `main`. The [browser policy](docs/development/ci-impact-planning.md) selects the affected journeys and falls back to the full suite when impact is uncertain.
3. After the `main` push Check passes, Workers Builds stages an inactive version and a private review copy. The maintainer queues and publishes that version through [Admin Releases](docs/development/admin-release-queue.md#staged-app-builds).
4. [Verify the served build and reader journey](docs/development/release-execution.md) on www.

Changes limited to `docs/**` or Markdown skip Check and stage no app build.
Publish any pending app release before merging a separate docs-only PR.

The dev branch, Vercel dev deployment and dev content publisher are retired. All
unreleased work, including the base simulator/optimizer, remains in the pushed
`archive/legacy-dev-2026-10-26` tag. Extract those features individually into
main-based PRs; native Worker Previews replace the old dev site. See
[the retirement record](docs/development/branch-sync.md) for preserved refs.

The cloudflare branch still preserves historical unreleased work; do not merge or
retire it wholesale. Use retained Cloudflare versions for production recovery.
Never use a permanent branch as a disposable PR head.

## Game data and media: no redeploy

[arkpedia-data](https://github.com/arkpedia/arkpedia-data) refreshes the game's
records from upstream tables and public mirrors in its nightly **Import game
records** workflow. The app's **Prepare content release** job reads those
imports, refreshes the remaining sources and compiles the records with the app
commit serving production. Arkpedia Data validates the result and moves its
`live` pointer. Pages pick up the update on revalidation. Each release pins its
media revisions in `data/assets/revisions.json`.

A new operator, event, banner, outfit or stage therefore needs no deployment. Publish any required page, calculation or schema change before releasing dependent records. See [runtime content](docs/development/runtime-content.md).

**This repository keeps code only.** `data/` and the `public/*.json` records are not committed: Check, every build and local dev pull them from the live release (`npm run data:pull`, `scripts/content/pull-data.mjs`). A feature that needs a new or changed record lands it in arkpedia-data first (its `editorial` branch, or a pull request there), and the code that reads it second.

## Account import

The [account importer](docs/development/account-import-transport.md) supports
Global, Japan and Korea. Your browser signs in to Yostar over an encrypted
connection through [arkpedia-relay](https://github.com/arkpedia/arkpedia-relay).
Your Yostar sign-in stays in this browser. Arkpedia cloud saves exclude your
Yostar email, codes and tokens.

By default, your imported profile, operators, inventory and progress stay in
your browser for the profile card, ownership filters and planners. To keep
them across devices, sign in to Arkpedia and choose **Save imported game data**
in **Account settings → Saving & sharing**. **Save pull history** is a separate
choice. [Community sharing](docs/development/community-sharing.md) has its own controls.

After importing, use **Sync auto-deploys** to download replays locally without
an Arkpedia account. To [save replays across devices](docs/development/account-import-transport.md#optional-auto-deploy-sync),
keep game-data saving active and select **Include auto-deploys and save to my account**
under **Import / export**.

## Local development

Use Node.js 26 or later (standardized and tested on Node 26 LTS; older Node versions are no longer supported, and later majors are not tested). From the repository root:

```sh
npm ci
npm run dev
```

`npm run dev`, `npm run build` and `npm test` pull the game records from arkpedia-data's live release the first time (about 20 s). `npm run data:pull` refreshes them, and `npm run data:pull -- --ref <branch or commit>` reads other data, such as an `editorial` change before it is published. Game images and voices load from the public Arkpedia asset repositories, so no media download is needed. No database is required; the closed power-scale poll's results are a published record (`data/polls/`).

## Verify a change

```sh
npm run typecheck
npm test
npm run lint -- --max-warnings 0
npm run check:styles        # every rendered class is styled
npm run audit:styles        # no new style drift against the baseline
npm run check:assets
npm run build
```

- **New or changed content page:** also run `npm run content:export && npm run content:validate`. That is the export the nightly release runs.
- **New art:** after publishing it to an asset repository, run `npm run assets:update`. A new top-level folder also needs `config/asset-folders.json`.

`predev` and `prebuild` generate the JSON delivery files under `public/`. Do not commit generated media, build output, credentials or upstream caches.

See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and [Code and content rights](RIGHTS.md).
