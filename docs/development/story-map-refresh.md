# Story map refresh (Admin → Maintenance)

The Story page draws the community Canva story map from `data/story-map.json`. arkpedia-data's
nightly import reads the board at about 16:37 UTC, and the application compiles it at 19:57 UTC.
**Refresh story map** on Admin's Maintenance tab runs that import now, for the story map alone,
and **Compile & release** lets an admin trigger `prepare-content.yml` manually instead of waiting
for the scheduled editorial watcher.

## What it does

1. **Import.** `POST /api/dashboard/story-map-refresh` with `{ "action": "start" }` dispatches
   arkpedia-data's `import.yml` on `main` with `stages: story-map`. It refuses while any import is
   queued or running, because the workflow keeps only one pending run and a second dispatch would
   cancel one of them. The run is named `Import stages: story-map`. It runs only the `story-map`,
   `staged-art` and `completeness` stages, and takes a few minutes. Every other record stays as
   last published, and an import still waiting to be compiled is kept, not dropped (see
   arkpedia-data `docs/importer.md`).
2. **Compile.** The run's commit on `imports` says "patch", so the editorial watcher
   (`scripts/content/editorial-watch.mjs`) starts a main content preparation when its scheduled
   workflow runs. While the commit is waiting for the watcher, the tab shows **Waiting to
   compile**. An admin can click **Compile & release** (`POST /api/dashboard/story-map-refresh`
   with `{ "action": "compile" }`) at any time when no import or compile is running to dispatch
   `arkpedia/arkpedia`'s `prepare-content.yml` on `main` immediately with `data_ref: imports`,
   `merge_main: true`, and `refresh_upstream: true`. The compile usually takes 20 to 40 minutes.
3. **Live.** Once the published content release was compiled from data containing that commit,
   the tab says **Published**. It says **Live** when `/story` serves that release. **Refresh the
   Story page** regenerates it at once; `/story` is also on the page list below.

If the board has not changed, the import makes no commit and the tab says **Nothing changed**.
No deployment is involved at any step.

## What the owner configures

The buttons stay disabled ("Not set up") until the Worker has this secret:

- **Name:** `ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN`
- **Value:** a fine-grained GitHub personal access token.
  - Resource owner: the `arkpedia` organization.
  - Repository access: `arkpedia/arkpedia-data` and `arkpedia/arkpedia`.
  - Repository permissions:
    - `arkpedia/arkpedia-data`: **Actions: Read and write**, **Contents: Read-only** (Metadata:
      Read-only is added automatically).
    - `arkpedia/arkpedia`: **Actions: Read and write** (required for live compile status and the
      **Compile & release** button; if omitted, import status still works and Admin shows a note
      explaining that manual compile is unavailable).
  - If the organization requires approval for fine-grained tokens, approve it under
    Organization settings → Personal access tokens.
  - Pick an expiry and renew it before it lapses. An expired token shows as "GitHub refused the
    story map refresh token".
- **Where:** set it as a secret on the production Worker, the one serving `www.arkpedia.net`:

  ```bash
  npx wrangler secret put ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN
  ```

  Or set it in Cloudflare's dashboard, under the Worker's Settings → Variables and Secrets, as type
  Secret.

Preview: the content pipeline is shared, so a refresh or compile started from Preview's Admin
imports and publishes for production too. The release-queue rule against copying production
credentials to Preview applies. Leave the secret off the Preview Worker unless you want
Preview's buttons to do the real refresh/compile, in which case use a separate token. Admin Preview
(`/admin-preview`) simulates the whole flow without a token.

The token can start only the two fixed workflows. The API route hardcodes `import.yml` on
`arkpedia/arkpedia-data` (`ref: main`, `stages: story-map`) and `prepare-content.yml` on
`arkpedia/arkpedia` (`ref: main`, `data_ref: imports`, `merge_main: true`,
`refresh_upstream: true`), and admins choose none of those inputs. Only Cloudflare
Access–verified admins reach the route.
